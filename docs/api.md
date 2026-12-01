# API do back e contrato com a pipeline

Situação: **proposta 1.0.0 (29/11/2026)**. Responsável: Kezer. Falta fechar com o Jaime (seção 4) e com o Brunno (seção 3).

O schema formal está em `docs/contrato-cartao.json` (JSON Schema Draft 2020-12). Este documento explica o schema e lista os endpoints. Os exemplos estão em `docs/exemplos/` e passam no schema. Eles foram montados com o conteúdo de `conteudo/`, a partir dos relatos R03 e R28 do conjunto `dev`. O front pode usar esses exemplos como dados até a API subir.

## 1. Visão geral

```
Front (chat guiado, cartão, acompanhamento, Assess)
   │  HTTP/JSON  /api/v1/...
   v
Back (Node + Express + TS + PostgreSQL)
   │  1. mascara o relato e grava só o texto mascarado
   │  2. põe a análise na fila e devolve o protocolo na hora
   │  3. worker: POST /v1/analisar na pipeline (até 180 s)
   │  4. aplica limiar e R8, calcula score e M, monta o plano a partir do catálogo
   v
Pipeline (Python, HTTP/JSON): detecção (confiança) + família, estágio e fatores
```

Quem faz o quê:

| Decisão | Quem |
|---|---|
| Confiança da detecção, família, estágio, dimensões, fatores I/E/D/A/U, condições de piso, motivos | pipeline |
| Limiar (0,60) e regra R8, ou seja, F0 ou inconclusivo abaixo do limiar | back |
| Score, faixa, M | back (regra fixa, `conteudo/score/regra-score.json`) |
| Playbook, ações, "não faça", encaminhamentos, normas, limites | back (só itens de `conteudo/`) |
| Texto do usuário | o back não gera texto: tudo o que o cartão mostra vem do catálogo, da taxonomia ou dos motivos da pipeline |

## 2. Convenções

- **Base:** `/api/v1`. JSON em UTF-8. CORS liberado só para a origem do front.
- **Decimais são texto:** `"0.87"`, `"1.05"`, `"22.5"`. Nunca `Number`. Vale para o front e para a pipeline (D09 de `docs/progresso-conteudo.md`).
- **Datas** em ISO 8601 com fuso: `2026-11-25T14:02:00-03:00`.
- **Protocolo:** `DCM-2026-7K3Q-9XHM`, com 8 caracteres aleatórios em base32 de Crockford (sem I, L, O, U; o back aceita minúsculas e hífen faltando).
  - Não há login no MVP: **o protocolo é a única chave de acesso ao caso**. Por isso ele não pode ser sequencial. O exemplo `DCM-2026-000123` das telas de referência deixaria qualquer pessoa ler os casos dos outros só trocando o número.
- **Código do Assess:** `AVA-2026-3F9W-KQ2M`, mesmo alfabeto do protocolo. Liga a avaliação da empresa aos casos dela, sem login.
- **Limites de uso por IP:** criar caso, 10 por hora; criar Assess, 10 por hora; consultas, 120 por minuto. Acima disso, `429`.
- **Erros:** sempre no formato abaixo.

  ```json
  {"erro": {"codigo": "nao_encontrado", "mensagem": "Protocolo não encontrado.", "detalhes": null}}
  ```

  | HTTP | `codigo` | Quando |
  |---|---|---|
  | 400 | `entrada_invalida` | corpo fora do schema (`detalhes` lista os campos) |
  | 404 | `nao_encontrado` | protocolo ou código inexistente; também para formato inválido, sem dizer qual dos dois |
  | 409 | `em_analise` | cartão pedido antes de a análise terminar |
  | 409 | `camada_bloqueada` | respostas da camada 2 do Assess sem a camada liberada |
  | 429 | `limite_excedido` | limite de uso |
  | 500 | `erro_interno` | qualquer outro (sem detalhe técnico na resposta) |

## 3. Endpoints para o front

### 3.1 Criar caso: `POST /api/v1/casos`

O chat chama esta rota depois do consentimento e das perguntas fixas.

```json
{
  "consentimento": {"aceito": true, "versao_texto": "1.0.0"},
  "perfil": "empresa",
  "tipo_relato": "pagamento",
  "relato": "paguei um boleto de 4.800 hj umas 10h pro fornecedor de tinta...",
  "respostas": {
    "pagamento_feito": "sim", "quando": "hoje", "meio_pagamento": "boleto",
    "pediu_senha_codigo_ou_app": "nao", "canal_de_sempre": "nao", "dados_de_clientes": "nao"
  },
  "avaliacao": null
}
```

