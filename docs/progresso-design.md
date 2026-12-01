# Progresso do design v1

Branch `feat/design-v1`. Responsável: Brunno. Entrega em `design/`; nada em `front/`, `back/`, `pipeline/`, `conteudo/` nem no protótipo da raiz.

## Épicos

| Épico | Status | Commits | Como verificar | Pendências |
|---|---|---|---|---|
| E0 — Diagnóstico | ☑ | `docs: diagnóstico visual` | Ler `docs/diagnostico-visual.md`; abrir `design/capturas/antes/` | — |
| E1 — Tokens | ☑ | `feat(design): tokens e verificação de contraste` | Verificação de contraste local, fora do repositório (D27): 86 pares | — |
| E2 — Componentes | ☑ | `feat(design): componentes` | Abrir `design/componentes.html` no navegador; botão "Tema escuro" no topo | — |
| E3 — Telas | ☑ (substituído pelo protótipo, D26) | `feat(design): telas de referência` | Telas antigas fora do repositório (D26, D27); a referência atual é `design/prototipo/prototipo-v1.html` | Textos de consentimento e de limites definitivos (`conteudo/chatbot/`, demanda de 01–03/12) |
| E4 — Validação | ☑ | `test(design): validação` | Verificação local, fora do repositório (D27): contraste + autoteste com defeitos injetados + catálogo em 2 temas × 2 larguras); capturas em `design/capturas/depois/` | — |
| E5 — Fechamento | ☑ | `docs: guia de design` | Ler `docs/design.md` e `design/README.md` | Decisões da equipe (seção "Dúvidas para o Brunno") |
| E6 — Protótipo repaginado e imagens de apresentação | ☑ | `feat(design): protótipo com a identidade v1 e imagens de apresentação` | Abrir `design/prototipo/prototipo-v1.html`; ver `design/apresentacao/imagens/` (17 PNG 1920×1080, todas do protótipo); regerar com `npm run apresentacao` | — |

## Decisões

