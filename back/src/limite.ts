import type { RequestHandler } from 'express';
import { ErroHttp } from './erros.js';

export interface Limite {
  maximo: number;
  janelaMs: number;
}

export function limitarPorIp(nome: string, { maximo, janelaMs }: Limite, agora: () => number = Date.now): RequestHandler {
  const contagens = new Map<string, { inicio: number; total: number }>();
  return (req, res, next) => {
    const instante = agora();
    if (contagens.size > 10_000) {
      for (const [ip, c] of contagens) if (instante - c.inicio >= janelaMs) contagens.delete(ip);
    }
    const chave = `${nome}:${req.ip ?? 'desconhecido'}`;
    const atual = contagens.get(chave);
    const contagem = atual && instante - atual.inicio < janelaMs ? atual : { inicio: instante, total: 0 };
    contagem.total += 1;
    contagens.set(chave, contagem);
    if (contagem.total > maximo) {
      res.setHeader('Retry-After', String(Math.ceil((contagem.inicio + janelaMs - instante) / 1000)));
      next(new ErroHttp(429, 'limite_excedido', 'Muitas solicitações. Tente de novo mais tarde.'));
      return;
    }
    next();
  };
}
