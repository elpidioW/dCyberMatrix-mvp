# Guia de design (v1)

Identidade visual do dCyberMatrix e regras para o front implementar as telas sem reinventar nada. Situação: **proposta** (25/11/2026; referência de layout atualizada em 01/12/2026).

> **Referência de layout:** `design/prototipo/prototipo-v1.html`. O dCyberMatrix é um produto só: Chat, Assess e Guide ficam na mesma barra lateral, com a área de trabalho ao lado. As telas e a navegação do front seguem esse protótipo. As antigas telas de referência de página única (`design/telas/`) foram para `design/_revisar/telas-referencia/` e não devem ser usadas como modelo de tela.

 Diagnóstico do protótipo em `docs/diagnostico-visual.md`; decisões e dúvidas em `docs/progresso-design.md`.

## 1. Princípios

Quem chega aqui acabou de cair num golpe ou de ver um ataque. A interface tem de passar calma, seriedade e clareza, como um serviço público, não como um produto à venda.

1. **Documento, não painel.** Alinhamento à esquerda, réguas finas, títulos com serifa, tabelas densas. Nada de grade de cartões iguais, hero centralizado ou barra lateral cheia de itens.
2. **Primeiro o que fazer, depois o porquê.** No cartão do incidente, "Faça agora" e o score vêm juntos no topo; a justificativa vem logo abaixo; o resto do plano vem organizado por prazo.
3. **O score é um dado.** Número grande e tabular, faixa com rótulo, régua 0–100 com as faixas na proporção real e a tabela dos cinco fatores com nível, peso e pontos. O usuário consegue refazer a conta.
4. **Prazo é elemento de primeira classe.** "30 min", "24 h", "72 h" e "30–90 dias" aparecem grandes, em números tabulares, com a data e a hora-limite abaixo. Na página do incidente, os prazos formam a coluna que organiza todas as ações.
5. **Severidade nunca só por cor.** Cada faixa tem cor, rótulo escrito e forma (selo com 4 segmentos que acendem 1, 2, 3 ou 4). A ordem se lê em escala de cinza.
6. **Uma cor de ação.** O azul-ardósia é só para botão, link, foco e seleção. Ele não aparece na escala de risco, e a escala de risco não aparece em botão.
7. **Honestidade de conteúdo.** Norma marcada `verificar: true` aparece como "A conferir na norma", nunca como "Aplica-se". Os limites da ferramenta ficam visíveis no chat e no cartão. Nenhum texto promete devolver o dinheiro.

## 2. Identidade

| Elemento | Escolha | Por quê |
|---|---|---|
| Neutros | Quentes, tom de papel (`#f6f4ef`) e tinta (`#1c1a16`); no escuro, `#141311` e `#ece8e0` | Lembram documento impresso; o cinza azulado frio do protótipo lia como software de monitoramento |
| Acento | Azul-ardósia `#1f4f8a` (claro) / `#93b6e8` (escuro) | Azul é a única família de cor que não disputa com a escala de risco (verde → amarelo → laranja → vermelho); tom fechado, institucional |
| Severidade | Verde-musgo, ocre, laranja-queimado, carmim; neutro para sem ameaça e inconclusivo | Tons fechados (contraste ≥ 5,8:1 sobre o próprio fundo); nenhuma cor saturada de alarme |
| Títulos | Source Serif 4 (Google Fonts, OFL) | Serifa de texto, tom editorial e de documento oficial |
| Texto | Public Sans (Google Fonts, OFL) | Criada para serviços públicos digitais; neutra, legível em tamanho pequeno, com números tabulares |
| Dados e códigos | IBM Plex Mono (Google Fonts, OFL) | Protocolo e ids do catálogo (`PIX-C03`) precisam ser lidos caractere a caractere |
| Raio | 2 px (selos, campos) e 4 px (botões, blocos) | Raio grande em tudo é sinal de template; aqui a forma é quase reta |
| Símbolo | Matriz 3 × 3 com uma célula marcada em azul (`design/marca/simbolo.svg`) | **Provisório.** A logo definitiva é decisão da equipe |

## 3. Como o front consome

Arquivos em `design/`:

