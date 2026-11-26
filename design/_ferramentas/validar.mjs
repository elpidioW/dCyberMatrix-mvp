// Validação das telas de referência e capturas "depois".
// Para cada página × tema (claro/escuro) × largura (390/1440):
//   1. nada cortado: documento sem rolagem horizontal (scrollWidth > clientWidth)
//      e nenhum elemento com overflow oculto cortando conteúdo;
//   2. alvos de toque >= 44 px (botões, campos, opções, caixas de seleção;
//      links dentro de texto corrido são exceção da WCAG 2.5.8);
//   3. foco visível: percorre a página com Tab e exige contorno ou sombra;
//   4. ícones: todo <svg> tem aria-hidden="true" ou role="img" com nome;
//      todo botão e link tem nome acessível;
//   5. estrutura: lang, <title>, um único <h1>, sem erro de JavaScript.
// Uma vez por página: prefers-reduced-motion zera as transições, e o botão
// de tema troca data-tema e as cores.
// Saída: design/capturas/depois/<pagina>_<tema>_<largura>.jpg (JPEG q85, para não pesar no repositório); código 1 se algo falhar.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const design = path.resolve(aqui, "..");
const saida = path.join(design, "capturas", "depois");

const PAGINAS = [
  ["componentes", "componentes.html"],
  ["chat", "telas/chat.html"],
  ["incidente", "telas/incidente.html"],
  ["acompanhamento", "telas/acompanhamento.html"],
  ["assess", "telas/assess.html"],
  ["caso-ransomware", "apresentacao/casos/incidente-ransomware.html"],
  ["caso-phishing", "apresentacao/casos/incidente-phishing.html"],
];
const TEMAS = [["claro", "light"], ["escuro", "dark"]];
const LARGURAS = [390, 1440];
const ALVO = 44;
const injetar = process.argv.includes("--injetar-defeitos");
const capturar = !process.argv.includes("--sem-capturas") && !injetar;

// Autoteste: injeta um defeito conhecido de cada tipo; cada um tem de ser detectado.
const DEFEITOS = `
  :focus-visible { outline: none !important; box-shadow: none !important; }
  .dc-botao { min-height: 30px !important; padding-block: 2px !important; }
`;
async function injetaDefeitos(page) {
  await page.addStyleTag({ content: DEFEITOS });
  await page.evaluate(() => {
    const largo = document.createElement("div");
    largo.style.width = "2000px"; largo.textContent = "defeito: bloco largo";
    document.querySelector("main").append(largo);
    const svg = document.querySelector("svg[aria-hidden]"); if (svg) svg.removeAttribute("aria-hidden");
    document.querySelector("main").append(document.createElement("h1"));
  });
}

const falhas = [];
const registra = (ctx, msg) => falhas.push(`${ctx}: ${msg}`);

async function verificaLayout(page) {
  return page.evaluate((ALVO) => {
    const doc = document.documentElement;
    const r = { rolagemH: doc.scrollWidth > doc.clientWidth ? `${doc.scrollWidth} > ${doc.clientWidth}` : null, cortados: [], alvos: [], svgs: [], semNome: [], h1: document.querySelectorAll("h1").length, lang: doc.lang, titulo: document.title };
    const nome = (el) => el.id || (el.className && String(el.className).split(" ")[0]) || el.tagName.toLowerCase();

    // Elementos que cortam conteúdo (overflow hidden/clip com conteúdo maior)
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (el.classList.contains("dc-visualmente-oculto") || cs.display === "none") continue;
      if ((cs.overflowX === "hidden" || cs.overflowX === "clip") && el.scrollWidth > el.clientWidth + 1) r.cortados.push(nome(el));
      // Bloco que ultrapassa a borda direita da janela fora de um contêiner com rolagem
      const b = el.getBoundingClientRect();
      if (b.width && b.right > doc.clientWidth + 1 && !el.closest(".dc-tabela-rolagem") && cs.position !== "absolute" && cs.position !== "fixed") r.cortados.push(`${nome(el)} (direita ${Math.round(b.right)})`);
    }

    // Alvos de toque
    const interativos = document.querySelectorAll("button, .dc-botao, input:not([type=checkbox]):not([type=radio]), select, textarea, .dc-opcao, label.dc-marcar, .dc-tema, .dc-marca");
    for (const el of interativos) {
      const b = el.getBoundingClientRect();
      if (!b.width) continue;
      if (b.height < ALVO - 0.5 || b.width < ALVO - 0.5) r.alvos.push(`${nome(el)} ${Math.round(b.width)}×${Math.round(b.height)}`);
    }
    // Caixa de seleção precisa estar dentro de um rótulo com alvo >= 44
    for (const cb of document.querySelectorAll("input[type=checkbox]")) {
      const lab = cb.closest("label");
      if (!lab || lab.getBoundingClientRect().height < ALVO - 0.5) r.alvos.push(`checkbox sem rótulo de ${ALVO}px`);
    }

    // Ícones e nomes acessíveis
    for (const svg of document.querySelectorAll("svg")) {
      const oculto = svg.getAttribute("aria-hidden") === "true";
      const temNome = svg.getAttribute("role") === "img" && (svg.getAttribute("aria-label") || svg.getAttribute("aria-labelledby") || svg.querySelector("title"));
      if (!oculto && !temNome) r.svgs.push(nome(svg.parentElement));
    }
    for (const el of document.querySelectorAll("button, a[href]")) {
      const n = (el.getAttribute("aria-label") || el.textContent || "").trim();
      if (!n) r.semNome.push(nome(el));
    }
    return r;
  }, ALVO);
}

