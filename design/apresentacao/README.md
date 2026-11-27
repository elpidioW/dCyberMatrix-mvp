# Apresentação: uso fictício da ferramenta

Imagens estáticas do protótipo web (`design/prototipo/prototipo-v1.html`) para mostrar o produto antes de o back e os classificadores estarem prontos. Assess, Guide e Chat são módulos da mesma ferramenta. Todos os dados são fictícios; scores, ações e normas dos casos vêm de `conteudo/`.

| Imagem | O que mostra |
|---|---|
| `01` a `08` | Caso 1, boleto adulterado (INC-2026-0042, score 70, alto): painel, relato, perguntas, análise, Cartão do Incidente, "por que 70", acompanhamento, documentos |
| `09` | Caso 1 no celular (390 px) |
| `10` | Histórico de incidentes com os três casos |
| `11` | Caso 2, arquivos cifrados com pedido de resgate (INC-2026-0018, score 96, crítico; relato R06, playbook PB-RAN) |
| `12` | Caso 3, e-mail falso que ninguém clicou (INC-2026-0035, score 28, baixo; relato R01) |
| `13` | Os três scores lado a lado |
| `14`, `15` | Assess: diagnóstico e resultado |
| `16` | Guide: plano de ação |
| `17` | Antes × depois do Cartão do Incidente (protótipo original × identidade v1) |

No protótipo, os três casos abrem pelo histórico (Chat › Incidentes) ou direto pelo endereço: `#cartao/INC-2026-0018`, `#cartao/INC-2026-0035`, `#acompanhamento/INC-2026-0018`.

Regerar depois de mudar o protótipo ou o design:

```bash
cd design/_ferramentas
npm ci
npm run apresentacao             # todas
node gerar-apresentacao.mjs caso2  # só as que contêm "caso2" no nome
```
