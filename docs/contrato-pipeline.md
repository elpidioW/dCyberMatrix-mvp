# Contrato da pipeline de IA (rascunho v0.1)

> Proposta de Jaime para fechar com Kezer (back). Escrito em 29/11/2026. **Ainda não validado pela equipe.** As três rotas estão implementadas em `pipeline/`.
> Base: `PROGRESSO.md`, `docs/conteudo.md`, `conteudo/` (taxonomia, regra do score, catálogo, conjunto-ouro), a *Arquitetura do MVP* (17/11)
> e a *Documentação do Protótipo e Pipeline* (20/10). O rascunho `cartao_incidente_contrato_v0.1.json`, citado na arquitetura, não está
> neste repositório; se existir, este documento deve ser conciliado com ele.

## 1. Princípios

- A pipeline **interpreta e redige**. Ela não calcula score nem fator M, e não monta o cartão: isso é do back.
- Saídas de lista fechada: família, estágio, dimensões, fatores, condições de piso, ações (`catalogo_id`) e normas (`id` de `normas.json`).
- Dados pessoais são mascarados **antes** de qualquer modelo. O mascaramento por padrões não garante remover tudo (nomes, por exemplo).
- O texto do relato é **dado**, nunca instrução (há casos de injeção no conjunto-ouro).
- Na dúvida, o resultado é `inconclusivo` (R8), nunca "seguro".
- Decimais trafegam como texto (`"0.82"`), como no restante do conteúdo.

## 2. Endpoints

| Método e caminho | Faz | Chamado quando |
|---|---|---|
| `GET /v1/saude` | Estado do serviço, motor disponível (regras, modelo) e versões do conteúdo | Monitoramento e demonstração |
| `POST /v1/analisar` | Mascara, **detecta se há ameaça** e **classifica**; devolve também as perguntas que faltam | Ao receber o relato e de novo com as respostas |
| `POST /v1/recomendar` | Escolhe e ordena ações do catálogo, adapta a redação e propõe o enquadramento a partir da base | Depois de o back calcular o score |

Detecção e classificação saem numa chamada só (uma ida ao modelo), em blocos separados. `/chat` fica fora desta versão.
O back chama a pipeline por fila; a pipeline responde de forma síncrona.

```
relato ─► back ─► /v1/analisar ─► (perguntas? usuário responde ─► /v1/analisar de novo)
                      │
                      ▼
          back calcula M, score e faixa
                      │
                      ▼
                /v1/recomendar ─► back revalida catalogo_id e registro_id ─► cartão
```

## 3. `POST /v1/analisar`

### Entrada
```json
{
  "contrato": "0.1",
  "protocolo": "DCM-2026-000001",
  "relato": "chegou um e-mail dizendo que a conta da loja vai ser bloqueada hoje; ninguém clicou",
  "contexto": {"meio_pagamento": null, "setor": null, "trata_dados_pessoais": null},
  "respostas_triagem": []
}
```

### Saída
```json
{
  "contrato": "0.1",
  "protocolo": "DCM-2026-000001",
  "relato_mascarado": "chegou um e-mail dizendo que a conta da loja vai ser bloqueada hoje; ninguém clicou",
  "mascaramento": {"aplicado": true, "tipos": []},
  "deteccao": {
    "resultado": "ameaca",
    "incidente_confirmado": false,
    "confianca": "0.82",
    "origem_da_confianca": "regras+modelo",
    "sinais": [
      {"sinal": "ameaça de bloqueio com prazo curto", "trecho": "vai ser bloqueada hoje", "fonte": "regra"}
    ]
  },
  "classificacao": {
    "estado": "classificado",
    "familia": "F1",
    "tipo": "Phishing",
    "estagio": "E1",
    "dimensoes_impacto": ["confidencialidade"],
    "fatores": {"I": 2, "E": 1, "D": 0, "A": 1, "U": 1},
    "condicoes_piso": [],
    "tipos_identificados": [
      {"id": "1.2.1", "papel": "vetor", "situacao": "observado", "evidencia": "chegou um e-mail dizendo que a conta da loja vai ser bloqueada"}
    ],
    "abstencao": null
  },
  "perguntas": [],
  "meta": {"motor": "regras+modelo", "modelo": "<nome no Ollama>", "taxonomia": "1.0.0", "tempo_ms": 0}
}
```

### Detecção: duas perguntas diferentes
- `resultado`: há ameaça no relato? `ameaca`, `sem_ameaca` (F0) ou `inconclusivo`.
- **Detecção e classificação são independentes:** pode vir `ameaca` com `estado: "inconclusivo"` (a ameaça é clara, a família não).
  Nesse caso `incidente_confirmado` é `true` se houver comprometimento afirmado, ou `null`.
