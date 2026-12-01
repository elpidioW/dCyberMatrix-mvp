# Guia do conteúdo curado (`conteudo/`)

Este guia explica o que é cada arquivo de `conteudo/`, como os ids se ligam e como o back e a pipeline usam o conteúdo. Situação atual: **proposta** (versão 1.0.0, 24/11/2026). Nada aqui foi validado pelo professor; as divergências entre fontes e as decisões tomadas estão em `docs/progresso-conteudo.md`.

## 1. Arquivos

| Arquivo | O que é | Quem usa | Ids que define |
|---|---|---|---|
| `taxonomia/taxonomia.json` | Famílias F0–F8 (definição, exemplos, sinais, fronteiras, técnicas ATT&CK, normas), estágios E0–E4, dimensões de impacto, regras de desempate R1–R8 e critério de abstenção (A1–A6, limiar 0,60) | pipeline (saídas fechadas do classificador), back (validação do contrato) | `F0`–`F8`, `E0`–`E4`, `R1`–`R8`, `A1`–`A6` |
| `taxonomia/equivalencia.json` | Tabela F0–F8 → padrão Diego (Wiki). **Vazia** até a equipe decidir | Wallace, pipeline | — |
| `normas/normas.json` | Índice das normas citadas, cada uma com `nos_referenciais` e `verificar` | back (filtro do enquadramento legal), pipeline (ligação com `registro_id`) | `LGPD-ART46`, `CP-ART154A`, `BCB-PIX-MED`… |
| `score/regra-score.json` | Pesos, critério de cada nível 0–4 por fator, pisos, teto de F0, faixas, ordem de cálculo, arredondamento, regra do fator M e limiar de confiança | back (motor de score) | `baixo`, `moderado`, `alto`, `critico` |
| `score/casos-teste.json` | 27 casos de score e 19 casos de M, com entrada, saída esperada e, quando houver, o valor publicado na fonte | back (testes do motor) | `S-…`, `M-…` |
| `assess/questionario.json` | 25 perguntas do Assess (escala 0–4), camadas, lacunas e ações de prevenção | back (cálculo do M e Guide), front | `Q01`–`Q25`, `L01`–`L25` |
| `playbooks/catalogo.json` | 109 ações com `catalogo_id` e os 4 playbooks do MVP (PB-PIX-BOLETO, PB-SEN, PB-RAN, PB-VAZ) | back (plano do Cartão), pipeline (escolha de itens) | `PIX-C01`…, `PV-01`…, `GER-01`…, `PB-…` |
| `conjunto-ouro/relatos.json` | 30 relatos fictícios com rótulos: detecção, família, estágio, fatores, score esperado, normas, primeira ação e erro grave | pipeline (avaliação dos classificadores), back (testes de integração) | `R01`–`R30` |
| `chatbot/fluxo.json` | Textos das telas do chat, perfis, os 8 tipos de relato e as 6 perguntas fixas com a condição de exibição (`mostrar_se`). Chaves e valores iguais aos de `docs/contrato-cartao.json` | front (chat) | — |
| `chatbot/consentimento.json` | Texto de consentimento; a `versao` do arquivo é a `versao_texto` enviada ao criar o caso. Seções sem fonte ficam com `verificar: true` | front (chat), back (grava a versão) | — |
| `chatbot/resumos.json` | Frases do fim do chat por estado do cartão e por família (F0–F8) | front (chat) | — |
| `chatbot/limites.json` | O que a ferramenta não faz (resumo curto e itens) | front (chat), Cartão | `LIM-01`… |

Cada arquivo tem um JSON Schema em `_schemas/` (Draft 2020-12; `comum.schema.json` guarda as definições compartilhadas). O validador recusa qualquer JSON em `conteudo/` que não tenha schema registrado.

## 2. Como os ids se ligam

```
família (F1)
  ├── normas ─────────────► normas.json (LGPD-ART46, CP-ART171-P2A…)
  └── playbooks ──────────► PB-PIX-BOLETO
                               ├── acoes.contingencia/intervencao/depois ──► PIX-C01… (catalogo_id)
                               ├── nao_faca ───────────────────────────────► PIX-N01…, GER-N01…
                               ├── prevencao ──────────────────────────────► PV-04…
                               └── caso_referencia ────────────────────────► S-ROADMAP-03 (casos-teste)
pergunta (Q04) ── lacuna (L04) ── acoes ──► PV-04, PV-05 ── lacunas ──► L04   (conferido nos dois sentidos)
relato (R03) ── familia, normas, primeira_acao ──► ids acima
```

