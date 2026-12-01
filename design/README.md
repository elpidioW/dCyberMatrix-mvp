# design/

Identidade visual v1 do dCyberMatrix: tokens, componentes e o protótipo web repaginado. **O layout do produto é o de `prototipo/prototipo-v1.html`** (um produto só, com Chat, Assess e Guide na mesma barra lateral). Responsável: Brunno — ver `PROGRESSO.md`.

- Guia: `docs/design.md` (princípios, como o front consome, o que evitar).
- Diagnóstico do protótipo: `docs/diagnostico-visual.md`.
- Decisões, dúvidas e antes × depois: `docs/progresso-design.md`.

| Caminho | Conteúdo |
|---|---|
| `tokens.css` | Variáveis (cores claro/escuro com `light-dark()`, tipografia, espaço, raio, borda) |
| `componentes.css` | Componentes `dc-*`; importar depois de `tokens.css` |
| `tema.js` | Troca de tema e estados de exemplo |
| `componentes.html` | Catálogo de componentes |
| `marca/simbolo.svg` | Símbolo provisório |
| `prototipo/prototipo-v1.html` | **Referência de layout e de telas do produto**: o protótipo web da equipe com a identidade v1 |
| `apresentacao/` | Imagens de uso fictício do protótipo para reunião (`imagens/`, três casos) |
| `_revisar/` | Material fora de uso, guardado em vez de apagado: telas de referência antigas e a primeira versão das imagens (ver o README da pasta) |
| `capturas/` | `antes/` (protótipo original) e `depois/` (catálogo de componentes), 390 e 1440 px, claro e escuro |
| `_ferramentas/` | `contraste.mjs`, `validar.mjs`, `capturar-antes.mjs`, `gerar-apresentacao.mjs` (Node + Playwright 1.65.1) |

Abrir: dê dois cliques em `prototipo/prototipo-v1.html` ou em `componentes.html` (funciona direto do disco, sem servidor).

Verificar:

```bash
cd design/_ferramentas
npm ci
npm run verificar
```
