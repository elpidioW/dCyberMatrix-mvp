# Apresentação: uso fictício da ferramenta

Imagens estáticas para mostrar o fluxo antes de o back e os classificadores estarem prontos. Todos os dados são fictícios; números, ações e normas vêm de `conteudo/`.

| Imagem | O que mostra |
|---|---|
| `01` a `06` | Caso 1, boleto adulterado (R03, score 70, alto): chat guiado, resumo e protocolo, cartão do incidente, "por que 70", ações por prazo, acompanhamento |
| `07` | Caso 1 no celular (390 px) |
| `08`, `09` | Caso 2, ransomware em escritório de contabilidade (R06, score 96, crítico, playbook PB-RAN) |
| `10` | Caso 3, e-mail falso que ninguém clicou (R01, score 28, baixo) |
| `11` | Os três scores lado a lado |
| `12`, `13` | Assess: pergunta e resultado (maturidade 42%, M = 1,05) |
| `14`, `15` | Protótipo web com a identidade v1 e antes × depois do cartão |

`casos/` tem as páginas dos casos 2 e 3, no mesmo formato de `telas/incidente.html`.

Regerar depois de mudar o design:

```bash
cd design/_ferramentas
npm ci
npm run apresentacao          # todas
node gerar-apresentacao.mjs 08  # só as que contêm "08" no nome
```
