# Implantação na AWS (EC2)

Uma EC2 roda back, banco, pipeline e Caddy (HTTPS) em Docker Compose, e fecha a VPN com a UFG para a pipeline usar o
`gemma2:9b` da L40S. O front continua na Vercel. Se a VPN ou a L40S cair, a pipeline responde só com regras, como hoje.

```
Vercel (front) ──HTTPS──> Cloudflare DNS ──> EC2 c7i-flex.large (us-east-2)
                                              ├─ caddy :443 ──> back :3000 ──> banco (PostgreSQL)
                                              │                      └──> pipeline :8770 (só rede interna)
                                              └─ openfortivpn (host) ──VPN──> L40S :11434 (UFG)
```

| Arquivo | O que é |
|---|---|
| `versions.tf`, `variables.tf`, `main.tf`, `outputs.tf` | EC2, Elastic IP, security group e papel para o SSM |
| `user_data.sh` | Primeira inicialização: Docker, openfortivpn, swap e `/opt/dcybermatrix` |
| `app/docker-compose.prod.yml`, `app/Caddyfile` | Os quatro contêineres e o HTTPS |
| `app/.env.example` | Variáveis da produção (o `.env` real fica fora do git) |
| `app/vpn/ufg.conf.example` | Cliente da VPN (FortiGate) |
| `implantar.sh` | Envia o repositório por rsync e sobe os contêineres |

## Antes de começar

- **Com a UFG:** uma credencial de **serviço** para a VPN (não um login pessoal), o tipo de VPN (este roteiro supõe
  FortiGate; para OpenVPN ou WireGuard, troque o cliente), o IP da L40S e o aviso à infra de que um serviço público vai
  chamar o Ollama da L40S. O servidor é compartilhado.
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

## 2. VPN na EC2

Pelo terminal da instância (`terraform output terminal_ssm`, ou SSH):

```bash
sudo install -m 600 /dev/null /etc/openfortivpn/ufg.conf
sudo nano /etc/openfortivpn/ufg.conf              # conteúdo de app/vpn/ufg.conf.example, preenchido
sudo openfortivpn -c /etc/openfortivpn/ufg.conf   # 1ª vez em primeiro plano: mostra o trusted-cert e as rotas
ip route                                          # só a rede da UFG deve passar por ppp0
curl -s http://IP_DA_L40S:11434/api/version       # Ollama respondendo
```

Se o servidor da VPN mandar a rota padrão (todo o tráfego da EC2 passaria pela UFG), ponha `set-routes = 0` e crie a
rota só para a rede da L40S num script do pppd:

```bash
sudo tee /etc/ppp/ip-up.d/dcybermatrix-l40s >/dev/null <<'SH'
#!/bin/sh
ip route add REDE_DA_L40S/24 dev "$PPP_IFACE" || true
SH
sudo chmod +x /etc/ppp/ip-up.d/dcybermatrix-l40s
```

Depois de testar, deixe a VPN como serviço, para voltar sozinha após queda ou reinício:

```bash
sudo systemctl enable --now openfortivpn@ufg      # unidade do pacote; lê /etc/openfortivpn/ufg.conf
systemctl status openfortivpn@ufg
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
  alcançou a L40S: confira a VPN (`systemctl status openfortivpn@ufg`) e o `OLLAMA_HOST`.
- **Pipeline fora da internet:** nenhuma porta além de 80 e 443 deve responder no IP público.

## Segurança

- Só o Caddy publica portas. Banco e pipeline ficam na rede interna do Compose.
- SSH só dos `cidrs_admin`; vazio, a porta 22 fica fechada e o acesso é pelo SSM. IMDSv2 obrigatório, disco cifrado.
- Segredos (`.env`, `terraform.tfvars`, `ufg.conf`, estado do Terraform) ficam fora do git. O estado é local: guarde-o
  bem ou migre para um backend S3 antes de outra pessoa aplicar.
- **Visibilidade do repositório.** Pela regra da equipe, os repositórios ficam privados até a curadoria jurídica e dos
  responsáveis pelo projeto. Em 09/12/2026 o `dCyberMatrix-mvp` estava **público** (desde a criação, em 24/11). Enquanto
  isso não mudar, trate tudo o que entra no repositório como público: nada de segredos, IPs ou nomes de servidores internos
  da UFG, nem dados reais. Por isso o IP da L40S e as credenciais da VPN ficam só no `.env` e no `ufg.conf` da EC2.
