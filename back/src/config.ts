import { fileURLToPath } from 'node:url';

export interface Config {
  porta: number;
  databaseUrl: string;
  conteudoDir: string;
  migracoesDir: string;
  origemFront: string | null;
  semearNaInicializacao: boolean;
  proxiesConfiaveis: number;
  pipeline: {
    url: string | null;
    tempoLimiteMs: number;
    usarRecomendar: boolean;
    tentativas: number;
    esperasMs: number[];
  };
  fila: { ligada: boolean; intervaloMs: number };
  limites: { criarCasoPorHora: number; criarAssessPorHora: number; consultasPorMinuto: number };
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida');
  const tempoLimiteMs = inteiro(env.PIPELINE_TEMPO_LIMITE_MS, 180_000);
  return {
    porta: inteiro(env.PORTA, 3000),
    databaseUrl,
    conteudoDir: env.CONTEUDO_DIR ?? fileURLToPath(new URL('../../conteudo', import.meta.url)),
    migracoesDir: env.MIGRACOES_DIR ?? fileURLToPath(new URL('../migracoes', import.meta.url)),
    origemFront: env.ORIGEM_FRONT || null,
    semearNaInicializacao: env.SEMEAR_NA_INICIALIZACAO !== 'false',
    proxiesConfiaveis: inteiro(env.PROXIES_CONFIAVEIS, 0),
    pipeline: {
      url: env.PIPELINE_URL || null,
      tempoLimiteMs,
      usarRecomendar: env.PIPELINE_RECOMENDAR !== 'desligado',
      tentativas: inteiro(env.PIPELINE_TENTATIVAS, 3),
      esperasMs: (env.PIPELINE_ESPERAS_MS ?? '5000,20000').split(',').map((v) => inteiro(v.trim(), 0)),
    },
    fila: { ligada: env.FILA !== 'desligada', intervaloMs: inteiro(env.FILA_INTERVALO_MS, 1_000) },
    limites: {
      criarCasoPorHora: inteiro(env.LIMITE_CASOS_POR_HORA, 10),
      criarAssessPorHora: inteiro(env.LIMITE_ASSESS_POR_HORA, 10),
      consultasPorMinuto: inteiro(env.LIMITE_CONSULTAS_POR_MINUTO, 120),
    },
  };
}

function inteiro(valor: string | undefined, padrao: number): number {
  if (valor === undefined || valor === '') return padrao;
  if (!/^\d+$/.test(valor)) throw new Error(`valor inteiro inválido: ${valor}`);
  return Number.parseInt(valor, 10);
}
