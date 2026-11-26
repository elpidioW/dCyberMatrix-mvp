// Gera as imagens de apresentação (uso fictício da ferramenta) em design/apresentacao/imagens/.
// Cada imagem é um quadro 1920×1080 com legenda (caso, passo, o que mostrar) e a captura da tela.
// As capturas saem das telas de referência e dos casos em design/apresentacao/casos/, com
// densidade 2× para o texto ficar nítido no projetor.
// Uso: node gerar-apresentacao.mjs
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const design = path.resolve(aqui, "..");
const raiz = path.resolve(design, "..");
const saida = path.join(design, "apresentacao", "imagens");
const url = (rel, base = design) => pathToFileURL(path.join(base, rel)).href;

const L = 1920, A = 1080, MARGEM = 80, TOPO = 190, BASE = 56;
const AREA_L = L - 2 * MARGEM, AREA_A = A - TOPO - BASE; // 1760 × 834

const browser = await chromium.launch();

// Captura uma tela: viewport com a proporção da área, rolada até o seletor (ou o topo).
async function captura({ pagina, largura = 1440, altura, rolar, esquema = "light", elemento, prototipo }) {
  altura ??= Math.round(largura * AREA_A / AREA_L);
  const ctx = await browser.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, colorScheme: esquema, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.goto(pagina, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  if (prototipo) {
    // o protótipo rola dentro de <main>; abre a rolagem para o documento
    await p.addStyleTag({ content: "html,body,#root{height:auto!important} .app{height:auto!important;min-height:100vh} main{overflow:visible!important} .auth{min-height:100vh}" });
    await p.waitForTimeout(150);
  }
  let png;
  if (elemento) {
    png = await p.locator(elemento).first().screenshot();
  } else {
    if (rolar) await p.evaluate((sel) => { const el = document.querySelector(sel); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28); }, rolar);
    png = await p.screenshot();
  }
  await ctx.close();
  return `data:image/png;base64,${png.toString("base64")}`;
}

const FONTES = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Public+Sans:wght@400..700&family=Source+Serif+4:opsz,wght@8..60,400..700&display=swap">`;
const tokens = await readFile(path.join(design, "tokens.css"), "utf8");

