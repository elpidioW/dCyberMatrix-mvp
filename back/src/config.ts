import { fileURLToPath } from 'node:url';

export interface Config {
  porta: number;
  databaseUrl: string;
  conteudoDir: string;
  migracoesDir: string;
  origemFront: string | null;
  semearNaInicializacao: boolean;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida');
  return {
    porta: inteiro(env.PORTA, 3000),
    databaseUrl,
    conteudoDir: env.CONTEUDO_DIR ?? fileURLToPath(new URL('../../conteudo', import.meta.url)),
    migracoesDir: env.MIGRACOES_DIR ?? fileURLToPath(new URL('../migracoes', import.meta.url)),
    origemFront: env.ORIGEM_FRONT || null,
    semearNaInicializacao: env.SEMEAR_NA_INICIALIZACAO !== 'false',
  };
}

function inteiro(valor: string | undefined, padrao: number): number {
  if (valor === undefined || valor === '') return padrao;
  if (!/^\d+$/.test(valor)) throw new Error(`valor inteiro inválido: ${valor}`);
  return Number.parseInt(valor, 10);
}