| # | Decisão | Por quê |
|---|---|---|
| D1 | A branch `feat/design-v1` foi avançada por fast-forward até `origin/main` antes do E0 | Ela não tinha commits próprios e estava antes do merge do conteúdo; sem isso, `conteudo/` e `PROGRESSO.md` não existiam na branch |
| D2 | Capturas das referências não entram no repositório | São imagens de sites de terceiros; a análise em texto basta e evita redistribuir marca alheia |
| D3 | Ferramentas em Node com Playwright 1.65.1 fixado (package.json + lock; locais desde D27) | É a versão cujo Chromium (rev. 1255) já está instalado na máquina; sem download extra |
| D4 | Cores declaradas uma vez com `light-dark(claro, escuro)` | O protótipo repete o bloco escuro duas vezes; com uma declaração por token não há como os temas divergirem. Suporte: Chrome/Edge 123+, Firefox 120+, Safari 17.5+ |
| D5 | Régua decorativa (`--cor-regua`) separada da borda de controle (`--cor-borda-controle`) | WCAG 1.4.11 exige 3:1 só para o limite de controles; réguas de tabela a 3:1 ficariam pesadas. O script confere só a borda de controle |
| D6 | Classes com prefixo `dc-` e nomes em português | O front importa `componentes.css` como está; o prefixo evita colisão com o CSS da equipe |
| D7 | Selo de faixa com 4 segmentos crescentes (1 aceso = baixo … 4 = crítico); inconclusivo com segmentos tracejados | Forma ordinal: a ordem se lê sem cor, em escala de cinza e por quem tem daltonismo |
| D8 | "Feito" é risco + cor secundária, nunca verde | No protótipo o verde era ao mesmo tempo "risco baixo" e "concluído" |
| D9 | Score como número + régua linear 0–100 com as faixas na proporção real (30/25/25/21) + tabela de fatores | Substitui o velocímetro: mostra onde o valor cai entre os limites e por quê, sem decoração |
| D10 | Caso de exemplo = relato R03 (conjunto `dev`) + caso de teste S-ROADMAP-03: F1, E4, I3 E4 D1 A2 U4, M 1,00, score 70 | Números e ações saem de `conteudo/`, nada inventado; R03 é do conjunto de ajuste, não do de teste |
| D11 | Prazos contados a partir da abertura do caso | Regra mais simples e verificável pelo back; contar do momento do golpe exige um dado que o usuário nem sempre sabe |
| D12 | Norma com `verificar: true` aparece como "A conferir na norma" (etiqueta tracejada), nunca "Aplica-se" | Regra de `docs/conteudo.md`, seção 4 |
| D13 | Resultado do Assess calculado com `conteudo/_ferramentas/referencia_score.py` a partir de 25 respostas fictícias (m = 0,42, M = 1,05) | O exemplo obedece à regra do M; o front pode conferir os mesmos números |
| D14 | Radial com anéis tracejados em 40% e 70% | São os limites Inicial/Básico/Gerenciado de `questionario.json`; a tabela ao lado repete os valores (gráfico nunca é a única fonte) |
| D15 | Os dois estados do Assess (pergunta e resultado) ficam na mesma página, separados por um divisor | Referência estática: o front vê os dois estados sem precisar de JS |
| D16 | Capturas "depois" em JPEG q85 | Em PNG somavam 7,4 MB; o JPEG mantém o texto legível para comparação |
| D17 | Validação com autoteste (`--injetar-defeitos`) | Um verificador que nunca reprova não prova nada; o autoteste injeta 6 tipos de defeito e exige que todos sejam detectados, como o `validar.py --inject-defects` do conteúdo |
| D18 | Na tabela empilhada (celular), rótulo em coluna fixa de 6,5 rem e valor à esquerda | Com rótulo e valor em extremos opostos, textos longos espremiam o rótulo e quebravam códigos como `PV-10` |
| D19 | O protótipo repaginado é uma cópia em `design/prototipo/prototipo-v1.html`; o `.html` da raiz fica intacto | O original é da equipe e serve de "antes"; a cópia mantém o JS e o layout e troca só o bloco de estilo, o símbolo e os ícones |
| D20 | No protótipo, o velocímetro virou número + régua 0–100, o selo de risco ganhou os 4 segmentos (desenhados só em CSS) e o CP art. 171 passou de "Aplica-se" para "A conferir na norma" | Mesmas regras de D7, D9 e D12; as duas primeiras são troca de componente dentro do mesmo cartão, sem mudar a disposição da página |
| D21 | No protótipo, `grid-template-columns: 236px minmax(0,1fr)` | O original já passava da largura em 390 px nas telas com tabela (plano, incidentes, normas, organização): a coluna `1fr` não encolhia abaixo da tabela |
| D22 | Dois casos extras no protótipo (`CASOS` no JS), como incidentes do histórico da mesma empresa: ransomware INC-2026-0018 (R06 + S-ROADMAP-04, 96, crítico, playbook PB-RAN) e phishing INC-2026-0035 (R01 + S-ROADMAP-01, 28, baixo) | Mostram a escala inteira com números e ações de `conteudo/`; ficam como resolvidos para o painel continuar com um único caso em andamento (o boleto, 70) |
| D23 | Imagens de apresentação geradas por script (`gerar-apresentacao.mjs`) a partir do protótipo, em PNG 1920×1080 com legenda | Regeráveis depois de qualquer mudança; captura em densidade 2× para o texto ficar nítido no projetor; 4,7 MB no total |
| D25 | Produto único: Assess, Guide e Chat são módulos da mesma ferramenta, e o layout de referência para apresentar é o do protótipo | Definição da equipe desde o início. A primeira versão das imagens (layout das telas de referência) saiu de uso |
| D27 | `design/_revisar/` (material fora de uso) e `design/_ferramentas/` (scripts de verificação e de captura) saem do repositório e entram no `.gitignore`; ficam só na máquina de quem mantém o design | São material de trabalho de uma pessoa, sem uso para o resto da equipe; o que o front consome (`tokens.css`, `componentes.css`, `tema.js`, protótipo e imagens) continua versionado |
| D24 | O marcador da régua do score termina logo abaixo da faixa | Em 96 a linha cortava o número "100" da régua |
| D26 | As telas de referência (`design/telas/`) e as capturas delas saíram de uso; o layout de referência do front passa a ser só `design/prototipo/prototipo-v1.html`, e `validar.mjs` valida só o catálogo | Consequência de D25: as telas de página única eram um segundo layout e estavam sendo usadas como modelo do front (PR #7). `tokens.css`, `componentes.css` e `tema.js` continuam valendo |

## Dúvidas para o Brunno

Sigo com a opção marcada em cada uma; onde ela aparece no código há um `TODO(brunno)`.

1. **Símbolo e nome visual.** Proponho um símbolo SVG simples de placeholder (matriz 3 × 3 com uma célula marcada). A logo definitiva é decisão da equipe. *Sigo com o placeholder.*
2. **Família tipográfica.** Identidade própria (Public Sans no texto, Source Serif 4 nos títulos) ou alinhar à família dEnodare (Lato)? *Sigo com a própria; a troca é uma linha em `tokens.css`.*
3. **F0 na página do incidente** (dúvida 3 de `docs/progresso-conteudo.md`): mostrar o número (teto 15) ou só "sem ameaça identificada"? *Sigo mostrando só o rótulo, com o número em texto secundário.*
4. **Identificação do usuário.** O acompanhamento é desenhado por número de protocolo, sem login (pendência da equipe em `PROGRESSO.md`). *Sigo com protocolo.*
5. **Público.** Os textos de exemplo falam com uma pequena empresa ("sua empresa"); se o MVP for para pessoa física, muda o tom e some o fator M. *Sigo com PME.*
6. **Capturas versionadas.** As capturas "antes" e "depois" somam alguns MB no repositório. *Sigo versionando; dá para mover para fora depois do Demoday.*

## Antes × depois

Capturas em `design/capturas/antes/` (protótipo, PNG), `design/capturas/depois/` (catálogo, JPEG), nomes `<tela>_<tema>_<largura>`. O antes × depois do protótipo inteiro é a imagem `design/apresentacao/imagens/17_antes-depois.png`. A tabela abaixo é histórica (telas de referência, D26).

| Antes (protótipo) | Depois (design v1) | O que mudou |
|---|---|---|
| `relatar_*` | `chat_*` | Formulário com texto livre + chips vira chat guiado: uma pergunta por vez, opções numeradas de 44 px, aviso de limites e consentimento no início, resumo curto + protocolo no fim |
| `cartao_*` | `incidente_*` | Velocímetro vira número + régua linear com as faixas na proporção real + tabela "Por que 70" com os cinco fatores; prazos (30 min, 24 h, 72 h, 30–90 dias) viram a coluna que organiza o plano; norma a conferir nunca aparece como "Aplica-se" |
| `painel_*` | `acompanhamento_*` | Painel SaaS com quatro cartões iguais e barra lateral de 12 itens vira página de um caso por protocolo: próximo prazo em destaque, linha do tempo e lista marcável por prazo |
| (Diagnóstico, Maturidade) | `assess_*` | Escala 0–4 com rótulos por extenso, progresso por camada, radial NIST CSF com anéis nos limites de nível e tabela equivalente, lacunas críticas primeiro |
| tokens soltos | `componentes_*` | 21 tokens + valores soltos viram um conjunto fechado (`tokens.css`) com contraste verificado; pílula "Alto" sobe de 4,41:1 para 5,86:1 e a borda de campo de 1,39:1 para 3,88:1 |
