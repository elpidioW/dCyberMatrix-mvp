# API do back e contrato com a pipeline

Situação: **1.1.0 (01/12/2026), implementada no back**. Responsável: Kezer. O contrato com a pipeline é o do Jaime (`docs/contrato-pipeline.md`, v0.1); a seção 4 diz como o back o usa.

O schema formal do cartão está em `docs/contrato-cartao.json` (JSON Schema Draft 2020-12). Este documento explica o schema e lista os endpoints. Os exemplos estão em `docs/exemplos/` e passam no schema; o front os usa no modo demonstração.

## 1. Visão geral

```
Front (chat guiado, cartão, acompanhamento, Assess)
   │  HTTP/JSON  /api/v1/...
   v
Back (Node + Express + TS + PostgreSQL)
   │  1. mascara o relato e grava só o texto mascarado
   │  2. põe a análise na fila e devolve o protocolo na hora
   │  3. fila: POST /v1/analisar na pipeline (até 180 s)
   │  4. confere limiar e R8, calcula M e score
   │  5. POST /v1/recomendar; revalida o plano (ou monta pelo catálogo se falhar)
   v
Pipeline (Python, HTTP/JSON, docs/contrato-pipeline.md): detecção, classificação e plano por regra
```

Quem faz o quê:

| Decisão | Quem |
|---|---|
| Detecção (`resultado`, confiança, sinais), família, estágio, dimensões, fatores, condições de piso | pipeline (`/v1/analisar`) |
| Conferência final do limiar (0,60) e da R8 com as respostas do chat | back |
| Score, faixa, M | back (regra fixa, `conteudo/score/regra-score.json`) |
| Playbook, ações, "não faça" e enquadramento | pipeline (`/v1/recomendar`, por regra), revalidados pelo back; se a rota falhar, o back monta com a mesma regra |
| Encaminhamentos, limites, ações condicionais pelas respostas do chat | back (só itens de `conteudo/`) |
| Texto do usuário | o back não gera texto: tudo o que o cartão mostra vem do catálogo, da taxonomia ou dos sinais da pipeline |

## 2. Convenções

- **Base:** `/api/v1`. JSON em UTF-8. CORS liberado só para a origem do front.
- **Decimais são texto:** `"0.87"`, `"1.05"`, `"22.5"`. Nunca `Number`. Vale para o front e para a pipeline (D09 de `docs/progresso-conteudo.md`).
- **Datas** em ISO 8601 com fuso: `2026-11-25T14:02:00-03:00`.
- **Protocolo:** `DCM-2026-7K3Q-9XHM`, com 8 caracteres aleatórios em base32 de Crockford (sem I, L, O, U; o back aceita minúsculas e hífen faltando).
  - Não há login no MVP: **o protocolo é a única chave de acesso ao caso**. Por isso ele não pode ser sequencial. O exemplo `DCM-2026-000123` das telas de referência deixaria qualquer pessoa ler os casos dos outros só trocando o número.
- **Código do Assess:** `AVA-2026-3F9W-KQ2M`, mesmo alfabeto do protocolo. Liga a avaliação da empresa aos casos dela, sem login.
- **Limites de uso por IP:** criar caso, 10 por hora; criar Assess, 10 por hora; consultas, 120 por minuto. Acima disso, `429` com `Retry-After`. Os três valores são configuráveis (`LIMITE_*` em `back/.env.example`); na demonstração, com todos na mesma rede, aumente.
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
- o `resumo` (título, estado do cartão, `familia` — código F0–F8 ou `null` no inconclusivo —, score, faixa, "faça agora"), usado no fim do chat; a `familia` escolhe a frase de `conteudo/chatbot/resumos.json`;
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
- `score.fatores[].pontos` já vem pronto (`"22.5"`, `"3.75"`: uma ou duas casas), assim como `soma_ponderada`, `bruto`, `M` e `M_origem`. Não faça conta no front. `o_que_pesou` é o critério do nível em `regra-score.json`.
- `enquadramento[].situacao = "a_conferir"` corresponde à etiqueta "A conferir na norma". Só sai `aplica_se` quando a pipeline marca `aplica_se` e a norma não tem `verificar: true` (hoje, só a LGPD art. 46 com dados pessoais no caso). Os selos `pode_se_aplicar` e `contexto` da pipeline viram `a_conferir`.
- `modelo` é `null` quando a análise não foi feita (`abstencao.motivo = "analise_indisponivel"`). Com a pipeline simulada, `modelo.nome` é `pipeline-simulada`.
- `prevencao` traz até 4 ações.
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

### 3.8 Esclarecimento (previsto, não implementado)

**O MVP não tem esta rota.** No caso inconclusivo, o cartão mostra a pergunta de esclarecimento (`abstencao.pergunta`, vinda da pipeline) e orienta a pessoa a fazer um novo relato com essa informação, que gera outro protocolo.

Quando for implementada: `POST /api/v1/casos/{protocolo}/esclarecimento` com `{"resposta": "..."}`. Só é aceito em caso inconclusivo que tenha pergunta. Faz uma nova análise, uma vez só (regra da abstenção: no máximo uma rodada).

## 4. Serviço da pipeline (Jaime)

O contrato é `docs/contrato-pipeline.md` (v0.1), implementado em `pipeline/`. O back usa três rotas: `GET /v1/saude`, `POST /v1/analisar` e `POST /v1/recomendar`.

