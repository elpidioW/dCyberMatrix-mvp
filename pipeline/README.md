# pipeline: serviço de IA do dCyberMatrix

Responsável: Jaime (ver `PROGRESSO.md`). Contrato em [`docs/contrato-pipeline.md`](../docs/contrato-pipeline.md) (v0.1, a fechar com o back).

Recebe o relato, **mascara dados pessoais**, diz se há ameaça, se o incidente se confirmou, e classifica (família F0 a F8, estágio, fatores,
condições de piso e, opcionalmente, tipos das 103 categorias). **Não calcula score nem monta o cartão.**

| Rota | Situação |
|---|---|
| `GET /v1/saude` | implementada |
| `POST /v1/analisar` | implementada |
| `POST /v1/recomendar` | implementada: ações por playbook, enquadramento e fundamentação (RAG) |

## Rodar

```bash
cd pipeline
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
export OLLAMA_HOST=http://<servidor-ollama>:11434   # exige a VPN
.venv/bin/python -m app.servidor                    # http://127.0.0.1:8770
```

```bash
curl -s http://127.0.0.1:8770/v1/analisar -H 'Content-Type: application/json' \
  -d '{"contrato":"0.1","protocolo":"DEMO-1","relato":"chegou um sms do banco pedindo minha senha"}'
```

| Variável | Padrão | Para quê |
|---|---|---|
| `PIPELINE_MOTOR` | `auto` | `auto` (regras e modelo combinados), `modelo` ou `regras` (não usa a GPU) |
| `PIPELINE_MODELO` | `gemma2:9b` | nome do modelo no Ollama |
| `OLLAMA_HOST` | sem padrão | endereço do servidor; sem ele, `auto` responde só com regras |
| `PIPELINE_HOST` / `PIPELINE_PORTA` | `127.0.0.1` / `8770` | onde o serviço escuta. **Não há autenticação:** só exponha em rede confiável |
| `PIPELINE_TEMPO_LIMITE` | `120` | segundos por chamada ao modelo |
| `PIPELINE_RECOMENDACAO` | `regras` | `regras` ou `reconciliada` (experimental, ver abaixo) |
| `PIPELINE_EMBEDDINGS` | `desligado` | `ligado` acrescenta sugestões por semelhança no bloco de apoio |
| `PIPELINE_MODELOS_DIR` | `~/.cache/dcybermatrix/modelos` | onde fica o modelo de embeddings |

Se o modelo falhar ou não responder, o serviço responde com as regras e avisa em `meta.avisos`. A primeira chamada ao `gemma2:9b`
levou 71 s (inclui carregar o modelo); as seguintes, cerca de 5 a 7 s.

**Servidor compartilhado:** o código só usa `list` e `chat`; não envia `keep_alive` nem `num_ctx`, e não baixa nem apaga modelos.

## Publicar (Docker / Railway)

**Hospedagem atual (09/12):** EC2 na AWS, em `infra/aws/` (Docker Compose com back, banco, pipeline e Caddy). Ela pode
fechar a VPN com a UFG, o que o Railway não faz; com a VPN, use `PIPELINE_MOTOR=auto` e `OLLAMA_HOST` com o IP da L40S.
O roteiro do Railway abaixo fica como referência.

A imagem é construída a partir da **raiz do repositório**, porque a pipeline lê `conteudo/`:

```bash
docker build -f pipeline/Dockerfile -t dcybermatrix-pipeline .
```

A imagem já vem com `PIPELINE_MOTOR=regras` (não precisa do Ollama nem da VPN) e `PIPELINE_HOST=::`, que escuta em IPv6 e IPv4;
se a máquina não tiver IPv6, o serviço segue só em IPv4. Para usar o modelo, troque para `PIPELINE_MOTOR=auto` e defina `OLLAMA_HOST`.

No Railway, no mesmo projeto do back:

1. **New → GitHub Repo** com este repositório; deixe **Root Directory** vazio e defina `RAILWAY_DOCKERFILE_PATH=pipeline/Dockerfile`.
2. Chame o serviço de `pipeline` e **não gere domínio público**: o serviço não tem autenticação e só deve ser alcançado pela rede privada.
3. No back, `PIPELINE_URL=http://pipeline.railway.internal:8770`. Em `GET /api/v1/saude` do back, `"pipeline":"ok"` confirma a ligação.

## Recomendação e RAG

