# Progresso do design v1

Branch `feat/design-v1`. Responsável: Brunno. Entrega em `design/`; nada em `front/`, `back/`, `pipeline/`, `conteudo/` nem no protótipo da raiz.

## Épicos

| Épico | Status | Commits | Como verificar | Pendências |
|---|---|---|---|---|
| E0 — Diagnóstico | ☑ | `docs: diagnóstico visual` | Ler `docs/diagnostico-visual.md`; abrir `design/capturas/antes/` | — |
| E1 — Tokens | ☑ | `feat(design): tokens e verificação de contraste` | `cd design/_ferramentas && npm ci && npm run contraste` (86 pares, sai com 1 se algum falhar) | — |
| E2 — Componentes | ☐ | — | — | — |
| E3 — Telas | ☐ | — | — | — |
| E4 — Validação | ☐ | — | — | — |
| E5 — Fechamento | ☐ | — | — | — |

## Decisões

| # | Decisão | Por quê |
|---|---|---|
| D1 | A branch `feat/design-v1` foi avançada por fast-forward até `origin/main` antes do E0 | Ela não tinha commits próprios e estava antes do merge do conteúdo; sem isso, `conteudo/` e `PROGRESSO.md` não existiam na branch |
| D2 | Capturas das referências não entram no repositório | São imagens de sites de terceiros; a análise em texto basta e evita redistribuir marca alheia |
| D4 | Cores declaradas uma vez com `light-dark(claro, escuro)` | O protótipo repete o bloco escuro duas vezes; com uma declaração por token não há como os temas divergirem. Suporte: Chrome/Edge 123+, Firefox 120+, Safari 17.5+ |
| D5 | Régua decorativa (`--cor-regua`) separada da borda de controle (`--cor-borda-controle`) | WCAG 1.4.11 exige 3:1 só para o limite de controles; réguas de tabela a 3:1 ficariam pesadas. O script confere só a borda de controle |
| D3 | Ferramentas em Node com Playwright 1.65.1 fixado (`design/_ferramentas/package.json` + lock) | É a versão cujo Chromium (rev. 1255) já está instalado na máquina; sem download extra |

## Dúvidas para o Brunno

Sigo com a opção marcada em cada uma; onde ela aparece no código há um `TODO(brunno)`.

1. **Símbolo e nome visual.** Proponho um símbolo SVG simples de placeholder (matriz 3 × 3 com uma célula marcada). A logo definitiva é decisão da equipe. *Sigo com o placeholder.*
2. **Família tipográfica.** Identidade própria (Public Sans no texto, Source Serif 4 nos títulos) ou alinhar à família dEnodare (Lato)? *Sigo com a própria; a troca é uma linha em `tokens.css`.*
3. **F0 na página do incidente** (dúvida 3 de `docs/progresso-conteudo.md`): mostrar o número (teto 15) ou só "sem ameaça identificada"? *Sigo mostrando só o rótulo, com o número em texto secundário.*
4. **Identificação do usuário.** O acompanhamento é desenhado por número de protocolo, sem login (pendência da equipe em `PROGRESSO.md`). *Sigo com protocolo.*
5. **Público.** Os textos de exemplo falam com uma pequena empresa ("sua empresa"); se o MVP for para pessoa física, muda o tom e some o fator M. *Sigo com PME.*
6. **Capturas versionadas.** As capturas "antes" e "depois" somam alguns MB no repositório. *Sigo versionando; dá para mover para fora depois do Demoday.*

## Antes × depois

(preenchido no E4)