async function verificaFoco(page) {
  // Percorre com Tab e confere o indicador de foco de cada elemento
  const semFoco = [];
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const contorno = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2;
      const sombra = cs.boxShadow && cs.boxShadow !== "none";
      return { id: el.id || el.className || el.tagName, ok: contorno || sombra, fim: el.closest("footer") !== null };
    });
    if (!info) break;
    if (!info.ok) semFoco.push(String(info.id));
    if (info.fim) break;
  }
  return [...new Set(semFoco)];
}

await mkdir(saida, { recursive: true });
const browser = await chromium.launch();
let capturas = 0;

for (const [pagina, arquivo] of PAGINAS) {
  const url = pathToFileURL(path.join(design, arquivo)).href;

  for (const largura of LARGURAS) {
    for (const [tema, esquema] of TEMAS) {
      const ctx = `${pagina} ${tema} ${largura}`;
      const contexto = await browser.newContext({ viewport: { width: largura, height: 900 }, colorScheme: esquema, reducedMotion: "reduce" });
      const page = await contexto.newPage();
      const erros = [];
      page.on("pageerror", (e) => erros.push(e.message));
      await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      if (injetar) await injetaDefeitos(page);

      const r = await verificaLayout(page);
      if (r.rolagemH) registra(ctx, `rolagem horizontal (${r.rolagemH})`);
      if (r.cortados.length) registra(ctx, `conteúdo cortado: ${[...new Set(r.cortados)].slice(0, 5).join(", ")}`);
      if (r.alvos.length) registra(ctx, `alvo < ${ALVO}px: ${[...new Set(r.alvos)].slice(0, 5).join(", ")}`);
      if (r.svgs.length) registra(ctx, `svg sem aria-hidden nem nome: ${r.svgs.join(", ")}`);
      if (r.semNome.length) registra(ctx, `botão ou link sem nome: ${r.semNome.join(", ")}`);
      if (r.h1 !== 1) registra(ctx, `${r.h1} elementos h1 (esperado 1)`);
      if (r.lang !== "pt-BR") registra(ctx, `lang = "${r.lang}"`);
      if (!r.titulo) registra(ctx, "sem <title>");
      if (erros.length) registra(ctx, `erro de JavaScript: ${erros.join(" | ")}`);

      if (tema === "claro") {
        const semFoco = await verificaFoco(page);
        if (semFoco.length) registra(ctx, `sem foco visível: ${semFoco.slice(0, 5).join(", ")}`);
      }

      if (capturar) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(saida, `${pagina}_${tema}_${largura}.jpg`), fullPage: true, type: "jpeg", quality: 85 });
        capturas++;
      }
      await contexto.close();
    }
  }

  // Movimento reduzido e troca manual de tema (uma vez por página)
  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
  const page = await contexto.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  const movimento = await page.evaluate(() => {
    const b = document.querySelector(".dc-botao, .dc-opcao, .dc-tema");
    return { duracao: getComputedStyle(document.documentElement).getPropertyValue("--duracao").trim(), transicao: b ? getComputedStyle(b).transitionDuration : "0s" };
  });
  if (!/^0(ms|s)?$/.test(movimento.duracao) || movimento.transicao.split(",").some((t) => parseFloat(t) > 0)) registra(`${pagina} reduced-motion`, `transição ainda ativa (${JSON.stringify(movimento)})`);

  const fundoAntes = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.click("[data-alternar-tema]");
  const depois = await page.evaluate(() => ({ tema: document.documentElement.dataset.tema, fundo: getComputedStyle(document.body).backgroundColor, pressionado: document.querySelector("[data-alternar-tema]").getAttribute("aria-pressed") }));
  if (depois.tema !== "escuro" || depois.fundo === fundoAntes || depois.pressionado !== "true") registra(`${pagina} tema`, `botão de tema não trocou (${JSON.stringify(depois)})`);
  await contexto.close();
}
await browser.close();

const total = PAGINAS.length * TEMAS.length * LARGURAS.length;
if (injetar) {
  const esperados = ["rolagem horizontal", "conteúdo cortado", "alvo <", "svg sem aria-hidden", "elementos h1", "sem foco visível"];
  const faltando = esperados.filter((e) => !falhas.some((f) => f.includes(e)));
  if (faltando.length) { console.error(`AUTOTESTE FALHOU: defeitos não detectados: ${faltando.join(", ")}`); process.exit(1); }
  console.log(`autoteste ok: os ${esperados.length} tipos de defeito injetados foram detectados (${falhas.length} ocorrências).`);
  process.exit(0);
}
if (falhas.length) {
  console.error(`FALHOU: ${falhas.length} problema(s) em ${total} combinações.`);
  for (const f of falhas) console.error(" - " + f);
  process.exit(1);
}
console.log(`ok: ${PAGINAS.length} páginas × 2 temas × 2 larguras = ${total} combinações sem problema; ${capturas} capturas em design/capturas/depois/.`);