```
classificação ──► playbook (regra) ──► ações do catálogo
                                          │  citam CSF/CIS ──► CSF 2.0 ──► controles que o NIST relaciona
família e ações ──► normas.json ──► artigo no corpus (trecho)         ──► enquadramento com selo
tipos (103) ──► dicionários em rascunho ──► BM25 sobre o relato       ──► base de apoio (não é enquadramento)
fontes recuperadas ──► modelo escreve a justificativa ──► validação ──► aceita ou descarta
```

É um RAG **embrionário**: a recuperação é por ligações explícitas, com BM25 só para ordenar o texto legal em português. Embeddings são opcionais (abaixo).
Nas referências de apoio vai o melhor item de cada fonte (até 8); OWASP e CWE só em casos de software, nuvem ou dispositivos.
A base (`dados/base_conhecimento.json`: 758 artigos e 901 referências instrucionais) é gerada a partir da pasta
`dcybermatrix-knowledge-base`, que fica fora deste repositório:

```bash
python3 ferramentas/gerar_base.py --base ../../dcybermatrix-knowledge-base
```

**Licenças** (detalhes e atribuições em [`NOTICE.md`](NOTICE.md)): há trecho de normas brasileiras, NIST, OWASP Top 10 (CC BY-SA 4.0)
e CWE; do OWASP ASVS, só identificador e nomes de seção; do CIS Controls, só o ID (título quando o catálogo já cita); do CSA CCM, só o ID.
Quem exibir um trecho deve exibir junto o `credito` do documento. **Cobertura:** 21 das 30 normas de `normas.json` estão no corpus; faltam as Leis 12.737 e 14.155, seis artigos do
Código Penal e o MED do Pix.

## Modos opcionais

### Recomendação reconciliada (`PIPELINE_RECOMENDACAO=reconciliada`)
O modelo também escolhe ações, num conjunto fechado do catálogo, e `app/reconciliacao.py` combina com a regra (garantias no contrato, 4.1).

No `dev` (29/11), de ponta a ponta: 12/12 casos combinados, sem falha do modelo; 30 ações escolhidas pelos dois, 19 só pelo modelo, 101 só
pela regra; 7 sugestões recusadas; tempo mediano de 9,7 s (3,4 s no modo `regras`). Primeira ação aceita e normas **não mudam, por
construção**, então essas medidas **não dizem se o plano melhorou**. Leitura dos acréscimos: vários são genéricos fora de hora ("não clique,
não pague" depois do pagamento ou da cifragem) ou desproporcionais (trocar senha num phishing sem clique, ou numa mensagem que o gabarito
considera legítima); em ransomware o modelo tentou ações de pagamento, barradas pelo limite de 3. Os 2 vereditos de condição diferentes de
"não sei" estavam errados. **Recomendação: manter desligado.** Para medir de verdade, a equipe precisa marcar ações esperadas e proibidas:

```bash
PIPELINE_RECOMENDACAO=reconciliada .venv/bin/python avaliar.py --motor auto --recomendacao --planilha anotacao_dev.csv
```

### Sugestões por semelhança (`PIPELINE_EMBEDDINGS=ligado`)
```bash
.venv/bin/pip install -r requirements-embeddings.txt
.venv/bin/python ferramentas/gerar_indice.py      # baixa o modelo (uma vez) e gera dados/indice_minilm.npz
```
Rode o segundo comando de novo quando a base mudar; um índice desatualizado não é usado. O serviço não baixa nada em tempo de execução.
Por que o MiniLM: recuperando a subcategoria do CSF citada no catálogo a partir das 42 ações em português, entre 106 em inglês, ficou entre
as 5 primeiras em 16 casos (BM25: 7; MPNet: 16; multilingual-e5-large: 10; sorteio: cerca de 2). **Erra a maioria,** e com relatos de
usuário as sugestões observadas foram irregulares. Sem limiar de nota.

## Testes e avaliação

```bash
.venv/bin/python -m unittest tests.test_pipeline     # não usa a GPU
.venv/bin/python avaliar.py --motor auto --detalhes  # classificação, conjunto dev
.venv/bin/python avaliar.py --motor auto --recomendacao
```

`avaliar.py` descarta na leitura os casos que não são do conjunto pedido. `--medir-teste` mostra só totais e deve ser usado com a
pipeline congelada: medir e voltar a ajustar contamina o teste.

### Resultado no `dev` em 29/11/2026 (12 casos; 11 com família)

| Medida | Regras | Modelo | Combinado |
|---|---|---|---|
| Detecção (acima ou abaixo do limiar) | 6/12 | 11/12 | 11/12 |
| Estado (classificado ou inconclusivo) | 8/12 | 11/12 | 11/12 |
| Família | 5/11 | 10/11 | 10/11 |
| Estágio | 6/11 | 7/11 | 7/11 |
| Score dentro da faixa aceita (com o M do rótulo) | 3/11 | 6/11 | 7/11 |
| Ameaça declarada como sem ameaça | 0 | 0 | 0 |

