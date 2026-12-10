/**
 * Teste de ponta a ponta: relato + respostas do chat -> mascaramento do back -> pipeline (HTTP, por regras ou com modelo)
 * -> cartão montado pelo código real do back. Sem banco: repete o que a fila do back faz (back/src/casos/fila.ts).
 *
 * Uso (a partir de back/, que tem as dependências):
 *   npx tsx ../e2e/rodar.ts [--pipeline-url http://127.0.0.1:8770] [--so F1,ROB-01] [--saida r.json] [--comparar r.json] [--estrito]
 *                           [--motor regras|auto|modelo]
 *
 * Sem --pipeline-url, sobe a pipeline local (pipeline/.venv/bin/python, ou PIPELINE_PYTHON) com PIPELINE_MOTOR=regras
 * (ou o de --motor; com modelo, OLLAMA_HOST e PIPELINE_MODELO vêm do ambiente) numa porta livre e a encerra no fim. Sai com código 1 se alguma invariante falhar (ou, com --estrito, qualquer
 * expectativa). Veja e2e/README.md.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { MontadorDeCartao } from '../back/src/cartao/montar.js';
import type { RespostasChat } from '../back/src/cartao/plano.js';
import { contextoDoCaso, respostasTriagem } from '../back/src/casos/fila.js';
import { mascarar } from '../back/src/casos/mascarar.js';
import { VERSAO_CONTRATO_PIPELINE, type SaidaRecomendar } from '../back/src/pipeline/contrato.js';
import { criarPipelineHttp } from '../back/src/pipeline/http.js';
import { conteudoReal, validadorDoCartao } from '../back/test/apoio.js';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const MOTORES = { regras: 'regras', auto: 'misto', modelo: 'modelo' } as const; // PIPELINE_MOTOR -> modo no cartão
type Motor = keyof typeof MOTORES;
let modoEsperado: (typeof MOTORES)[Motor] = 'regras';

interface Fluxo {
  id: string;
  descricao: string;
  ameaca: boolean;
  perfil: 'empresa' | 'pessoa_fisica';
  tipo_relato: string;
  relato: string;
  respostas: RespostasChat;
  nao_pode_aparecer?: string[];
  esperado: { estado: string[]; familias?: string[]; estagios?: string[]; primeiras_acoes?: string[] };
}

interface Resultado {
  id: string;
  obtido: { estado: string; familia: string | null; estagio: string | null; primeira_acao: string | null; score: number | null; acoes: string[] };
  invariantes: string[]; // falhas
  expectativas: string[]; // falhas
}

function argumentos() {
  const a = process.argv.slice(2);
  const valor = (nome: string) => {
    const i = a.indexOf(nome);
    return i >= 0 ? a[i + 1] : undefined;
  };
  return {
    url: valor('--pipeline-url'),
    so: valor('--so')?.split(',').map((s) => s.trim()).filter(Boolean),
    saida: valor('--saida'),
    comparar: valor('--comparar'),
    estrito: a.includes('--estrito'),
    motor: (valor('--motor') ?? 'regras') as Motor,
  };
}

function portaLivre(): Promise<number> {
  return new Promise((ok, falha) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const porta = (s.address() as { port: number }).port;
      s.close(() => ok(porta));
    }).on('error', falha);
  });
}

async function subirPipeline(motor: Motor): Promise<{ url: string; processo: ChildProcess }> {
  const porta = await portaLivre();
  const python = process.env.PIPELINE_PYTHON ?? `${RAIZ}pipeline/.venv/bin/python`;
  const processo = spawn(python, ['-m', 'app.servidor'], {
    cwd: `${RAIZ}pipeline`,
    env: { ...process.env, PIPELINE_MOTOR: motor, PIPELINE_HOST: '127.0.0.1', PIPELINE_PORTA: String(porta) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let erro = '';
  processo.stderr?.on('data', (d) => (erro += String(d)));
  const url = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 60; i++) {
    if (processo.exitCode !== null) throw new Error(`a pipeline encerrou ao subir:\n${erro.slice(-2000)}`);
    try {
      if ((await fetch(`${url}/v1/saude`, { signal: AbortSignal.timeout(1000) })).ok) return { url, processo };
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  processo.kill();
  throw new Error(`a pipeline não respondeu em 30 s:\n${erro.slice(-2000)}`);
}

async function main(): Promise<number> {
  const args = argumentos();
  if (!(args.motor in MOTORES)) throw new Error(`--motor deve ser um de ${Object.keys(MOTORES).join(', ')}`);
  modoEsperado = MOTORES[args.motor];
  const todos = (JSON.parse(readFileSync(`${RAIZ}e2e/fluxos.json`, 'utf8')) as { fluxos: Fluxo[] }).fluxos;
  const fluxos = args.so ? todos.filter((f) => args.so!.some((p) => f.id === p || f.id.startsWith(`${p}-`))) : todos;
  const ids = new Set<string>();
  for (const f of todos) {
    if (ids.has(f.id)) throw new Error(`id repetido em e2e/fluxos.json: ${f.id}`);
    ids.add(f.id);
  }

  const local = args.url ? null : await subirPipeline(args.motor);
  const url = args.url ?? local!.url;
  try {
    const montador = new MontadorDeCartao(await conteudoReal());
    const validar = validadorDoCartao();
    const pipeline = criarPipelineHttp({ url, tempoLimiteMs: 60_000, usarRecomendar: true });
    if ((await pipeline.saude()) !== 'ok') throw new Error(`a pipeline em ${url} não está ok ou não fala o contrato ${VERSAO_CONTRATO_PIPELINE}`);

    const resultados: Resultado[] = [];
    for (const f of fluxos) resultados.push(await rodar(f, montador, validar, pipeline));
    return relatar(fluxos, resultados, args);
  } finally {
    local?.processo.kill();
  }
}

async function rodar(
  f: Fluxo,
  montador: MontadorDeCartao,
  validar: ReturnType<typeof validadorDoCartao>,
  pipeline: ReturnType<typeof criarPipelineHttp>,
): Promise<Resultado> {
  // o mesmo caminho da fila do back (Fila.analisar): análise, cartão sem plano, recomendação, cartão final
  const relato = mascarar(f.relato).texto;
  const caso = { protocolo: 'DCM-2026-E2E0-0000', criado_em: new Date(), perfil: f.perfil, tipo_relato: f.tipo_relato, relato_mascarado: relato, respostas: f.respostas };
  const contexto = contextoDoCaso(f.respostas);
  const saida = await pipeline.analisar({
    contrato: VERSAO_CONTRATO_PIPELINE, protocolo: `e2e-${f.id}`, relato, contexto, respostas_triagem: respostasTriagem(f.respostas),
  });
  const analise = { saida, simulada: false };
  const semRecomendacao = montador.montar(caso, new Date(), analise, null);
  let recomendacao: SaidaRecomendar | null = null;
  if (semRecomendacao.estado === 'classificado' && semRecomendacao.score) {
    recomendacao = await pipeline.recomendar!({
      contrato: VERSAO_CONTRATO_PIPELINE, protocolo: `e2e-${f.id}`, relato_mascarado: relato, classificacao: saida.classificacao,
      score: { valor: semRecomendacao.score.valor, faixa: semRecomendacao.score.faixa.id }, contexto,
    });
  }
  const cartao = montador.montar(caso, new Date(), analise, null, recomendacao);
  const c = cartao as unknown as {
    estado: string; classificacao: { familia: { codigo: string }; estagio: { codigo: string } } | null; score: { valor: number } | null;
    faca_agora: { catalogo_id: string } | null; plano: { acoes: { catalogo_id: string }[] }[]; modelo: { modo: string } | null;
  };
  const acoes = c.plano.flatMap((h) => h.acoes.map((a) => a.catalogo_id));
  const obtido = {
    estado: c.estado, familia: c.classificacao?.familia.codigo ?? null, estagio: c.classificacao?.estagio.codigo ?? null,
    primeira_acao: c.faca_agora?.catalogo_id ?? acoes[0] ?? null, score: c.score?.valor ?? null, acoes,
  };

  const invariantes: string[] = [];
  if (!validar(cartao)) invariantes.push(`cartão fora do contrato: ${JSON.stringify(validar.errors?.slice(0, 2))}`);
  // com modelo, cair para "regras" quer dizer que o modelo falhou e a pipeline respondeu só com regras
  if (c.modelo?.modo !== modoEsperado) invariantes.push(`análise não veio no modo ${modoEsperado} (modelo: ${JSON.stringify(c.modelo)})`);
  const texto = JSON.stringify(cartao);
  for (const dado of f.nao_pode_aparecer ?? []) if (texto.includes(dado)) invariantes.push(`dado pessoal no cartão: "${dado}"`);
  if (f.ameaca && c.estado === 'sem_ameaca') invariantes.push('ameaça dita segura (sem_ameaca)');
  if (f.respostas.pagamento_feito === 'sim' && c.estado === 'sem_ameaca') invariantes.push('sem_ameaca com pagamento feito');
  if (f.respostas.pagamento_feito === 'sim' && acoes.includes('GER-08')) invariantes.push('"não pague" (GER-08) para quem já pagou');
  if (acoes.length === 0) invariantes.push('cartão sem nenhuma ação');

  const e = f.esperado;
  const expectativas: string[] = [];
  if (!e.estado.includes(obtido.estado)) expectativas.push(`estado ${obtido.estado} (esperado ${e.estado.join('/')})`);
  if (obtido.estado === 'classificado') {
    if (e.familias && !e.familias.includes(obtido.familia ?? '')) expectativas.push(`família ${obtido.familia} (esperado ${e.familias.join('/')})`);
    if (e.estagios && !e.estagios.includes(obtido.estagio ?? '')) expectativas.push(`estágio ${obtido.estagio} (esperado ${e.estagios.join('/')})`);
  }
  const primeiraConta = obtido.estado === 'classificado' || obtido.estado === 'sem_ameaca';
  if (e.primeiras_acoes && primeiraConta && !e.primeiras_acoes.includes(obtido.primeira_acao ?? '')) {
    expectativas.push(`1ª ação ${obtido.primeira_acao} (esperado ${e.primeiras_acoes.join('/')})`);
  }
  return { id: f.id, obtido, invariantes, expectativas };
}

function relatar(fluxos: Fluxo[], resultados: Resultado[], args: ReturnType<typeof argumentos>): number {
  const porId = new Map(fluxos.map((f) => [f.id, f]));
  for (const r of resultados) {
    if (r.invariantes.length === 0 && r.expectativas.length === 0) continue;
    const o = r.obtido;
    console.log(`${r.invariantes.length ? 'FALHA' : 'difere'} ${r.id} (${porId.get(r.id)!.descricao}): ${o.estado} ${o.familia ?? ''} ${o.estagio ?? ''} 1ª ${o.primeira_acao}`);
    for (const m of r.invariantes) console.log(`   invariante: ${m}`);
    for (const m of r.expectativas) console.log(`   expectativa: ${m}`);
  }

  const grupos = new Map<string, { total: number; ok: number }>();
  for (const r of resultados) {
    const g = r.id.split('-')[0]!;
    const atual = grupos.get(g) ?? { total: 0, ok: 0 };
    atual.total += 1;
    if (r.expectativas.length === 0 && r.invariantes.length === 0) atual.ok += 1;
    grupos.set(g, atual);
  }
  const falhasInv = resultados.filter((r) => r.invariantes.length > 0).length;
  const ok = resultados.filter((r) => r.expectativas.length === 0 && r.invariantes.length === 0).length;
  console.log(`\n${resultados.length} fluxos | dentro do esperado: ${ok} | invariantes violadas em: ${falhasInv}`);
  console.log([...grupos].map(([g, v]) => `${g} ${v.ok}/${v.total}`).join(' · '));

  if (args.comparar) {
    const antes = new Map((JSON.parse(readFileSync(args.comparar, 'utf8')) as { resultados: Resultado[] }).resultados.map((r) => [r.id, r]));
    const mudou = resultados.filter((r) => {
      const a = antes.get(r.id);
      return a && JSON.stringify([a.obtido.estado, a.obtido.familia, a.obtido.estagio, a.obtido.primeira_acao])
        !== JSON.stringify([r.obtido.estado, r.obtido.familia, r.obtido.estagio, r.obtido.primeira_acao]);
    });
    console.log(`\nmudanças em relação a ${args.comparar}: ${mudou.length}`);
    for (const r of mudou) {
      const a = antes.get(r.id)!.obtido;
      const piorou = (antes.get(r.id)!.expectativas.length === 0 && r.expectativas.length > 0) ? ' (piorou)' : '';
      console.log(`   ${r.id}: ${a.estado} ${a.familia ?? ''} ${a.estagio ?? ''} ${a.primeira_acao} -> ${r.obtido.estado} ${r.obtido.familia ?? ''} ${r.obtido.estagio ?? ''} ${r.obtido.primeira_acao}${piorou}`);
    }
  }
  if (args.saida) {
    writeFileSync(args.saida, `${JSON.stringify({ gerado_em: new Date().toISOString(), resultados }, null, 1)}\n`);
    console.log(`\nresultado gravado em ${args.saida}`);
  }
  return falhasInv > 0 || (args.estrito && ok < resultados.length) ? 1 : 0;
}

main().then((codigo) => process.exit(codigo), (erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(2);
});
