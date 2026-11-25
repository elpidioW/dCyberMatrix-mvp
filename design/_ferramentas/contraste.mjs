// Verificação de contraste dos tokens (WCAG 2.2).
// Lê design/tokens.css, resolve light-dark() e var(), calcula a razão de
// contraste de cada par usado pelos componentes nos dois temas e sai com
// código 1 se algum par ficar abaixo do mínimo.
//   texto        >= 4,5:1  (1.4.3)
//   grande       >= 3:1    (1.4.3, texto >= 24 px ou >= 18,66 px em negrito)
//   nao-texto    >= 3:1    (1.4.11: limite de controle, foco, marca de severidade)
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const aqui = path.dirname(fileURLToPath(import.meta.url));
// Caminho opcional (usado no autoteste com uma cópia defeituosa).
const arquivo = process.argv.find((a) => a.endsWith(".css")) ?? path.resolve(aqui, "..", "tokens.css");
const MINIMO = { texto: 4.5, grande: 3, "nao-texto": 3 };

// Pares [frente, fundo, categoria, onde aparece]
const SEVS = ["baixo", "moderado", "alto", "critico", "neutro"];
const PARES = [
  ["cor-texto", "cor-papel", "texto", "texto corrido na página"],
  ["cor-texto", "cor-superficie", "texto", "texto em bloco e campo"],
  ["cor-texto", "cor-superficie-2", "texto", "texto em fundo rebaixado"],
  ["cor-texto", "cor-acento-suave", "texto", "mensagem do usuário no chat, opção marcada"],
  ["cor-texto-2", "cor-papel", "texto", "legenda na página"],
  ["cor-texto-2", "cor-superficie", "texto", "legenda em bloco"],
  ["cor-texto-2", "cor-superficie-2", "texto", "legenda em fundo rebaixado"],
  ["cor-acento", "cor-papel", "texto", "link na página"],
  ["cor-acento", "cor-superficie", "texto", "link e botão secundário"],
  ["cor-acento", "cor-acento-suave", "texto", "texto de opção marcada"],
  ["cor-acento-forte", "cor-superficie", "texto", "link em hover"],
  ["cor-acento-texto", "cor-acento", "texto", "botão principal"],
  ["cor-acento-texto", "cor-acento-forte", "texto", "botão principal em hover"],
  ["cor-borda-controle", "cor-superficie", "nao-texto", "limite de campo e opção"],
  ["cor-borda-controle", "cor-papel", "nao-texto", "limite de controle na página"],
  ["cor-foco", "cor-papel", "nao-texto", "anel de foco na página"],
  ["cor-foco", "cor-superficie", "nao-texto", "anel de foco em bloco"],
  ["cor-acento", "cor-superficie", "nao-texto", "caixa de seleção marcada"],
  ...SEVS.flatMap((s) => [
    [`sev-${s}-tinta`, `sev-${s}-fundo`, "texto", `selo e aviso ${s}`],
    [`sev-${s}-tinta`, "cor-superficie", "texto", `rótulo ${s} em bloco`],
    [`sev-${s}-tinta`, "cor-papel", "texto", `rótulo ${s} na página`],
    ["cor-texto", `sev-${s}-fundo`, "texto", `texto dentro do aviso ${s}`],
    [`sev-${s}-tinta`, "cor-superficie", "nao-texto", `segmento aceso do selo ${s}`],
  ]),
];

function lerTokens(css) {
  const tokens = {};
  for (const m of css.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens[m[1]] = m[2].trim();
  return tokens;
}

function resolver(tokens, nome, tema, pilha = []) {
  if (pilha.includes(nome)) throw new Error(`referência circular: ${[...pilha, nome].join(" -> ")}`);
  const bruto = tokens[nome];
  if (bruto === undefined) throw new Error(`token inexistente: --${nome}`);
  let v = bruto;
  const ld = v.match(/^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/);
  if (ld) v = tema === "claro" ? ld[1] : ld[2];
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) return resolver(tokens, ref[1], tema, [...pilha, nome]);
  if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`--${nome} (${tema}) não é cor hex de 6 dígitos: ${v}`);
  return v.toLowerCase();
}

function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function razao(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const tokens = lerTokens(await readFile(arquivo, "utf8"));
let falhas = 0;
const linhas = [];
for (const tema of ["claro", "escuro"]) {
  for (const [frente, fundo, cat, onde] of PARES) {
    const a = resolver(tokens, frente, tema);
    const b = resolver(tokens, fundo, tema);
    const r = razao(a, b);
    const ok = r >= MINIMO[cat];
    if (!ok) falhas++;
    linhas.push({ tema, par: `--${frente} / --${fundo}`, cat, min: MINIMO[cat], razao: r.toFixed(2), ok: ok ? "ok" : "FALHA", onde });
  }
}

const md = process.argv.includes("--md");
if (md) {
  console.log("| Tema | Par | Categoria | Mínimo | Razão | Resultado | Onde |\n|---|---|---|---|---|---|---|");
  for (const l of linhas) console.log(`| ${l.tema} | \`${l.par}\` | ${l.cat} | ${l.min}:1 | ${l.razao.replace(".", ",")}:1 | ${l.ok} | ${l.onde} |`);
} else {
  for (const l of linhas) console.log(`${l.ok.padEnd(5)} ${l.tema.padEnd(6)} ${l.razao.padStart(5)}:1 (mín ${l.min})  ${l.par}  — ${l.onde}`);
}
const menor = linhas.reduce((m, l) => (Number(l.razao) < Number(m.razao) ? l : m));
console.error(`\n${linhas.length} pares verificados, ${falhas} falha(s). Menor razão: ${menor.razao}:1 (${menor.tema}, ${menor.par}).`);
process.exit(falhas ? 1 : 0);
