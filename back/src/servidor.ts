import { criarApp, limites } from './app.js';
import { CalculadoraAssess } from './assess/resultado.js';
import { migrar } from './banco/migrar.js';
import { criarPool } from './banco/pool.js';
import { MontadorDeCartao } from './cartao/montar.js';
import { Fila } from './casos/fila.js';
import { RepositorioAvaliacoes, RepositorioCasos } from './casos/repositorio.js';
import { lerConfig } from './config.js';
import { carregarConteudo } from './conteudo/carregar.js';
import { semear } from './conteudo/semear.js';
import { criarPipelineHttp } from './pipeline/http.js';
import { criarPipelineSimulada } from './pipeline/simulada.js';

const config = lerConfig();
const conteudo = await carregarConteudo(config.conteudoDir);
for (const aviso of conteudo.avisos) console.warn(`aviso: ${aviso}`);

const pool = criarPool(config.databaseUrl);
const migracoes = await migrar(pool, config.migracoesDir);
if (migracoes.length > 0) console.log(`migrações aplicadas: ${migracoes.join(', ')}`);
if (config.semearNaInicializacao) {
  const { alterados } = await semear(pool, conteudo);
  if (alterados.length > 0) console.log(`conteúdo carregado: ${alterados.join(', ')}`);
}

const pipeline = config.pipeline.url
  ? criarPipelineHttp({ url: config.pipeline.url, tempoLimiteMs: config.pipeline.tempoLimiteMs, usarRecomendar: config.pipeline.usarRecomendar })
  : await criarPipelineSimulada(config.conteudoDir);
console.log(config.pipeline.url ? `pipeline em ${config.pipeline.url}` : 'PIPELINE_URL vazia: usando a pipeline simulada');

const fila = new Fila(
  {
    casos: new RepositorioCasos(pool),
    avaliacoes: new RepositorioAvaliacoes(pool),
    montador: new MontadorDeCartao(conteudo),
    assess: new CalculadoraAssess(conteudo.conteudo),
    pipeline,
  },
  {
    tentativas: config.pipeline.tentativas,
    esperasMs: config.pipeline.esperasMs,
    intervaloMs: config.fila.intervaloMs,
    reservaMs: config.pipeline.tempoLimiteMs * 2 + 60_000,
  },
);
if (config.fila.ligada) fila.iniciar();

const servidor = criarApp({
  pool,
  conteudo,
  origemFront: config.origemFront,
  pipeline,
  aoCriarCaso: () => fila.avisar(),
  proxiesConfiaveis: config.proxiesConfiaveis,
  limites: limites(config.limites.criarCasoPorHora, config.limites.criarAssessPorHora, config.limites.consultasPorMinuto),
}).listen(config.porta, () => {
  console.log(`back ouvindo na porta ${config.porta}`);
});

const encerrar = () => {
  servidor.close(() => void fila.parar().then(() => pool.end()).then(() => process.exit(0)));
};
process.on('SIGTERM', encerrar);
process.on('SIGINT', encerrar);
