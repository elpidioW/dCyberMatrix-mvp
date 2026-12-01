import express, { type RequestHandler } from 'express';
import { CalculadoraAssess } from './assess/resultado.js';
import type { Pool } from './banco/pool.js';
import { RepositorioAvaliacoes, RepositorioCasos } from './casos/repositorio.js';
import type { ConteudoCarregado } from './conteudo/carregar.js';
import { rotaNaoEncontrada, tratarErros } from './erros.js';
import type { Limite } from './limite.js';
import type { Pipeline } from './pipeline/tipos.js';
import { rotasAssess } from './rotas/assess.js';
import { rotasCasos } from './rotas/casos.js';
import { rotasSaude } from './rotas/saude.js';

const HORA = 3_600_000;
const MINUTO = 60_000;

export interface Limites {
  criarCaso: Limite;
  criarAssess: Limite;
  consultar: Limite;
}

export function limites(porHoraCaso = 10, porHoraAssess = 10, consultasPorMinuto = 120): Limites {
  return {
    criarCaso: { maximo: porHoraCaso, janelaMs: HORA },
    criarAssess: { maximo: porHoraAssess, janelaMs: HORA },
    consultar: { maximo: consultasPorMinuto, janelaMs: MINUTO },
  };
}

export interface Dependencias {
  pool: Pool;
  conteudo: ConteudoCarregado;
  origemFront: string | null;
  pipeline: Pipeline | null;
  aoCriarCaso?: () => void;
  limites?: Limites;
  proxiesConfiaveis?: number;
}

export function criarApp({
  pool,
  conteudo,
  origemFront,
  pipeline,
  aoCriarCaso = () => {},
  limites: limitesDeUso = limites(),
  proxiesConfiaveis = 0,
}: Dependencias): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', proxiesConfiaveis);
  app.use(cors(origemFront));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/v1', rotasSaude(pool, conteudo, pipeline));
  app.use('/api/v1', rotasCasos(new RepositorioCasos(pool), aoCriarCaso, { criar: limitesDeUso.criarCaso, consultar: limitesDeUso.consultar }));
  app.use(
    '/api/v1',
    rotasAssess(conteudo.conteudo, new CalculadoraAssess(conteudo.conteudo), new RepositorioAvaliacoes(pool), {
      criar: limitesDeUso.criarAssess,
      consultar: limitesDeUso.consultar,
    }),
  );
  app.use(rotaNaoEncontrada);
  app.use(tratarErros);
  return app;
}

function cors(origem: string | null): RequestHandler {
  return (req, res, next) => {
    if (origem && req.headers.origin === origem) {
      res.setHeader('Access-Control-Allow-Origin', origem);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  };
}