O validador confere todas as setas e também procura ids citados dentro de qualquer texto (ex.: "Ver PIX-I03"): um id citado tem de existir. O texto do relato (fala simulada do usuário) fica fora dessa varredura.

## 3. Convenções

- **Decimais são texto.** Pesos, M, limiares e notas aparecem como `"0.30"`, `"1.15"`. JSON não tem tipo decimal: lido como número, `1.15` vira ponto flutuante em Python e `Number` em JavaScript, e o erro binário entra na conta antes do arredondamento. Converta direto do texto para decimal.
- **Cabeçalho.** Todo arquivo tem `versao`, `atualizado_em`, `situacao` (`proposta`, `validado` ou `pendente`) e `fonte`. Todo item que vem de norma ou de documento tem `fonte`, e os itens de catálogo, pergunta e norma têm também `versao` e `atualizado_em`.
- **`verificar: true`.** Norma, prazo ou número que não está nos Referenciais (ou que a equipe decidiu conferir, como o art. 41 da LGPD e o MED). No texto aparece `[verificar]`. O Cartão **não** apresenta esses itens como certos.
- **`proposta: true`.** Item acrescentado nos rascunhos sem decisão da equipe (GER-07 a GER-09, PV-26).
- **MED é só Pix.** Qualquer item que cite o MED tem `meios_pagamento: ["pix"]`; o validador recusa o contrário.
- **Fim de linha LF, UTF-8 sem BOM.** Conferido pelo validador; `.gitattributes` fixa `eol=lf`.

## 4. Como o back usa

### Carga (seed)

Carregar `taxonomia`, `normas`, `questionario` e `catalogo` nas tabelas de conteúdo versionado (arquitetura de 17/11: `taxonomia`, `base_normativa`, `questionario`, `catalogo_acoes`). Guardar a `versao` de cada arquivo junto do caso, para saber com que conteúdo o Cartão foi montado.

### Motor de score

Função pura. Entradas: família, fatores I, E, D, A, U (inteiros de 0 a 4), M (decimal com duas casas) e as condições de piso afirmadas pela classificação. Ordem (`regra-score.json`, `ordem_calculo`):

```
soma   = 0,30·I + 0,25·E + 0,20·D + 0,15·A + 0,10·U        (decimal exato)
bruto  = 25 × soma × M                                     (decimal exato)
valor  = arredonda(bruto, 0 casas, meio para cima)
valor  = max(valor, piso de cada condição acionada)        (80 ransomware ativo; 70 vazamento sensível; 60 perda financeira)
se família = F0: valor = min(valor, 15)
valor  = min(valor, 100)
faixa  = 0–29 baixo; 30–54 moderado; 55–79 alto; 80–100 crítico
```

Sem ponto flutuante e sem `toFixed()`. Em TypeScript, trabalhe com inteiros (centésimos e milésimos) ou com uma biblioteca de decimal, e implemente o arredondamento meio para cima explicitamente.

**Teste do motor:** para cada item de `casos_score`, chame o motor com `entrada` e compare com `esperado` (no mínimo `final` e `faixa`; o ideal é comparar também `arredondado`, `piso_efetivo`, `teto_familia_aplicado` e `limite_aplicado`). Os casos `S-FLOAT-01`, `S-FLOAT-02` e `S-SENHA-SEM-FORM` existem para pegar ponto flutuante e arredondamento para o par.

### Fator M

```
sem formulário, ou formulário com mais de 180 dias               -> M = 1,00
aplicáveis  = perguntas apresentadas, menos "Não se aplica"
respondidas = aplicáveis com resposta ("Não sei" conta como respondida, nota 0)
se respondidas × 100 < 80 × aplicáveis                          -> M = 1,00
nota = nível ÷ 4
m    = soma(peso × nota) ÷ soma(peso), sobre as respondidas     (sem arredondar)
M    = arredonda(1,15 − 0,25 × m, 2 casas, meio para cima)
se alguma pergunta crítica tem nível ≤ 1 ou "Não sei" e a família do incidente
   está nas famílias dela                                       -> M = max(M, 1,05)
```