- `consentimento.aceito` precisa ser `true`. `versao_texto` é a versão do texto de consentimento de `conteudo/chatbot/` e fica gravada com o caso.
- `perfil`: `empresa` ou `pessoa_fisica`. Pessoa física sempre tem M = 1,00.
- `tipo_relato` e `respostas` seguem os valores de `$defs.tipoRelato` e `$defs.respostasGuiadas` do schema. Todas as respostas são opcionais, porque dependem do caminho no chat.
- `relato`: de 1 a 4000 caracteres. **Só a versão mascarada é gravada.** CPF, CNPJ, RG, cartão, e-mail, telefone e conta bancária viram marcadores (`[CPF]`, `[TELEFONE]` etc.).
- `avaliacao`: código do Assess da empresa (opcional). O front pode guardar o último código no navegador e enviar aqui.

Resposta `202`:

```json
{"protocolo": "DCM-2026-7K3Q-9XHM", "estado": "na_fila", "criado_em": "2026-11-25T14:02:00-03:00"}
```

A tela "Corrigir uma resposta" do chat vale só antes do envio. Depois do envio, o caso não muda.

### 3.2 Andamento: `GET /api/v1/casos/{protocolo}/andamento`

O chat consulta esta rota a cada 3 s até `estado = concluido`, mostrando "Pode levar até 2 minutos". A página de acompanhamento também usa esta rota.

| `estado` | Significado |
|---|---|
| `na_fila` | aguardando a vez (`posicao_fila` preenchida) |
| `analisando` | a pipeline está trabalhando |
| `concluido` | cartão pronto (`resumo` preenchido) |

Não existe estado de erro para o usuário. Se a pipeline falhar 3 vezes, o caso termina como **inconclusivo** com `abstencao.motivo = "analise_indisponivel"`, e o cartão mostra só as ações gerais seguras (GER-01 a GER-04). Ninguém fica sem orientação.

Quando o caso está concluído, a resposta traz:
- o `resumo` (título, score, faixa, "faça agora"), usado no fim do chat;
- `proximo_prazo`, `progresso` e `linha_do_tempo`;
- o `plano` resumido com as marcações.

Exemplo completo em `docs/exemplos/andamento-R03.json`.

### 3.3 Cartão: `GET /api/v1/casos/{protocolo}/cartao`

Devolve o Cartão do Incidente completo (`$defs.CartaoIncidente`). Responde `409 em_analise` se a análise não terminou. Exemplos: `docs/exemplos/cartao-R03.json` (alto, 70) e `docs/exemplos/cartao-R28-inconclusivo.json`.

O que o front precisa saber:
- `estado`:
  - `classificado`: ameaça com score;
  - `sem_ameaca`: F0, com score calculado até o teto de 15. Mostrar o número ou só "sem ameaça" é a dúvida 3 do conteúdo;
  - `inconclusivo`: `classificacao`, `score` e `enquadramento` vazios, `abstencao` preenchida com as hipóteses e a pergunta.
- `faca_agora` aponta para uma ação que também está dentro de `plano`.
- `plano[].prazo_ate` é contado a partir de `criado_em` (decisão D11 do design). A prevenção não tem prazo e vem à parte, em `prevencao`.
- `score.fatores[].pontos` já vem pronto (`"22.5"`), assim como `soma_ponderada`, `bruto`, `M` e `M_origem`. Não faça conta no front.
- `enquadramento[].situacao = "a_conferir"` corresponde à etiqueta "A conferir na norma". Norma com `verificar: true` nunca sai como `aplica_se`.
- `acao.verificar = true`: o texto tem um prazo ou norma marcado `[verificar]`.
- `limites`: sempre mostrar.

### 3.4 Marcar ação: `PUT /api/v1/casos/{protocolo}/acoes/{catalogo_id}`

```json
{"feita": true, "nota": "Protocolo do banco anotado às 14h18"}
```

- `nota` é opcional, com até 280 caracteres. O back passa a nota pelo mesmo mascaramento do relato.
- Resposta `200`: a ação atualizada e o `progresso` do caso.
- Responde `404` se a ação não pertence ao plano do caso.
- Para desmarcar, envie `{"feita": false}`.

### 3.5 Questionário do Assess: `GET /api/v1/assess/questionario`

Devolve as perguntas de `conteudo/assess/questionario.json` só com o que a tela usa:
- pergunta: `id`, `ordem`, `camada`, `texto`, `funcao`, `peso`, `critica`, `admite_nao_se_aplica`, `lacuna` e `referencias`. A `lacuna.descricao` é o texto de "Por que perguntamos" na tela;
- também `escala_resposta`, `camadas`, `funcoes` e `versao`.

### 3.6 Avaliação do Assess