- **`protocolo`:** o back manda o id interno do caso (UUID), não o protocolo, que é a chave de acesso do usuário.
- **`contexto`:** `meio_pagamento` vem do chat (`nao_sei` vira `null`); `trata_dados_pessoais` é `true` quando o chat diz que houve dados de clientes; `setor` vai `null`.
- **`respostas_triagem`:** só as respostas "sim" do chat, como frase (ex.: `chat.pagamento_feito`: "Já fiz o pagamento."). Respostas "não" não vão, para não virar sinal falso nas regras.
- **Chamada:** síncrona, com tempo limite de 180 s (`PIPELINE_TEMPO_LIMITE_MS`). Até 3 tentativas (rede, HTTP diferente de 200, tempo esgotado, resposta fora do contrato), com espera de 5 s e 20 s. Depois disso, o caso termina inconclusivo com `analise_indisponivel` e só as ações GER-01 a GER-04.
- **`/v1/recomendar`:** chamado só em caso classificado, com o score já calculado. Se falhar, o back monta o plano com a mesma regra (`back/src/cartao/plano.ts`, cópia de `pipeline/app/selecao.py`), e o caso não perde a tentativa.
- **O que o back confere na resposta:** `contrato = "0.1"`, família, estágio, dimensões e condições de piso da taxonomia, fatores inteiros de 0 a 4, confiança como texto com duas casas. Fora disso, conta como falha. O fator E é sempre o número do estágio, mesmo que venha outro.
- **O que o back confere no plano:** ação do catálogo, sem `nao_faca` nem prevenção no plano, MED e ações só de Pix apenas com Pix, PIX-C05 fora se o chat disse que não houve senha nem instalação, PIX-I07 fora se não houve dados de clientes. Playbook ou variante inexistente, ou plano vazio depois da conferência: vale o plano do back.
- **Sem `PIPELINE_URL`:** o back usa a pipeline simulada (`back/src/pipeline/simulada.ts`), no mesmo formato: rótulos do conjunto-ouro quando o relato é um dos 30 e regras simples nos demais.

## 5. O que o back faz com a resposta (resumo)

Detalhe da regra em `docs/conteudo.md`, seção 4.

1. **Limiar e R8** (a pipeline já aplica; o back confere de novo):
   - classificado com família diferente de F0 e confiança abaixo do limiar: inconclusivo (A1);
   - F0 (ou `resultado = sem_ameaca`) com pagamento feito ou senha/instalação no chat: inconclusivo (A1);
   - F0 sem esses sinais: `sem_ameaca`, com score até o teto de 15 e só GER-05.
2. **M:**
   - pessoa física: 1,00;
   - empresa sem avaliação, com avaliação vencida ou com cobertura abaixo de 80%: 1,00;
   - nos demais casos, a regra do M com a família do incidente, que pode acionar o piso de 1,05.
3. **Score**, na ordem: fórmula, arredondamento meio para cima, pisos, teto de F0 e limite de 100. Aritmética decimal, sem `Number` nem `toFixed`.
4. **Playbook pelo gatilho** (mesma ordem da pipeline):
   - F2 em E3 ou E4: PB-RAN (sem sinal de ransomware, só RAN-C01, RAN-C03 e GER-03);
   - F1, F2, F3 ou F7 em E4 com impacto financeiro (ou F7): PB-PIX-BOLETO;
   - F4 em E3 ou E4, ou F5 em E4 com dados pessoais expostos: PB-VAZ;
   - F1 em E3, ou F3 em E3 ou E4: PB-SEN;
   - F1 ou F7 em E1 ou E2 com Pix ou boleto: PB-PIX-BOLETO, variante `sem-pagamento`;
   - F1 em E2: PB-SEN, variante `so-clique`.

   Família sem playbook: ações gerais (F5/F6: GER-07; F8: GER-08 e GER-09, com a GER-10 no lugar da GER-08 quando o chat diz que o pagamento foi feito; demais: GER-01 a GER-03).
5. **Ações condicionais pelas respostas do chat:**
   - `meio_pagamento = pix`: PIX-C02 como primeira ação. Nos outros meios, e em "não sei", PIX-C03.
   - Encaminhamento do MED só quando o meio é Pix.
   - Senha, código ou app: PIX-C05.
   - Dados de clientes: PIX-I07.
   - "Não sei" mantém a ação quando ela é segura em qualquer hipótese (ex.: PIX-I03).
6. **Normas:** as da família somadas às das ações incluídas; LGPD art. 48 e ANPD Res. 15 só com dados pessoais; normas setoriais ficam fora (o chat não pergunta o setor). Norma com `verificar: true` sai como `a_conferir`.
7. **Versões:** grava com o caso a versão de cada arquivo de `conteudo/` usado e a resposta completa da pipeline (`caso.analise`), para auditoria.

## 6. Pendências com o Brunno (front e conteúdo do chat)

1. ~~Os ids de `tipo_relato` e de `respostas` são provisórios.~~ Resolvido: `conteudo/chatbot/` (PR #12) é validado contra este contrato.
2. ~~Trocar o protocolo de exemplo das telas pelo formato aleatório.~~ Resolvido: o front usa o formato da seção 2.
3. O back usa o mesmo mascaramento da pipeline (mesmos marcadores). Nomes só são mascarados quando vêm depois de "meu nome é", "me chamo" ou "aqui é o/a"; nomes soltos no texto passam. O texto do chat não deve prometer mascarar nomes.
4. Os limites dos casos sem playbook (inconclusivos, F0, F5, F6 e F8) vêm de `conteudo/chatbot/limites.json`; com playbook, valem os `limites` do próprio playbook.
