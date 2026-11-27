# Diagnóstico visual (E0)

Ponto de partida do design v1: o que o protótipo web da raiz (`dCyberMatrix Protótipo Web.html`, do Wallace) já define, o que funciona, o que falha e o que levar de cada site de referência. O protótipo não foi alterado.

Capturas "antes" em `design/capturas/antes/` (painel, relatar e cartão; claro e escuro; 390 e 1440 px), geradas por `design/_ferramentas/capturar-antes.mjs`. Nas capturas, a rolagem interna de `<main>` foi solta só no navegador da captura para caber a página inteira; o arquivo do protótipo continua igual.

## 1. Inventário de tokens do protótipo

Tokens declarados em `:root` (claro) e repetidos duas vezes para o escuro (`@media (prefers-color-scheme: dark)` e `:root[data-theme="dark"]`).

| Token | Claro | Escuro | Onde é usado (seletores) |
|---|---|---|---|
| `--bg` | `#f3f5f6` | `#0e171b` | body, .steps a.on |
| `--surface` | `#ffffff` | `#16232a` | .side, .card, .btn, campos de formulário, .steps a (+3) |
| `--surface-2` | `#e9edef` | `#1e2f37` | .orgchip, .nav:hover, .pill, .bar, .doc (+2) |
| `--line` | `#d5dcdf` | `#2c414a` | .side, .card, .btn, th, td (+8) |
| `--ink` | `#14242b` | `#e6eef0` | body, .nav, .btn, .steps a.on, .pipe div.ok (+1) |
| `--muted` | `#566a72` | `#96aab1` | .muted, .navgroup>span, .head p, .tile span, .pill (+6) |
| `--accent` | `#0b6e75` | `#4fc1c4` | a, :focus-visible, .nav.on, .eyebrow, .btn:hover (+9) |
| `--accent-ink` | `#ffffff` | `#06272a` | .btn.pri, .check, .msg.me, .auth .pitch |
| `--accent-soft` | `#dcefef` | `#173b40` | .nav.on, .btn.on, .pill.acc, .note, .pipe div.now (+1) |
| `--ok` | `#1f7a4d` | `#6ccf9a` | .pill.ok, .bar.ok>div, .check.done, .pipe .ok span |
| `--ok-soft` | `#dff1e6` | `#16382a` | .pill.ok |
| `--warn` | `#946200` | `#e6b84d` | .demo, .pill.warn, .bar.warn>div, .stars button.on |
| `--warn-soft` | `#fbeecb` | `#3c3013` | .demo, .pill.warn |
| `--high` | `#b4480f` | `#f0935c` | .nav i, .pill.high, .bar.high>div, .alert, .alert b |
| `--high-soft` | `#fde3d3` | `#42261a` | .nav i, .pill.high, .alert |
| `--crit` | `#b3202c` | `#f07c85` | .pill.crit |
| `--crit-soft` | `#fadadd` | `#451d22` | .pill.crit |
| `--display` | `"Bricolage Grotesque", "Trebuchet MS", sans-serif` | — | h1, h2, h3, .brand, .tile b |
| `--body` | `"IBM Plex Sans", "Segoe UI", system-ui, sans-serif` | — | body |
| `--mono` | `"IBM Plex Mono", ui-monospace, Menlo, monospace` | — | .mono, .doc |
| `--r` | `10px` | — | .orgchip, .card, .alert, .cite |

Valores soltos, fora de token: raios `8px`, `6px`, `12px`, `99px` e `50%`; tamanhos de fonte `34`, `30`, `26`, `18`, `15`, `14`, `13`, `12` e `11px`; cerca de 20 espaçamentos diferentes (`7px 10px`, `9px 11px`, `11px 14px`…); vários `style=""` inline no JS.

## 2. Inventário de componentes

| Componente | Classe | Observação |
|---|---|---|
| Barra lateral com grupos | `.side`, `.navgroup`, `.nav` | 12 itens em 5 grupos; em 390 px vira uma faixa com rolagem horizontal |
| Cartão | `.card` | Contêiner de quase tudo; borda + raio 10 px |
| Grades | `.g2`, `.g3`, `.g4`, `.split` | `auto-fit` com mínimo fixo |
| Botão | `.btn`, `.btn.pri`, `.btn.sm`, `.btn.on` | Altura ~38 px (`.sm` ~30 px) |
| Pílula de severidade | `.pill.ok/.warn/.high/.crit` | Cor + rótulo ("70 · Alto") |
| Barra de progresso | `.bar` | Também usada como gráfico dos fatores e da maturidade |
| Tabela | `table`, `th`, `td`, `.tw` | Cabeçalho em caixa alta, réguas de 1 px |
| Campos | `input`, `select`, `textarea`, `label` | Borda `--line` |
| Lista com checagem | `.list`, `.item`, `.check` | Checkbox desenhado à mão (botão de 22 px) |
| Alerta "Faça agora" | `.alert` | Faixa lateral de 4 px + fundo `--high-soft` |
| Nota, citação, documento | `.note`, `.cite`, `.cite.maybe`, `.doc` | `.maybe` (tracejado) = "pode se aplicar" |
| Etapas do fluxo | `.steps` | Pílulas 1 a 5 (Relatar → Acompanhamento) |
| Chat | `.chat`, `.msg`, `.msg.me` | Balões; texto livre |
| Opções de resposta | `.opts`, `.opt` | Botões empilhados |
| Velocímetro | `.gauge` (SVG) | Arco 0–100 com o score no centro |
| Etapas da análise | `.pipe` | 10 etapas com estado concluída / agora |
| Avaliação | `.stars` | Cinco estrelas |

