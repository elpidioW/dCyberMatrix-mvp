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
| `capturas/` | `antes/` (protótipo original) e `depois/` (catálogo de componentes), 390 e 1440 px, claro e escuro |

Abrir: dê dois cliques em `prototipo/prototipo-v1.html` ou em `componentes.html` (funciona direto do disco, sem servidor).

As ferramentas de verificação (contraste, validação de layout, capturas e geração das imagens) e o material fora de uso ficam fora do repositório, na máquina de quem mantém o design. Mudou algo em `tokens.css` ou `componentes.css`? Avise o Brunno para rodar a verificação.
