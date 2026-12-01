import express, { type RequestHandler } from 'express';
import type { Pool } from './banco/pool.js';
import type { ConteudoCarregado } from './conteudo/carregar.js';
import { rotaNaoEncontrada, tratarErros } from './erros.js';
import { rotasSaude } from './rotas/saude.js';

export interface Dependencias {
  pool: Pool;
  conteudo: ConteudoCarregado;
  origemFront: string | null;
}

export function criarApp({ pool, conteudo, origemFront }: Dependencias): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors(origemFront));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/v1', rotasSaude(pool, conteudo));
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