## 3. O que funciona e o que falha

**Funciona (levar adiante):**
- Severidade já é cor + rótulo, e as quatro faixas batem com `conteudo/score/regra-score.json` (0–29, 30–54, 55–79, 80–100).
- Números tabulares (`.num`) e protocolo em monoespaçada.
- Tema claro e escuro com `color-scheme`, `prefers-color-scheme` e troca manual.
- Ações com "por quê", responsável, prazo e como verificar: estrutura certa, igual à do catálogo de ações.
- "Não faça" junto do "Faça agora".
- Norma com dúvida desenhada de outro jeito (`.cite.maybe`, tracejado).

**Falha (corrigir no design v1):**
1. **Contraste.** Pílula "Alto" (`--high` sobre `--high-soft`) dá **4,41:1**, abaixo de 4,5:1 para texto de 12 px. Borda dos campos (`--line` sobre `--surface`) dá **1,39:1** no claro e **1,50:1** no escuro, abaixo de 3:1 exigido para limites de controle (WCAG 1.4.11).
2. **Score como velocímetro.** O arco ocupa a área nobre e diz menos que uma linha de texto; o "por quê" fica num cartão separado, longe do número.
3. **Prazos sem peso visual.** "Até 19/11", "Agora", "30 dias" aparecem como pílulas pequenas no fim da linha ou como sobretítulo de cartão; o horizonte não organiza a página.
4. **Cara de painel SaaS.** Barra lateral com 12 itens, grade de quatro cartões iguais (número grande + barra + link), cartões em tudo, raio 10 px em tudo. Lê como produto de assinatura, não como serviço de atendimento a quem acabou de cair num golpe.
5. **Uma cor para duas funções.** O laranja de `--high` é ao mesmo tempo severidade e contador de notificação (`.nav i`); o verde `--ok` é "baixo risco" e também "feito".
6. **Escala de severidade só por matiz.** Verde → amarelo → laranja → vermelho; em escala de cinza ou para daltonismo vermelho-verde, "Baixo" e "Alto" ficam parecidos. Falta uma forma.
7. **Alvos de toque.** `.btn.sm` (~30 px), `.check` (22 px) e as pílulas de etapa ficam abaixo de 44 px.
8. **Chat de texto livre** com sugestões; a orientação de 24/11 pede chat **guiado e determinístico**.
9. **Dados de exemplo com nomes que parecem reais** (lojas, banco, pessoas). Para o repositório tratado como público, o design v1 usa nomes claramente fictícios e marcados como exemplo.
10. **Tokens duplicados** para o escuro (dois blocos iguais), fáceis de divergir.

## 4. Referências

Capturadas com Playwright em 25/11/2026 (1440 e 390 px). As imagens não foram versionadas: são de terceiros e servem só de referência de ritmo, tipografia, densidade e hierarquia. Nada de logo, ilustração, texto ou marca foi copiado.

| Site | O que é | O que levar (uma linha) |
|---|---|---|
| piloto.denodare.inf.ufg.br | Tela de entrada da Agência de Elucidação de Fatos e Ilícitos (Lato, neutros cinza, acento teal, raio 4–6 px) | Sobriedade institucional: neutros com pouca saturação, raio pequeno e um único acento de ação. |
| daurora.inf.ufg.br | Página do programa de checadores (Lato 900 nos títulos, texto longo alinhado à esquerda, seções numeradas "01, 02…") | Hierarquia editorial com títulos pesados e curtos, números de etapa como elemento tipográfico e texto corrido à esquerda com largura de leitura. |
| chatbot.denodare.inf.ufg.br (dFrui) | Chat guiado da família dEnodare | O fluxo guiado: abre com aviso de limites e LGPD, oferece só duas opções empilhadas ("novo relato" e "acompanhar relato já enviado") e devolve um protocolo; risco com cor + rótulo ("Risco alto"). |

**Não levar:** ilustrações 3D, gradientes teal → branco, sombras difusas nos cartões, hero centralizado com dois botões, grade "como funciona" em três colunas com ícones, números de marketing ("+47.000", "92%"). São exatamente os sinais de template que o design v1 evita.

**Parentesco com a família dEnodare:** as três referências usam Lato, teal e laranja. O dCyberMatrix faz parte do mesmo projeto maior, mas é outra frente (ataques a empresas, não desinformação). O design v1 mantém a sobriedade e o fluxo guiado, e assume identidade própria em cor e tipografia; se a equipe preferir alinhar à família, a troca fica concentrada em `design/tokens.css` (ver dúvidas em `docs/progresso-design.md`).