Teste com `casos_m`: entrada é `familia` + `formulario` (`idade_dias`, `apresentadas` opcional, `respostas`); a saída esperada traz `M`, `m`, cobertura, níveis por função (para o gráfico radial) e as lacunas críticas. Pessoa física ou usuário sem empresa: M = 1,00.

### Plano e enquadramento

- Só ações do catálogo (`catalogo_id`); recusar ação sem id ou com id desconhecido.
- Escolher a primeira ação pelo playbook (`primeira_acao`, ou `primeira_acao_condicional` quando a condição vale, ex.: Pix → PIX-C02).
- Mostrar sempre os itens `nao_faca` do playbook e os `limites`.
- Norma com `verificar: true` não aparece como "Aplica-se".
- Caso `inconclusivo`: sem score, sem norma, só as ações de `taxonomia.abstencao.acoes_permitidas`.

## 5. Como a pipeline usa

- **Classificador de detecção:** decide se o caso segue. A confiança é comparada com `regra-score.confianca_deteccao.limiar` (0,60, provisório). Abaixo dele não há score de gravidade: sai F0 se o classificador de família indicar F0 e não houver pedido de senha, código, pagamento, instalação ou clique; senão, `inconclusivo` (regra R8). A confiança nunca multiplica o score.
- **Classificador de família:** saída restrita a `F0`–`F8`, estágio `E0`–`E4`, dimensões pelos ids de `dimensoes_impacto` e fatores de 0 a 4 seguindo o `criterio` de cada nível em `regra-score.json`. As regras de desempate R1–R8 se aplicam nessa ordem.
- **Conjunto-ouro:** use só o `dev` para ajustar prompts, regras ou limiar. O `teste` é para medir: não deve ser lido por quem ajusta. Rótulos a comparar: `deteccao`, `estado`, `familia`, `estagio`, `primeira_acao` (ou uma das `primeiras_acoes_aceitas`) e se o score fica em `esperado.faixa_aceita`. Um erro grave (`erro_grave`) reprova o caso mesmo com a família certa. Com cerca de dois relatos de teste por família, leia o resultado como matriz de confusão.
- **Normas:** `registro_id` está vazio; ligar cada id de `normas.json` ao dispositivo correspondente do corpus normativo.

## 6. Como alterar o conteúdo

```bash
# 1. edite o JSON
# 2. recalcule os valores esperados (casos de teste e conjunto-ouro)
python conteudo/_ferramentas/referencia_score.py --regenerar
# 3. valide e rode os testes
python conteudo/_ferramentas/validar.py
python conteudo/_ferramentas/validar.py --inject-defects
python -m pytest conteudo/_ferramentas/tests
```

- Os campos `esperado` não são editados à mão: saem de `--regenerar`. O campo `valor_da_fonte` (número publicado num documento) é o oráculo independente: se a regra mudar e o documento não, o validador acusa.
- Pergunta nova: preencha `id`, `funcao`, `peso`, `critica`, `familias`, `lacuna`, `acoes`, `camada` e `origem`; uma origem nova precisa entrar na lista do schema (`_schemas/questionario.schema.json`). Inclua a lacuna nas ações de prevenção correspondentes.
- Arquivo novo em `conteudo/`: registre o schema em `ARQUIVOS`, no topo de `validar.py`.

## 7. Ferramentas

- `referencia_score.py`: cálculo de referência do score e do M em `decimal.Decimal`, com arredondamento meio para cima. Serve para gerar e conferir números; **não** é o motor do back.
- `validar.py`: schemas, codificação (UTF-8, LF, sem BOM), ids cruzados (inclusive dentro de textos), regra do MED, regra do `verificar`, recálculo de todos os casos de teste e do conjunto-ouro, varredura de privacidade (CPF, CNPJ, telefone, e-mail, marcas reais). `--inject-defects` injeta 12 defeitos conhecidos numa cópia em memória e confere que cada um é detectado.
- Dependência única: `jsonschema` (`requirements.txt`); para os testes, `pytest` (`requirements-dev.txt`). Nenhuma chamada de rede.
