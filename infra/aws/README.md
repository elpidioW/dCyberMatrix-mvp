# Implantação na AWS (EC2)

Uma EC2 roda back, banco, pipeline e Caddy (HTTPS) em Docker Compose, e fecha a VPN com a UFG para a pipeline usar o
`gemma2:9b` da L40S. O front continua na Vercel. Se a VPN ou a L40S cair, a pipeline responde só com regras, como hoje.

```
Vercel (front) ──HTTPS──> Cloudflare DNS ──> EC2 c7i-flex.large (us-east-2)
                                              ├─ caddy :443 ──> back :3000 ──> banco (PostgreSQL)
                                              │                      └──> pipeline :8770 (só rede interna)
                                              └─ OpenVPN (host) ──VPN──> L40S :11434 (UFG)
```

| Arquivo | O que é |
|---|---|
| `versions.tf`, `variables.tf`, `main.tf`, `outputs.tf` | EC2, Elastic IP, security group e papel para o SSM |
| `user_data.sh` | Primeira inicialização: Docker, OpenVPN, swap e `/opt/dcybermatrix` |
| `app/docker-compose.prod.yml`, `app/Caddyfile` | Os quatro contêineres, o HTTPS e o WAF |
| `app/caddy/Dockerfile` | Caddy com o Coraza WAF e o OWASP CRS embutido |
| `endurecer.sh` | Endurecimento do host: SSH, kernel, atualizações automáticas e Docker |
| `app/.env.example` | Variáveis da produção (o `.env` real fica fora do git) |
| `app/vpn/ufg.conf.example` | O que acrescentar ao `.ovpn` da UFG (credencial e split tunneling) |
| `implantar.sh` | Envia o repositório por rsync e sobe os contêineres |

## Antes de começar

- **Com a UFG:** o perfil OpenVPN (`.ovpn`) e uma credencial de **serviço** (não um login pessoal), sem segundo fator,
  porque a EC2 reconecta sozinha; o IP (ou a rede) da L40S; e o aviso à infra de que um serviço público vai chamar o Ollama
  da L40S. O servidor é compartilhado.
- **AWS:** conta e credenciais no terminal (`aws login --profile ufg` e `AWS_PROFILE=ufg`). A conta precisa da VPC padrão na
  região. A conta do projeto nega `sa-east-1` por SCP e está no plano Free Tier (recusa `t3.medium`): por isso
  `us-east-2` e `c7i-flex.large` (2 vCPU, 4 GB), que é elegível.
- **DNS:** registro `A` criado à mão na Cloudflare (`dcybermatrix-api.pequix86.com.br`, "DNS only") apontando para o
  `ip_publico`. O Elastic IP não muda enquanto a instância existir; se for recriada, atualize o registro.
- **Custo:** a instância é elegível ao Free Tier; fora dele, c7i-flex.large + 30 GB gp3 + Elastic IP fica na ordem de
  US$ 70–80 por mês em us-east-2. Confira na calculadora da AWS. `terraform destroy` encerra a cobrança, e **apaga o banco**.

## 1. Infraestrutura

```bash
cd infra/aws
cp terraform.tfvars.example terraform.tfvars      # preencha região, tipo, domínio e (opcional) SSH
export AWS_PROFILE=ufg
terraform init
terraform plan -out plano.tfplan
terraform apply plano.tfplan
terraform output
```

Depois do apply, crie (ou confira) o registro `A` do `dominio_back` para o `ip_publico`, sem proxy.

O `user_data.sh` leva uns 3 minutos depois do apply. Para acompanhar: `sudo tail -f /var/log/cloud-init-output.log`.

Quando ele terminar, endureça o host (idempotente; rode de novo depois de mudar o script):

```bash
ssh -o IdentitiesOnly=yes -i ~/.ssh/sua_chave ubuntu@IP 'sudo bash -s' < infra/aws/endurecer.sh
```

O `sshd` passa a aceitar no máximo 3 tentativas: use `IdentitiesOnly=yes` (ou `IdentitiesOnly yes` no `~/.ssh/config`),
senão o agente gasta as tentativas com outras chaves e a conexão cai antes de chegar na certa.

## 2. VPN na EC2 (OpenVPN)

A UFG fornece um perfil `.ovpn`. Ele vira `/etc/openvpn/client/ufg.conf`, que é o que a unidade `openvpn-client@ufg` lê.
Pelo terminal da instância (`terraform output terminal_ssm`, ou SSH):

```bash
# instância criada antes desta versão do user_data (que instalava outro cliente):
sudo apt-get install -y openvpn

sudo install -m 600 /dev/null /etc/openvpn/client/ufg.conf
sudo nano /etc/openvpn/client/ufg.conf            # conteúdo do .ovpn da UFG + as linhas de app/vpn/ufg.conf.example
sudo install -m 600 /dev/null /etc/openvpn/client/ufg.auth
sudo nano /etc/openvpn/client/ufg.auth            # 1ª linha: usuário; 2ª linha: senha

sudo openvpn --config /etc/openvpn/client/ufg.conf --cd /etc/openvpn/client   # 1ª vez em primeiro plano; Ctrl+C depois
ip route                                          # só a rede da UFG deve passar por tun0; a rota padrão continua na AWS
curl -s http://IP_DA_L40S:11434/api/version       # Ollama respondendo
```

**Split tunneling.** O exemplo ignora a rota padrão que o servidor possa mandar (`pull-filter ignore "redirect-gateway"`)
e mantém as rotas da rede da UFG. Se o servidor não mandar rota nenhuma para a rede da L40S, troque pelas linhas
alternativas do exemplo (`route-nopull` + `route REDE MÁSCARA`). Confira com `ip route`: se `default` apontar para `tun0`,
todo o tráfego da EC2 (inclusive o dos usuários do MVP) estaria saindo pela UFG.