**Estes números são otimistas:** o prompt, as regras e a reconciliação foram ajustados olhando este mesmo conjunto, que é pequeno.
Antes dos ajustes: regras 3/11 em família; modelo sozinho 0/11 (respondia tudo como inconclusivo). O conjunto de teste não foi usado.
O "erro grave" do conjunto-ouro é textual e não é avaliado automaticamente além da linha "ameaça declarada como sem ameaça".

Recomendação no `dev`: com a classificação do gabarito, a primeira ação é aceita em **10/12** e 34 de 36 normas do gabarito aparecem;
de ponta a ponta, **10/12** e 28 de 36 (só regras: 6/12 e 26/36). Das 34 justificativas geradas, todas passaram na validação de
referências; **ninguém conferiu se o texto de cada uma é sustentado pela fonte**. A presença de uma norma não mede normas a mais.

### Resultado no `teste` em 29/11/2026 (18 casos; 16 com família)
Modo padrão (`--motor auto`), uma medição, vendo só os totais: detecção 16/18, estado 14/18, família 9/16, estágio 8/16, fatores
I 10, E 8, D 5, A 9 e U 5 (de 16), score na faixa 6/16, nenhuma ameaça declarada como sem ameaça. Recomendação de ponta a ponta:
primeira ação aceita 8/18 e 20/43 normas; com a classificação do gabarito, 12/18 e 42/43. **O `dev` é otimista** em relação a isso.

### Só regras (versão publicada), `teste` em 08/12/2026
Uma medição, só totais, com as regras da `main` (PR #18): detecção 9/18, estado 9/18, família 7/16, estágio 5/16, score na faixa
3/16, nenhuma ameaça declarada como sem ameaça. Recomendação de ponta a ponta: 7/18 e 13/43 normas. É o que a versão publicada entrega
hoje: a diferença para o modo combinado está quase toda na detecção e na família.

### Escolha do modelo (08/12/2026)
Com as mesmas regras e só o modelo trocado, no `dev` (detecção / família / estágio / score na faixa): `gemma2:9b` 11 / 9 / 7 / 7,
`gemma3:12b` 11 / 7 / 6 / 6 e `qwen2.5:14b` 7 / 6 / 6 / 2. O `qwen2.5:14b` ainda declarou uma ameaça (computador lento, ventoinha
disparada) como sem ameaça no E2E. Fica o `gemma2:9b`, também o mais rápido (cerca de 6 s por caso).

Foi testada e **abandonada** uma classificação em que o modelo extraía fatos de sim ou não e regras calculavam o resultado: melhorou
bastante no `dev`, mas no teste não teve ganho consistente (família e estágio caíram em 1 caso, urgência em 3), com o dobro do tempo e
mais complexidade no contrato.

## Organização

| Arquivo | Papel |
|---|---|
| `app/contrato.py` | modelos de entrada e saída do contrato |
| `app/mascaramento.py` | mascaramento de dados pessoais, antes de tudo |
| `app/regras.py` | motor por regras, negação, injeção e critérios fixos |
| `app/modelo.py` | prompt, schema e chamada ao Ollama |
| `app/servico.py` | reconciliação, guardas (R8, limiar) e montagem da resposta |
| `app/selecao.py` | escolha das ações por playbook |
| `app/rag.py` | recuperação na base de conhecimento |
| `app/recomendacao.py` | enquadramento, justificativa e validação |
| `app/reconciliacao.py` | combina regra e modelo no modo opcional |
| `app/semantica.py` | busca por semelhança (opcional) |
| `app/servidor.py` | HTTP (biblioteca padrão) |
| `ferramentas/gerar_base.py` | gera a base do RAG |
| `dados/tipos.json` | as 103 categorias do levantamento da equipe |

## Limites

- O mascaramento cobre formatos reconhecíveis; **nomes soltos e endereços podem passar**.
- A confiança é heurística, não probabilidade de acerto; o limiar de 0,60 é provisório.
- Os fatores D (dados pessoais) e A (alcance) são os que mais erram.
- Não há consulta a bases de indicadores (URLhaus), autenticação nem limite de requisições.
- Onde não há playbook (F5, F6, F8 e várias tentativas), o plano usa ações gerais: escolha desta implementação, a validar.
- `condicao` das ações é texto livre: a ação vai com a condição visível, sem a pipeline decidir se vale.
- Dicionários e textos do corpus não foram validados por jurista; os controles em inglês não são traduzidos.
