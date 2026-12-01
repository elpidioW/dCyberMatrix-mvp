import type { ErrorRequestHandler, RequestHandler } from 'express';

export class ErroHttp extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
    readonly detalhes: unknown = null,
  ) {
    super(mensagem);
  }
}

export const rotaNaoEncontrada: RequestHandler = () => {
  throw new ErroHttp(404, 'nao_encontrado', 'Rota não encontrada.');
};

export const tratarErros: ErrorRequestHandler = (erro, _req, res, _next) => {
  if (erro instanceof ErroHttp) {
    res.status(erro.status).json({ erro: { codigo: erro.codigo, mensagem: erro.message, detalhes: erro.detalhes } });
    return;
  }
  if (erro?.type === 'entity.parse.failed' || erro?.type === 'entity.too.large') {
    res.status(400).json({ erro: { codigo: 'entrada_invalida', mensagem: 'Corpo da requisição inválido.', detalhes: null } });
    return;
  }
  console.error(erro);
  res.status(500).json({ erro: { codigo: 'erro_interno', mensagem: 'Erro interno.', detalhes: null } });
};