Depois de testar, deixe a VPN como serviço, para voltar sozinha após queda ou reinício:

```bash
sudo systemctl enable --now openvpn-client@ufg   # lê /etc/openvpn/client/ufg.conf
systemctl status openvpn-client@ufg
journalctl -u openvpn-client@ufg -n 50            # "Initialization Sequence Completed" = conectada
```

Os contêineres saem pela tabela de rotas do host, então a pipeline alcança a L40S assim que a VPN sobe.

## 3. Aplicação

Na sua máquina, da raiz do repositório:

```bash
cp infra/aws/app/.env.example infra/aws/app/.env  # preencha domínio, origem do front, senha do banco e OLLAMA_HOST
infra/aws/implantar.sh ubuntu@$(terraform -chdir=infra/aws output -raw ip_publico) ~/.ssh/sua_chave
curl -s https://api.exemplo.com.br/api/v1/saude
```

O primeiro `up` constrói as imagens (alguns minutos). O back aplica as migrações e carrega o conteúdo sozinho ao subir.
Para atualizar depois de um merge, rode o `implantar.sh` de novo.

**Sem SSH** (só SSM): faça `git clone` do repositório em `/opt/dcybermatrix/repo`, copie o `.env` para
`infra/aws/app/` e rode o mesmo `docker compose ... up -d --build`. Com o repositório privado (a regra da equipe até a
curadoria), o clone precisa de uma chave de deploy só de leitura. Enquanto ele estiver público, o clone por HTTPS funciona
sem chave, mas não monte a implantação contando com isso.

## 4. Front na Vercel

No projeto da Vercel, `VITE_API_URL=https://api.exemplo.com.br` e um novo deploy (pelo dono da conta). No `.env` da EC2,
`ORIGEM_FRONT` tem de ser exatamente a URL do front, sem barra no fim; o back só libera essa origem.

## Conferências

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f back pipeline
```

- **Modelo em uso:** crie um caso pelo front. O cartão deve mostrar `modo: misto`. Se mostrar `regras`, a pipeline não
  alcançou a L40S: confira a VPN (`systemctl status openvpn-client@ufg`) e o `OLLAMA_HOST`.
- **Pipeline fora da internet:** nenhuma porta além de 80 e 443 deve responder no IP público.

## Segurança

- Só o Caddy publica portas. Banco e pipeline ficam na rede interna do Compose.
- SSH só dos `cidrs_admin`; vazio, a porta 22 fica fechada e o acesso é pelo SSM. Disco cifrado. IMDSv2 obrigatório e com
  limite de 1 salto: o host alcança o IMDS, os contêineres não (não pegam as credenciais do papel da instância).
- **Host** (`endurecer.sh`): SSH só por chave, só o usuário `ubuntu`, sem root, sem encaminhamentos e com 3 tentativas;
  `sysctl` sem redirecionamentos nem roteamento pela origem; atualizações de segurança automáticas, sem reinício automático
  (reinicie numa janela combinada quando `/var/run/reboot-required` existir); Docker com `no-new-privileges` e
  `live-restore`. Sem fail2ban: o security group já só deixa o IP de administração chegar à porta 22, e ele só baniria
  esse mesmo IP.
- **Contêineres:** todos sem escalada de privilégio e com teto de memória e de processos. Back e pipeline rodam como
  usuário comum, sem nenhuma capability e com o sistema de arquivos só de leitura; o Caddy só com `NET_BIND_SERVICE`.
- **Caddy:** HSTS, `nosniff`, `DENY` para frames, CSP fechada (a API só devolve JSON) e corpo limitado a 64 kB (413).
- **Coraza WAF** com o OWASP CRS (nível de paranoia 1) na frente do back, controlado por `WAF_MODO` no `.env`:
  `DetectionOnly` registra, `On` bloqueia com 403. Os registros saem no log do Caddy, sem os corpos das requisições
  (os relatos têm dados pessoais), só com o trecho que casou com a regra. Para ver o que teria sido bloqueado:

  ```bash
  docker compose -f docker-compose.prod.yml logs caddy | grep -F 'id \"949110'   # pontuação de anomalia estourada
  ```

  Em 10/12/2026 os 91 relatos de `e2e/fluxos.json` passaram sem acionar regra nenhuma, e SQLi e XSS, na URL ou no JSON,
  estouraram a pontuação. Ligue `On` depois de ver o tráfego real do front sem falso positivo; um falso positivo se
  resolve com `SecRuleRemoveById` (ou uma exclusão por rota) no `Caddyfile`, depois do `Include @owasp_crs/*.conf`.
- Segredos (`.env`, `terraform.tfvars`, `ufg.conf`, estado do Terraform) ficam fora do git. O estado é local: guarde-o
  bem ou migre para um backend S3 antes de outra pessoa aplicar.
- **Visibilidade do repositório.** Pela regra da equipe, os repositórios ficam privados até a curadoria jurídica e dos
  responsáveis pelo projeto. Em 09/12/2026 o `dCyberMatrix-mvp` estava **público** (desde a criação, em 24/11). Enquanto
  isso não mudar, trate tudo o que entra no repositório como público: nada de segredos, IPs ou nomes de servidores internos
  da UFG, nem dados reais. Por isso o IP da L40S e as credenciais da VPN ficam só no `.env` e no `ufg.conf` da EC2.
