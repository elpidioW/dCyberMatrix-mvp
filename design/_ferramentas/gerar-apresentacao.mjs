// Gera as imagens de apresentação (uso fictício da ferramenta) em design/apresentacao/imagens/.
// Cada imagem é um quadro 1920×1080 com legenda (caso, passo, o que mostrar) e a captura da tela.
// As capturas saem do protótipo web com a identidade v1 (design/prototipo/prototipo-v1.html),
// com os três casos fictícios definidos em CASOS, em densidade 2× para o texto ficar nítido.
// Uso: node gerar-apresentacao.mjs [trecho do nome]   (sem argumento, gera todas)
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

// Captura uma tela: viewport com a proporção da área, rolada até o alvo (ou o topo).
// rolar: seletor CSS, ou "texto=..." para o primeiro título que contém o texto.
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
    if (rolar) await p.evaluate((alvo) => {
      const el = alvo.startsWith("texto=")
        ? [...document.querySelectorAll("h1,h2,h3")].find((h) => h.textContent.includes(alvo.slice(6)))
        : document.querySelector(alvo);
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 28);
    }, rolar);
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
  <div class="rodape"><span>Protótipo web com a identidade v1 · sem back nem classificadores</span><span>Score e ações dos casos vêm de conteudo/ (regra do score e catálogo de playbooks)</span></div>
  </body></html>`;
}

const img = (src, estilo = "") => `<img class="tela" src="${src}" style="${estilo}" alt="">`;
const col = (rotulo, src, estilo) => `<div class="col"><p>${rotulo}</p>${img(src, estilo)}</div>`;

const P1 = url("prototipo/prototipo-v1.html");
const P0 = url("dCyberMatrix Protótipo Web.html", raiz);
const tela = (rota, extra = {}) => ({ pagina: `${P1}#${rota}`, prototipo: true, ...extra });
const umaTela = (rota, extra) => async () => img(await captura(tela(rota, extra)));
const CASO1 = "Caso 1 · Boleto adulterado pago a falso fornecedor";

// Celular: três telas de 390 px lado a lado
const celular = async (telas) => {
  const imgs = [];
  for (const [rotulo, rota] of telas) imgs.push(col(rotulo, await captura(tela(rota, { largura: 390, altura: 760 })), "height:760px;width:auto"));
  return imgs.join("");
};

