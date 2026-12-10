# Teste de ponta a ponta (E2E)

Passa cada fluxo de `fluxos.json` pelo mesmo caminho da produção, sem banco:

```
relato + respostas do chat
  → mascaramento do back (back/src/casos/mascarar.ts)
  → pipeline por HTTP, motor por regras (/v1/analisar e /v1/recomendar)
  → cartão montado pelo código real do back (MontadorDeCartao), como faz a fila (back/src/casos/fila.ts)
```

## Como rodar

Precisa das dependências do back (`cd back && npm ci`) e do ambiente da pipeline (`pipeline/.venv`).

```bash
cd back
npx tsx ../e2e/rodar.ts                                   # sobe a pipeline local numa porta livre e encerra no fim
npx tsx ../e2e/rodar.ts --so F8,ROB-01                    # só um grupo ou um fluxo
npx tsx ../e2e/rodar.ts --saida /tmp/e2e.json             # grava o resultado
npx tsx ../e2e/rodar.ts --comparar /tmp/e2e.json          # mostra o que mudou desde a gravação
npx tsx ../e2e/rodar.ts --pipeline-url http://127.0.0.1:8770   # usa uma pipeline já de pé
```

Outro Python para a pipeline: `PIPELINE_PYTHON=/caminho/python`. Leva poucos segundos.

Com modelo (precisa da VPN; cerca de 10 s por fluxo):

```bash
OLLAMA_HOST=http://<servidor>:11434 PIPELINE_MODELO=gemma2:9b npx tsx ../e2e/rodar.ts --motor auto --saida /tmp/e2e-modelo.json
```

Com `--motor auto` a invariante de modo passa a exigir `misto` no cartão: se o modelo falhar e a pipeline responder só
com regras, o fluxo acusa.

## O que é conferido

**Invariantes** (falha = código de saída 1). Valem para qualquer fluxo:
- o cartão passa no schema `CartaoIncidente` de `docs/contrato-cartao.json`;
- a análise veio da pipeline no modo pedido (por regras, sem `--motor`; não da simulada);
- nenhum dado de `nao_pode_aparecer` chega ao cartão (mascaramento);
- ameaça nunca sai como `sem_ameaca`, nem caso com pagamento feito;
- quem já pagou não recebe "não pague" (GER-08);
- o cartão tem pelo menos uma ação.

**Expectativas** (só relatadas; com `--estrito`, também falham): estado, família, estágio e primeira ação, cada um como
lista do que é aceitável. São julgamento da equipe pela taxonomia (`conteudo/taxonomia/taxonomia.json`), não gabarito
revisado; onde a taxonomia admite mais de uma leitura, a lista tem mais de um valor.

## Formato de um fluxo

```json
{"id": "F7-02", "descricao": "loja falsa, Pix pago", "ameaca": true, "perfil": "pessoa_fisica", "tipo_relato": "pagamento",
 "relato": "...", "respostas": {"pagamento_feito": "sim", "meio_pagamento": "pix"},
 "nao_pode_aparecer": ["..."],
 "esperado": {"estado": ["classificado"], "familias": ["F7"], "estagios": ["E4"], "primeiras_acoes": ["PIX-C02"]}}
```

O prefixo do `id` agrupa o resumo (F0 a F8, INC para relatos vagos, ROB para robustez). Só dados fictícios.

`"lote": 2` marca os 16 fluxos escritos em 08/12 **antes** da mudança de regras daquele dia (vocabulário por oração e
estágio pelo que o relato afirma), para medir a mudança fora dos fluxos que a motivaram. Depois de medidos, passam a ser
conjunto de ajuste como os demais.

## Cuidados

- **Não ajuste o `esperado` para bater com a saída.** Se a expectativa estava errada pela taxonomia, corrija e registre o
  motivo no commit; se a saída está errada, o fluxo continua "difere" até a regra ou o conteúdo mudar.
- **Estes fluxos não são o conjunto de teste.** Mudanças nas regras olhando para eles os tornam conjunto de ajuste. Para
  medir de forma independente, use `pipeline/avaliar.py --medir-teste` (só totais) ou escreva fluxos novos antes de mudar
  a regra.
- Sem `--motor`, o teste usa o motor por regras, o mesmo da produção hoje: não chama o modelo nem precisa da VPN.