function quadro({ sobretitulo, titulo, texto, corpo }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${FONTES}<style>${tokens}
  :root{color-scheme:light}
  *{box-sizing:border-box;margin:0}
  body{width:${L}px;height:${A}px;background:var(--cor-papel);color:var(--cor-texto);font-family:var(--fonte-texto);overflow:hidden}
  .topo{position:absolute;left:${MARGEM}px;right:${MARGEM}px;top:44px;height:${TOPO - 64}px;display:flex;justify-content:space-between;gap:48px;border-bottom:2px solid var(--cor-texto)}
  .sobre{font-size:17px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--cor-texto-2)}
  h1{font-family:var(--fonte-titulo);font-weight:600;font-size:40px;line-height:1.15;margin-top:8px}
  .texto{font-size:20px;color:var(--cor-texto-2);margin-top:8px}
  .marca{display:flex;flex-direction:column;align-items:flex-end;gap:10px;flex:none}
  .marca b{font-size:22px;font-weight:650;display:flex;align-items:center;gap:10px}
  .ficticio{font-size:15px;border:1px dashed var(--cor-borda-controle);padding:4px 10px;color:var(--cor-texto-2)}
  .area{position:absolute;left:${MARGEM}px;top:${TOPO}px;width:${AREA_L}px;height:${AREA_A}px;display:flex;gap:32px;justify-content:center;align-items:flex-start}
  .tela{border:1px solid var(--cor-regua);background:var(--cor-superficie);display:block;max-width:100%;max-height:100%}
  .col{display:flex;flex-direction:column;gap:10px;align-items:flex-start;min-width:0}
  .col p{font-size:17px;font-weight:650;color:var(--cor-texto-2)}
  .rodape{position:absolute;left:${MARGEM}px;right:${MARGEM}px;bottom:18px;font-size:14px;color:var(--cor-texto-2);display:flex;justify-content:space-between}
  </style></head><body>
  <div class="topo"><div><p class="sobre">${sobretitulo}</p><h1>${titulo}</h1><p class="texto">${texto}</p></div>
  <div class="marca"><b><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.75" y="1.75" width="6.5" height="6.5"/><rect x="10.75" y="1.75" width="6.5" height="6.5"/><rect x="19.75" y="1.75" width="6.5" height="6.5"/><rect x="1.75" y="10.75" width="6.5" height="6.5"/><rect x="10.75" y="10.75" width="6.5" height="6.5"/><rect x="1.75" y="19.75" width="6.5" height="6.5"/><rect x="10.75" y="19.75" width="6.5" height="6.5"/><rect x="19.75" y="19.75" width="6.5" height="6.5"/></g><rect x="19" y="10" width="8" height="8" fill="#1f4f8a"/></svg>dCyberMatrix</b><span class="ficticio">Uso fictício · dados de exemplo</span></div></div>
  <div class="area">${corpo}</div>
  <div class="rodape"><span>Design v1 (proposta) · telas estáticas, sem back nem classificadores</span><span>Score e ações vêm de conteudo/ (regra do score e catálogo de playbooks)</span></div>
  </body></html>`;
}

const img = (src, estilo = "") => `<img class="tela" src="${src}" style="${estilo}" alt="">`;
const col = (rotulo, src, estilo) => `<div class="col"><p>${rotulo}</p>${img(src, estilo)}</div>`;

const T = (f) => url(`telas/${f}`);
const C = (f) => url(`apresentacao/casos/${f}`);
const P1 = url("prototipo/prototipo-v1.html");
const P0 = url("dCyberMatrix Protótipo Web.html", raiz);
const CASO1 = "Caso 1 · Boleto adulterado pago a falso fornecedor";

// Celular: três telas de 390 px lado a lado
const celular = async (telas) => {
  const imgs = [];
  for (const [rotulo, pagina, rolar] of telas) imgs.push(col(rotulo, await captura({ pagina, largura: 390, altura: 760, rolar }), "height:760px;width:auto"));
  return imgs.join("");
};

const CENAS = [
  { arq: "01_caso1_chat-guiado", sobretitulo: `${CASO1} · 1 de 6`, titulo: "A pessoa conta o que houve e o chat faz perguntas fechadas",
    texto: "Consentimento, categoria e relato livre; depois só perguntas de sim ou não. Nada de conversa aberta com um modelo.",
    corpo: async () => img(await captura({ pagina: T("chat.html") })) },
  { arq: "02_caso1_resumo-e-protocolo", sobretitulo: `${CASO1} · 2 de 6`, titulo: "Em até 2 minutos: risco, a primeira ação e um protocolo",
    texto: "O fim da conversa é curto. O resultado completo fica no cartão do incidente, que se abre pelo protocolo.",
    corpo: async () => img(await captura({ pagina: T("chat.html"), rolar: ".dc-msg--aguarde" })) },
  { arq: "03_caso1_cartao-do-incidente", sobretitulo: `${CASO1} · 3 de 6`, titulo: "O cartão mostra primeiro o que fazer, ao lado do score",
    texto: "\"Faça agora\" com prazo de 30 minutos e hora-limite. O score aparece como número, faixa e régua de 0 a 100, sem velocímetro.",
    corpo: async () => img(await captura({ pagina: T("incidente.html"), largura: 1600, rolar: ".dc-sobretitulo" })) },
  { arq: "04_caso1_por-que-70", sobretitulo: `${CASO1} · 4 de 6`, titulo: "Por que 70: a conta é visível e qualquer um refaz",
    texto: "Cinco fatores de 0 a 4 com pesos fixos: 22,5 + 25 + 5 + 7,5 + 10 = 70. O modelo nunca decide o número.",
    corpo: async () => img(await captura({ pagina: T("incidente.html"), rolar: "#por-que" })) },
  { arq: "05_caso1_acoes-por-prazo", sobretitulo: `${CASO1} · 5 de 6`, titulo: "As ações vêm organizadas por prazo: 30 min, 24 h, 72 h e prevenção",
    texto: "Cada ação diz quem faz, quando está pronta e de qual playbook veio (PIX-C03, PIX-I01…).",
    corpo: async () => img(await captura({ pagina: T("incidente.html"), rolar: "#plano-titulo" })) },
  { arq: "06_caso1_acompanhamento", sobretitulo: `${CASO1} · 6 de 6`, titulo: "Com o protocolo, a pessoa volta e marca o que já fez",
    texto: "Próximo prazo em destaque, linha do tempo e checklist por horizonte. Sem login, só o protocolo.",
    corpo: async () => img(await captura({ pagina: T("acompanhamento.html") })) },
  { arq: "07_caso1_no-celular", sobretitulo: `${CASO1} · no celular`, titulo: "O mesmo fluxo no celular, onde a maioria vai relatar",
    texto: "390 px de largura, alvos de toque de 44 px, nada cortado nem com rolagem lateral (verificado por script).",
    corpo: async () => celular([["Resumo no chat", T("chat.html"), "#resumo-titulo"], ["Cartão do incidente", T("incidente.html")], ["Acompanhamento", T("acompanhamento.html")]]) },
  { arq: "08_caso2_ransomware-critico", sobretitulo: "Caso 2 · Ransomware em escritório de contabilidade", titulo: "Crítico (96): \"Pare e faça isto primeiro\" e apoio especializado",
    texto: "Isolar da rede sem desligar, desconectar o backup, preservar evidências. A faixa crítica oferece o contato com um especialista.",
    corpo: async () => img(await captura({ pagina: C("incidente-ransomware.html"), largura: 1600, rolar: ".dc-sobretitulo" })) },
  { arq: "09_caso2_ransomware-prazos", sobretitulo: "Caso 2 · Ransomware em escritório de contabilidade", titulo: "Prazos legais aparecem com a ressalva de conferir na norma",
    texto: "A comunicação à ANPD entra como ação com prazo, marcada \"a conferir\" até a equipe validar o texto da resolução.",
    corpo: async () => img(await captura({ pagina: C("incidente-ransomware.html"), rolar: ".dc-horizonte:nth-child(2)" })) },
  { arq: "10_caso3_phishing-baixo", sobretitulo: "Caso 3 · E-mail falso, ninguém clicou", titulo: "Baixo (28): é golpe, mas foi barrado a tempo",
    texto: "O tom muda com a faixa: aviso neutro, prazo de um dia e prevenção. \"Baixo\" nunca é apresentado como \"seguro\".",
    corpo: async () => img(await captura({ pagina: C("incidente-phishing.html"), largura: 1600, rolar: ".dc-sobretitulo" })) },
  { arq: "11_tres-casos-tres-faixas", sobretitulo: "Os três casos lado a lado", titulo: "A gravidade se lê pelo número, pelo rótulo e pela forma",
    texto: "O selo acende 1 a 4 segmentos: a ordem continua legível em escala de cinza e para quem não distingue cores.",
    corpo: async () => {
      const casos = [["Caso 3 · Phishing, ninguém clicou", C("incidente-phishing.html")], ["Caso 1 · Boleto adulterado", T("incidente.html")], ["Caso 2 · Ransomware", C("incidente-ransomware.html")]];
      const out = [];
      for (const [r, p] of casos) // largura fixa para os três blocos ficarem iguais
        out.push(col(r, await captura({ pagina: p, largura: 1440, altura: 900, elemento: ".dc-score" }), "width:504px;height:auto;padding:20px 24px;box-sizing:content-box;background:var(--cor-papel)"));
      return out.join("");
    } },
  { arq: "12_assess_pergunta", sobretitulo: "Assess · maturidade da empresa", titulo: "Um questionário curto, com escala de 0 a 4 e a opção \"não sei\"",
    texto: "Cada pergunta diz por que está sendo feita. O resultado ajusta o score dos incidentes futuros (fator M).",
    corpo: async () => img(await captura({ pagina: T("assess.html") })) },
  { arq: "13_assess_resultado", sobretitulo: "Assess · maturidade da empresa", titulo: "Resultado por função do NIST CSF 2.0, com as lacunas que mais pesam",
    texto: "Gráfico e tabela com os mesmos números (42%, nível Básico). Lacunas críticas ligadas às ações de prevenção do catálogo.",
    corpo: async () => img(await captura({ pagina: T("assess.html"), rolar: "section[aria-labelledby=resultado-titulo]" })) },
  { arq: "14_prototipo_painel", sobretitulo: "Protótipo web com a identidade v1", titulo: "O protótipo da equipe, com o mesmo layout e a identidade nova",
    texto: "Mesmas telas e navegação; mudam cores, tipografia, forma dos componentes e ícones.",
    corpo: async () => img(await captura({ pagina: P1 + "#painel", prototipo: true })) },
  { arq: "15_prototipo_antes-depois", sobretitulo: "Protótipo web · antes × depois", titulo: "Cartão do incidente: do velocímetro ao score como dado",
    texto: "Esquerda: protótipo original. Direita: identidade v1, com o selo de 4 segmentos, régua 0–100 e norma \"a conferir\".",
    corpo: async () => {
      const a = await captura({ pagina: P0 + "#cartao", largura: 1240, altura: 1150, prototipo: true });
      const d = await captura({ pagina: P1 + "#cartao", largura: 1240, altura: 1150, prototipo: true });
      return col("Antes", a, "width:850px;height:auto") + col("Depois", d, "width:850px;height:auto");
    } },
];

await mkdir(saida, { recursive: true });
const so = process.argv[2]; // opcional: gera só as cenas cujo nome contém este texto
for (const c of CENAS) {
  if (so && !c.arq.includes(so)) continue;
  const corpo = await c.corpo();
  const ctx = await browser.newContext({ viewport: { width: L, height: A }, deviceScaleFactor: 1, colorScheme: "light" });
  const p = await ctx.newPage();
  await p.setContent(quadro({ ...c, corpo }), { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(saida, `${c.arq}.png`) });
  await ctx.close();
  console.log("ok", c.arq);
}
await browser.close();