const CENAS = [
  { arq: "01_caso1_painel", sobretitulo: `${CASO1} · 1 de 8`, titulo: "A empresa entra e o painel mostra o que está em andamento",
    texto: "Assess, Guide e Chat na mesma ferramenta: maturidade, plano de prevenção e o incidente aberto, com a próxima ação.",
    corpo: umaTela("painel") },
  { arq: "02_caso1_relato", sobretitulo: `${CASO1} · 2 de 8`, titulo: "A pessoa conta o que aconteceu com as próprias palavras",
    texto: "Relato, prints e o boleto em anexo. Nomes, CPFs e telefones são mascarados antes da análise.",
    corpo: umaTela("relatar") },
  { arq: "03_caso1_perguntas", sobretitulo: `${CASO1} · 3 de 8`, titulo: "Só as perguntas que o relato não respondeu",
    texto: "Respostas fechadas (sim, não, não sei), que alimentam os fatores do score.",
    corpo: umaTela("perguntas") },
  { arq: "04_caso1_analise", sobretitulo: `${CASO1} · 4 de 8`, titulo: "Cada etapa da análise fica registrada",
    texto: "Mascaramento, classificação, cálculo do score, enquadramento legal e plano de ação, em até 30 segundos.",
    corpo: umaTela("analise") },
  { arq: "05_caso1_cartao", sobretitulo: `${CASO1} · 5 de 8`, titulo: "O Cartão do Incidente: primeiro o que fazer, ao lado do score",
    texto: "Score 70, risco alto, como número e régua de 0 a 100. As ações dos primeiros minutos vêm antes de qualquer explicação.",
    corpo: umaTela("cartao") },
  { arq: "06_caso1_por-que-70", sobretitulo: `${CASO1} · 6 de 8`, titulo: "Por que 70, e quais leis podem se aplicar",
    texto: "Cinco fatores de 0 a 4 com pesos fixos; o modelo nunca decide o número. Norma ainda não conferida aparece como \"a conferir\".",
    corpo: umaTela("cartao", { rolar: "texto=Por que chegamos a isso" }) },
  { arq: "07_caso1_acompanhamento", sobretitulo: `${CASO1} · 7 de 8`, titulo: "A empresa marca o que já fez e acompanha os prazos",
    texto: "Checklist por horizonte (contingência, intervenção, prevenção), com responsável e como verificar.",
    corpo: umaTela("acompanhamento") },
  { arq: "08_caso1_documentos", sobretitulo: `${CASO1} · 8 de 8`, titulo: "Rascunhos prontos para revisar e enviar",
    texto: "Contestação ao banco, roteiro do boletim de ocorrência e registro interno, preenchidos com os dados do caso.",
    corpo: umaTela("documentos") },
  { arq: "09_caso1_no-celular", sobretitulo: `${CASO1} · no celular`, titulo: "O mesmo produto no celular",
    texto: "A barra lateral vira uma faixa de navegação no topo; nada fica cortado em 390 px de largura.",
    corpo: async () => celular([["Relato", "relatar"], ["Cartão do Incidente", "cartao"], ["Acompanhamento", "acompanhamento"]]) },
  { arq: "10_historico-tres-casos", sobretitulo: "Histórico da empresa", titulo: "Todos os incidentes num lugar só, com score e situação",
    texto: "Os três casos desta apresentação: boleto (70, alto), e-mail falso (28, baixo) e ransomware (96, crítico).",
    corpo: umaTela("incidentes") },
  { arq: "11_caso2_ransomware-critico", sobretitulo: "Caso 2 · Arquivos cifrados com pedido de resgate", titulo: "Crítico (96): \"Pare e faça isto primeiro\"",
    texto: "Caso do histórico, já resolvido: isolar da rede sem desligar, desconectar o backup e preservar evidências (playbook de ransomware do catálogo).",
    corpo: umaTela("cartao/INC-2026-0018") },
  { arq: "12_caso3_phishing-baixo", sobretitulo: "Caso 3 · E-mail falso, ninguém clicou", titulo: "Baixo (28): é golpe, mas foi barrado a tempo",
    texto: "Caso do histórico, já resolvido. O cartão muda de tom com a faixa, e \"baixo\" nunca aparece como \"seguro\".",
    corpo: umaTela("cartao/INC-2026-0035") },
  { arq: "13_tres-casos-tres-faixas", sobretitulo: "Os três casos lado a lado", titulo: "A gravidade se lê pelo número, pelo rótulo e pela forma",
    texto: "O selo acende 1 a 4 segmentos: a ordem continua legível em escala de cinza e para quem não distingue cores.",
    corpo: async () => {
      const casos = [["Caso 3 · E-mail falso", "cartao/INC-2026-0035"], ["Caso 1 · Boleto adulterado", "cartao"], ["Caso 2 · Ransomware", "cartao/INC-2026-0018"]];
      const out = [];
      for (const [rotulo, rota] of casos) out.push(col(rotulo, await captura(tela(rota, { largura: 1440, altura: 900, elemento: ".card .score" })), "width:500px;height:auto;padding:24px;box-sizing:content-box"));
      return out.join("");
    } },
  { arq: "14_assess_diagnostico", sobretitulo: "Assess · diagnóstico de maturidade", titulo: "Perguntas simples, sem termos técnicos",
    texto: "Cada resposta é ligada a uma função do NIST CSF 2.0; algumas perguntas aparecem conforme as respostas anteriores.",
    corpo: umaTela("diagnostico") },
  { arq: "15_assess_maturidade", sobretitulo: "Assess · resultado", titulo: "Maturidade por área e as lacunas que mais pesam",
    texto: "O resultado também ajusta o score dos incidentes: o mesmo golpe pesa mais numa empresa menos preparada.",
    corpo: umaTela("maturidade") },
  { arq: "16_guide_plano", sobretitulo: "Guide · plano de ação", titulo: "Prevenção priorizada por ganho, esforço e custo",
    texto: "As ações de prevenção dos incidentes entram no plano da empresa, dentro do orçamento informado.",
    corpo: umaTela("plano") },
  { arq: "17_antes-depois", sobretitulo: "Protótipo web · antes × depois", titulo: "Mesmo layout, identidade nova",
    texto: "Esquerda: protótipo original. Direita: identidade v1, com o selo de 4 segmentos, régua 0–100 e norma \"a conferir\".",
    corpo: async () => {
      const antes = await captura({ pagina: P0 + "#cartao", largura: 1240, altura: 1150, prototipo: true });
      const depois = await captura(tela("cartao", { largura: 1240, altura: 1150 }));
      return col("Antes", antes, "width:850px;height:auto") + col("Depois", depois, "width:850px;height:auto");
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
