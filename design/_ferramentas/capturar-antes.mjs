// Capturas "antes": protótipo da raiz (só leitura) em painel, relatar e cartão,
// tema claro e escuro, 390 px e 1440 px. Saída: design/capturas/antes/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "..", "..");
const prototipo = pathToFileURL(path.join(raiz, "dCyberMatrix Protótipo Web.html")).href;
const saida = path.join(raiz, "design", "capturas", "antes");

const telas = ["painel", "relatar", "cartao"];
const temas = ["light", "dark"];
const larguras = [390, 1440];

// O protótipo prende a rolagem dentro de <main>; para a captura de página
// inteira, a rolagem volta para o documento (só na captura, o arquivo não muda).
const soltaRolagem = `
  html,body,#root{height:auto!important}
  .app{height:auto!important;min-height:100vh}
  main{overflow:visible!important}
`;

await mkdir(saida, { recursive: true });
const browser = await chromium.launch();
for (const largura of larguras) {
  for (const tema of temas) {
    const ctx = await browser.newContext({
      viewport: { width: largura, height: largura === 390 ? 844 : 900 },
      colorScheme: tema,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    for (const tela of telas) {
      await page.goto(`${prototipo}#${tela}`, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: soltaRolagem });
      await page.waitForTimeout(300);
      const arquivo = path.join(saida, `${tela}_${tema === "light" ? "claro" : "escuro"}_${largura}.png`);
      await page.screenshot({ path: arquivo, fullPage: true });
      console.log("ok", path.relative(raiz, arquivo));
    }
    await ctx.close();
  }
}
await browser.close();
