# design/

Identidade visual v1 do dCyberMatrix: tokens, componentes e telas de referência (chat guiado, cartão do incidente, acompanhamento e Assess). Responsável: Brunno — ver `PROGRESSO.md`.

- Guia: `docs/design.md` (princípios, como o front consome, o que evitar).
- Diagnóstico do protótipo: `docs/diagnostico-visual.md`.
- Decisões, dúvidas e antes × depois: `docs/progresso-design.md`.

| Caminho | Conteúdo |
|---|---|
| `tokens.css` | Variáveis (cores claro/escuro com `light-dark()`, tipografia, espaço, raio, borda) |
| `componentes.css` | Componentes `dc-*`; importar depois de `tokens.css` |
| `tema.js` | Troca de tema e estados de exemplo |
| `componentes.html` | Catálogo de componentes |
| `telas/` | `chat.html`, `incidente.html`, `acompanhamento.html`, `assess.html` |
| `marca/simbolo.svg` | Símbolo provisório |
| `prototipo/prototipo-v1.html` | O protótipo web da equipe com a identidade v1 (mesmo layout e mesmas telas) |
| `apresentacao/` | Imagens de uso fictício do protótipo para reunião (`imagens/`, três casos) |
| `_revisar/` | Material fora de uso, guardado em vez de apagado (ver o README da pasta) |
| `capturas/` | `antes/` (protótipo) e `depois/` (design v1), 390 e 1440 px, claro e escuro |
| `_ferramentas/` | `contraste.mjs`, `validar.mjs`, `capturar-antes.mjs`, `gerar-apresentacao.mjs` (Node + Playwright 1.65.1) |

Abrir: dê dois cliques em `componentes.html` ou em qualquer arquivo de `telas/` (funciona direto do disco, sem servidor).

Verificar:

```bash
cd design/_ferramentas
npm ci
npm run verificar
```