| Arquivo | O que é |
|---|---|
| `tokens.css` | Todas as variáveis: cores (com `light-dark()`), tipografia, espaço, raio, borda, layout. Sem nenhum seletor de componente |
| `componentes.css` | Base mínima + componentes com prefixo `dc-`. Depende de `tokens.css` |
| `tema.js` | Troca de tema (opcional). Prioridade: `?tema=` na URL > escolha salva > sistema |
| `componentes.html` | Catálogo de componentes, com o nome da classe acima de cada exemplo |
| `prototipo/prototipo-v1.html` | Layout, navegação e telas do produto (painel, Chat, Assess, Guide, cartão e acompanhamento) |

**Vite sem framework:**

```js
// front/src/main.ts
import "../../design/tokens.css";
import "../../design/componentes.css";
```

```html
<!-- front/index.html, no <head> -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Public+Sans:wght@400..700&family=Source+Serif+4:opsz,wght@8..60,400..700&display=swap">
```

Sem a conexão com o Google Fonts, as pilhas caem para Georgia, Segoe UI e Consolas e o layout continua funcionando.

**Tema:** por padrão segue o sistema. Para forçar, `document.documentElement.dataset.tema = "escuro"` (ou `"claro"`). Nunca reescreva cores por tema no CSS do front: use as variáveis, que já trazem os dois valores.

**Regras de uso:**
- Use as variáveis (`var(--cor-texto)`, `var(--e-4)`), nunca valores soltos. Se faltar um token, acrescente em `tokens.css` e rode o contraste.
- Faixa do score → classe: `0–29 dc-selo--baixo`, `30–54 --moderado`, `55–79 --alto`, `80–100 --critico` (limites de `conteudo/score/regra-score.json`). F0 e inconclusivo: `dc-selo` sem modificador e `dc-selo--inconclusivo`.
- Régua do score: `style="--valor: 70"` no `.dc-escala`; o marcador se posiciona sozinho.
- Prazo: o horizonte vem de `catalogo.json` (`horizontes`); a hora-limite é a abertura do caso + `minutos`.
- Tabela que precisa caber no celular: `dc-tabela--empilha` e `data-rotulo` em cada `<td>`; o conteúdo da célula fica dentro de um único elemento.
- Caixa de seleção: sempre dentro de `label.dc-marcar` (o rótulo dá o alvo de 44 px).
- Ícone decorativo: `aria-hidden="true"`. Ícone que informa: `role="img"` + `<title>`.

**Verificar depois de mudar qualquer coisa em `design/`:**

```bash
cd design/_ferramentas
npm ci
npm run verificar   # contraste dos tokens + autoteste + validação do catálogo (4 combinações)
```

`contraste.mjs` falha abaixo de 4,5:1 (texto) e 3:1 (texto grande, bordas de controle, foco e marcas). `validar.mjs` falha com rolagem horizontal, conteúdo cortado, alvo menor que 44 px, foco invisível, ícone sem `aria-hidden` ou nome, botão sem nome, mais de um `h1` ou erro de JavaScript, e regrava as capturas do catálogo em `design/capturas/depois/`.

## 4. O que evitar

São os sinais de "cara de template" e os erros encontrados no protótipo:

- Gradiente roxo/azul, glassmorphism, brilho, sombra grande e difusa.
- Emoji como ícone; ícone decorativo em todo título.
- Grade de cartões iguais com ícone + título + frase; seção "como funciona" em três colunas; hero centralizado com título gigante e dois botões.
- Velocímetro ou anel para o score.
- Inter ou Poppins por padrão; raio grande em tudo.
- Texto de marketing ("revolucione", "potencialize", "seamless") e números de vaidade ("+47.000 análises").
- Severidade só por cor; a mesma cor para "risco baixo" e "concluído"; a cor de risco em contador de notificação.
- Borda de campo abaixo de 3:1; alvo de toque abaixo de 44 px.
- Pessoa, empresa, banco ou telefone com cara de real nos exemplos: use dados claramente fictícios e marque a tela como exemplo.
- Prometer resultado ("você vai recuperar o dinheiro") ou apresentar norma a conferir como certa.

## 5. Pendências

- Textos definitivos de consentimento e de limites (`conteudo/chatbot/`, demanda de 01–03/12).
- Formato do protocolo e gravação das ações marcadas (API do Kezer, `docs/api.md`).
- Decisões da equipe listadas em `docs/progresso-design.md` (símbolo, tipografia, F0 com ou sem número, protocolo sem login, público PME).