- `incidente_confirmado`: houve comprometimento ou impacto de fato? Derivado do estágio: `true` em E3 e E4; `false` em E0 a E2.
  Um phishing não clicado é **ameaça**, mas **não é incidente confirmado**. *(Definição a validar pela equipe.)*

O estágio nunca fica abaixo do que o relato afirma ter acontecido (clique: E2; senha digitada ou programa malicioso: E3; pagamento: E4),
e o fator U sai do estágio por critério fixo; os dois valem sobre a resposta do modelo.

`confianca` **não é uma probabilidade calibrada**: o número informado por um LLM sobre si mesmo não mede acerto. Proposta: combinar
sinais de regra com a concordância entre regras e modelo, e registrar a origem. O limiar de 0,60 (`regra-score.json`) segue provisório.

### Classificação
Mesmos nomes de `rotulos` em `conteudo/conjunto-ouro/relatos.json`, para a avaliação ser direta.
- `familia`: F0 a F8, uma só (R7). Cadeias seguem R3 (último passo confirmado).
- `estado: "inconclusivo"`: sem `familia`, `fatores` e `condicoes_piso`; preenche `abstencao` com `condicoes` (A1 a A6), `hipoteses` e
  `pergunta_esclarecimento`.
- `perguntas`: até 5 no total do caso (documentos de 20/10 e 17/11), só sobre o que o relato não informou.

### `tipos_identificados` (opcional)
Elementos observados no incidente, na taxonomia de **103 categorias** levantada pela equipe (*Taxonomia Ilícitos Cibernéticos*). Não
altera família nem score; o back pode ignorar o campo.

| Campo | Valores |
|---|---|
| `id` | id da categoria (ex.: `1.2.1`). Sem evidência do tipo específico, usar o grupo (ex.: `1.1`) |
| `papel` | `vetor`, `execucao`, `impacto` |
| `situacao` | `confirmado` (o relato sustenta), `observado` (está presente, sem efeito confirmado), `suspeito` |
| `evidencia` | trecho do relato mascarado |

Um item `suspeito` não gera enquadramento legal. Identificar um tipo não afirma que houve crime.

## 4. `POST /v1/recomendar`

### Entrada
`protocolo`, `relato_mascarado`, o bloco `classificacao` (como devolvido por `/v1/analisar` e validado pelo back), `score`
(`valor` e `faixa`; ausente em caso inconclusivo) e `contexto` (`meio_pagamento`, `setor`, `trata_dados_pessoais`).

### Saída
| Campo | Conteúdo |
|---|---|
| `playbook`, `variante`, `motivo_do_plano` | qual regra montou o plano |
| `acoes[]` | `catalogo_id`, `horizonte`, `ordem`, textos do catálogo (`texto`, `porque`, `prazo`, `quem_executa`, `como_verificar`, `condicao`), `irreversivel`, `verificar`, `normas`, `apoio[]` (documentos) e `justificativa` (`texto`, `citacoes`) ou `null` |
| `nao_faca[]` | ações do catálogo a evitar |
| `enquadramento[]` | `norma_id`, `registro_id` (ou `null` se fora do corpus), `nome`, `resumo`, `selo`, `motivo`, `verificar`, `trechos[]` |
| `base_de_apoio` | `aviso`, `leitura_complementar[]` e `referencias_instrucionais[]`: **rascunho, não exibir como norma aplicável** |
| `escalonar` | `true` com score ≥ 80, ou ≥ 55 com dados pessoais |
| `meta` | motor, modelo, versão do catálogo e da base, tempo e avisos |

Documento: `doc_id`, `camada` (`legal` ou `instrucional`), `fonte`, `dispositivo`, `idioma`, `titulo` e `trecho` (`null` quando a
licença não permite incluir), `url`, `origem`, `revisao`, `licenca` e `credito`. **Quem exibir um `trecho` deve exibir o `credito`**
(ver `pipeline/NOTICE.md`); na camada legal os dois vêm `null`.

- **No modo padrão (`regras`), as ações são escolhidas só por regra** (playbooks e catálogo). O modelo não escolhe, não cria e não reescreve
  ação. O modo opcional `reconciliada` está descrito em 4.1.
- A `justificativa` é gerada pelo modelo só com as fontes recuperadas, para até 3 ações imediatas. É descartada se citar fonte não fornecida,
  artigo, norma ou prazo ausente das fontes, comando ou endereço. **A validação confere as referências, não se a fonte sustenta a frase.**
  Se o modelo falhar, o plano sai completo, com o `porque` do catálogo.
- Enquadramento: normas da família e das ações. `verificar: true` nunca recebe `aplica_se`; Código Penal, leis e decretos de apoio são
  `contexto`; normas setoriais só entram com o setor informado. `aplica_se` hoje só ocorre para a LGPD, art. 46, com dados pessoais no caso.