| Rota | O que faz |
|---|---|
| `POST /api/v1/assess` | cria a avaliação com as respostas da camada 1 (triagem) |
| `PATCH /api/v1/assess/{codigo}` | acrescenta respostas e recalcula; para a camada 2, envie `"camada": 2` |
| `GET /api/v1/assess/{codigo}` | resultado e plano de prevenção (Guide) |

```json
{"perfil": "empresa", "camada": 1, "respostas": {"Q01": 1, "Q04": 1, "Q05": 3, "Q09": 1, "Q23": "nao_sei"}}
```

- **Valores aceitos:** inteiro de 0 a 4, `"nao_sei"` ou `"nao_se_aplica"`. `"nao_se_aplica"` só vale nas perguntas que o admitem.
- **Perguntas consideradas no cálculo:** as da camada 1, mais as da camada 2 depois de um `PATCH` com `"camada": 2`.
- **Camada 2:** só é aceita se a triagem a liberar (m ≥ 0,40); senão, `409 camada_bloqueada`.
- **Resposta:** as três rotas devolvem o mesmo resultado (exemplo em `docs/exemplos/assess-resultado.json`, com m = 0,42 e M = 1,05). Campos principais:
  - `maturidade_percentual` e `niveis_funcao` (percentual e nível por função do NIST CSF, para o radial);
  - `M_base` (sem o piso das lacunas críticas) e `M_por_familia`. O M de um incidente depende da família, porque o piso de 1,05 só vale nas famílias ligadas à pergunta crítica;
  - `lacunas`: nível 2 ou menos, ou "Não sei". As críticas vêm primeiro, depois as de maior peso e depois as de menor nível;
  - `guide`: ações de prevenção (PV-xx) sem repetição, na ordem das lacunas, com `prioridade` igual a `critica` quando vêm de lacuna crítica;
  - `valido_ate`: 180 dias. Depois disso, o caso volta a usar M = 1,00.

### 3.7 Saúde: `GET /api/v1/saude`

```json
{"status": "ok", "banco": "ok", "pipeline": "ok", "versoes_conteudo": {"taxonomia": "1.0.0", "regra_score": "1.0.0", "catalogo": "1.0.0", "normas": "1.0.0", "questionario": "1.0.0"}}
```

### 3.8 Esclarecimento (se der tempo antes de 03/12)

`POST /api/v1/casos/{protocolo}/esclarecimento` com `{"resposta": "..."}`. Só é aceito em caso inconclusivo que tenha pergunta. Faz uma nova análise, uma vez só (regra da abstenção: no máximo uma rodada).

## 4. Serviço da pipeline (Jaime)

O back usa duas rotas. Outras rotas que a pipeline tiver (classificar, chat) não são chamadas no MVP.

### 4.1 `POST {PIPELINE_URL}/v1/analisar`

- **Pedido:** `$defs.PedidoAnalise`. **Resposta 200:** `$defs.RespostaAnalise`. Exemplos: `docs/exemplos/pipeline-pedido-R03.json` e `pipeline-resposta-R03.json` (classificado), e o par R28 (inconclusivo).
- **Chamada:** síncrona, com tempo limite de **180 s** no back (o modelo local leva de 78 a 85 s).
- **Tentativas:** até 3 (falha de rede, 5xx, tempo esgotado ou resposta fora do schema), com espera de 5 s e 20 s entre elas. Depois disso, o caso termina como inconclusivo com motivo `analise_indisponivel`.
- **Idempotência:** o `analise_id` é o mesmo nas três tentativas.
- **Relato:** a pipeline recebe o relato já mascarado pelo back. Se ela mascarar de novo antes do modelo, os marcadores precisam ser os mesmos.
- **Respostas de erro:** `422` para entrada que a pipeline recusa e `503` quando o modelo está indisponível. O back trata os dois como falha e tenta de novo.

O que a resposta precisa respeitar (o back confere, e uma resposta fora disso conta como falha):

1. **Só a taxonomia.**
   - `familia` de F0 a F8 e `estagio` de E0 a E4;
   - `dimensoes_impacto` pelos ids de `taxonomia.json`;
   - `condicoes_piso` só com `ransomware_ativo`, `vazamento_sensivel_confirmado` ou `perda_financeira_em_andamento`.