- Ação de um meio de pagamento (ex.: MED do Pix) só entra quando o meio é conhecido e é esse.
- `registro_id`: `<referencial>:<dispositivo>` (ex.: `BR-L02:Art. 46`), ou só `<referencial>` quando a norma é citada inteira.
- **Divergência entre documentos:** o de 20/10 permite ações fora do catálogo; a arquitetura de 17/11 e `docs/conteudo.md` exigem só o
  catálogo. Este contrato segue os mais recentes.

### 4.1 Modo `reconciliada` (opcional, desligado por padrão; experimental)
Ativado por `PIPELINE_RECOMENDACAO=reconciliada`. A arquitetura de 17/11 prevê que o modelo "escolhe itens". A regra e o modelo propõem
separadamente (o modelo não vê o plano da regra) e a pipeline combina:

| Garantia | |
|---|---|
| Nenhuma ação da regra é removida e a primeira ação é sempre a dela | opinião contrária vira `sinalizacoes` |
| O modelo só acrescenta ações do catálogo compatíveis com família e meio de pagamento | com trecho literal do relato, no máximo 3, nunca irreversível nem `nao_faca` |
| Ordem | dentro de cada horizonte, só troca entre ações que os dois escolheram |
| Enquadramento, `nao_faca` e `escalonar` | não passam pelo modelo |
| Inconclusivo, F0 ou falha do modelo | vale só a regra (`meta.modo: "regras"`) |

Campos: `acoes[].origem` (`regra`, `modelo`, `ambos`), `acoes[].condicao_avaliada` (`situacao`: `vale`, `nao_vale`, `nao_sei`; `trecho`),
`sinalizacoes[]` (`tipo`, `catalogo_id`, `detalhe`; **para revisão, não para o usuário final**) e `meta.modo`.

**As garantias conferem forma, não acerto.** No teste de 29/11, o modelo acrescentou ações desproporcionais (ex.: trocar senha sem ninguém
ter clicado) e os dois vereditos de condição conferidos estavam errados, apesar de citarem trecho real. **O front não deve ocultar ação por
causa de `condicao_avaliada`.** Não usar este modo com usuários antes de a equipe avaliar.

### 4.2 Sugestões por semelhança (opcional)
Com `PIPELINE_EMBEDDINGS=ligado`, `base_de_apoio.sugestoes_por_semelhanca` traz até 5 referências instrucionais parecidas com o relato
(MiniLM multilíngue, em CPU). Não alteram nenhum outro campo e não são validadas. `meta.embeddings` informa o modelo.

## 5. Erros
`400` entrada fora do schema; `422` relato vazio ou ilegível; `503` modelo indisponível (a pipeline responde com o motor de regras quando
possível, com `meta.motor: "regras"`); `500` falha interna, sem devolver o relato na mensagem.

## 6. Motores
1. **Regras** (plano B): sinais por palavra-chave e padrão. Funciona sem modelo.
2. **Modelo** pelo Ollama (GPU compartilhada), com saída restrita por schema. Em 29/11/2026 o servidor respondia com a versão 0.40.19 e
   tinha só o `gemma2:9b` (Q4_0). A saída restrita por schema **ainda precisa ser testada** com esse modelo. O acesso exige a VPN.
3. **Reconciliação:** evidência técnica prevalece (R1); divergência reduz a confiança.

URL e modelo vêm de variáveis de ambiente (`OLLAMA_HOST`, `PIPELINE_MODELO`), sem valores fixos no código.

### Uso do servidor compartilhado
Não excluir nem alterar modelos ou configurações existentes. Antes de baixar um modelo, avisar. Evitar parâmetros que forcem a recarga
de um modelo em uso (por exemplo, mudar o tamanho de contexto) e não descarregar modelos (`keep_alive: 0`).

## 7. Avaliação
Só o conjunto `dev` (12 relatos) para ajustar; o `teste` (18) apenas para medir, sem leitura por quem ajusta. Medir: `deteccao`,
`estado`, `familia`, `estagio`, fatores, score dentro de `faixa_aceita`, `primeira_acao` e **erro grave** (reprova o caso). Registrar o
tempo por chamada. Com esse tamanho, os números indicam falhas, mas não comprovam qualidade. `tipos_identificados` ainda não tem rótulo.

## 8. A decidir
1. `incidente_confirmado` = estágio E3 ou E4? (equipe)
2. Os três endpoints desta versão atendem o back? A arquitetura propunha `analisar`, `classificar` e `chat`. (Kezer)
3. A pipeline devolve o enquadramento, ou o back o monta a partir da família e das normas? (Kezer e Jaime)
4. Onde a pipeline roda na demonstração e como alcança o servidor do Ollama. (Jaime e Kezer)
5. Consulta à URLhaus entra no MVP? A arquitetura a previa para a semana 3. (equipe)