2. **Fatores inteiros de 0 a 4**, pelo critério de cada nível em `regra-score.json`, com **E igual ao número do estágio** (E4 → `"E": 4`).
3. **Decimais como texto, com duas casas:** `"confianca": "0.91"`. Um `0.91` numérico é recusado.
4. **`estado = classificado`** exige família, estágio, fatores e pelo menos um motivo, com `abstencao: null`.
5. **`estado = inconclusivo`** exige família e fatores nulos, `condicoes_piso` vazio e `abstencao` com as condições A1–A6, até 3 hipóteses e a pergunta. É o caso do R28: confiança acima do limiar, mas duas famílias possíveis (A4).
6. **Com confiança abaixo do limiar, a classificação vem do mesmo jeito.** Quem decide é o back: sai F0 só se a família for F0 e nenhum sinal de `sinais` (nem das respostas do chat) for verdadeiro; senão, inconclusivo com A1 (regra R8). A confiança nunca entra no score.
7. **Sem texto de ação, de norma nem de score.** Quem monta isso é o back, a partir do catálogo.
8. **`motivos` e `justificativas_fatores`** aparecem para o usuário: são frases curtas e em linguagem simples, sem nomes nem dados.

### 4.2 `GET {PIPELINE_URL}/v1/saude`

```json
{"status": "ok", "modelo": {"nome": "classificador-regras", "versao": "0.1.0", "modo": "regras"}}
```

`modo`: `regras` no plano B, `modelo` no classificador treinado, `misto` quando combina os dois. O valor vai para o cartão (`modelo`), para a banca saber o que gerou o resultado.

### 4.3 Para fechar com o Jaime

1. Formato das rotas e do JSON acima, principalmente decimais como texto, E igual ao estágio e `sinais`.
2. Quem mascara: a proposta é que o back mascare antes de gravar e a pipeline mascare de novo antes do modelo, com os mesmos marcadores (a lista de demandas dele já prevê o mascaramento).
3. URL estável da demonstração e se é modelo local ou API. Só muda o tempo limite.
4. Enquanto a pipeline não sobe, o back usa um **simulador** com o mesmo contrato: devolve os rótulos do conjunto-ouro (`dev`) quando o relato bate e, nos demais casos, aplica regras simples. Assim, front e back se integram sem esperar.

## 5. O que o back faz com a resposta (resumo)

Detalhe da regra em `docs/conteudo.md`, seção 4.

1. **Limiar e R8:**
   - abaixo do limiar, sem família F0 ou com algum sinal: inconclusivo (A1);
   - abaixo do limiar, com F0 e sem nenhum sinal: `sem_ameaca`.
2. **M:**
   - pessoa física: 1,00;
   - empresa sem avaliação, com avaliação vencida ou com cobertura abaixo de 80%: 1,00;
   - nos demais casos, a regra do M com a família do incidente, que pode acionar o piso de 1,05.
3. **Score**, na ordem: fórmula, arredondamento meio para cima, pisos, teto de F0 e limite de 100. Aritmética decimal, sem `Number` nem `toFixed`.
4. **Playbook pelo gatilho:**
   - dimensão `financeiro` com E4: PB-PIX-BOLETO;
   - F2 em E3 ou E4: PB-RAN;
   - F4 em E3 ou E4, ou exposição de dados pessoais confirmada: PB-VAZ;
   - F1 em E3, ou F3 em E3 ou E4: PB-SEN.

   Variante pelo estágio (ex.: PB-PIX-BOLETO sem pagamento em E1 ou E2). Família sem playbook: ações gerais.
5. **Ações condicionais pelas respostas do chat:**
   - `meio_pagamento = pix`: PIX-C02 como primeira ação. Nos outros meios, e em "não sei", PIX-C03.
   - Encaminhamento do MED só quando o meio é Pix.
   - Senha, código ou app: PIX-C05.
   - Dados de clientes: PIX-I07.
   - "Não sei" mantém a ação quando ela é segura em qualquer hipótese (ex.: PIX-I03).
6. **Normas:** as da família somadas às das ações incluídas. Norma com `verificar: true` sai como `a_conferir`.
7. **Versões:** grava com o caso a versão de cada arquivo de `conteudo/` usado.

## 6. Pendências com o Brunno (front e conteúdo do chat)

1. Os ids de `tipo_relato` e de `respostas` são provisórios. Quando sair `conteudo/chatbot/`, o schema muda junto.
2. Trocar o protocolo de exemplo das telas (`DCM-2026-000123`) pelo formato aleatório (seção 2).
3. O texto do chat diz que **nomes** e números de conta são mascarados. O back mascara números de conta, mas nomes não: isso exige reconhecimento de entidades e fica fora do MVP. A proposta é tirar "nomes" do texto, ou o Jaime confirmar que a pipeline cobre nomes.
4. Os limites padrão (casos sem playbook ou inconclusivos) usam por enquanto as três primeiras frases dos limites do PB-PIX-BOLETO, até sair o texto de limites de `conteudo/chatbot/` (demanda de 03/12).
