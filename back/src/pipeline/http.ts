import { conferirAnalise, conferirRecomendacao, VERSAO_CONTRATO_PIPELINE, type EntradaAnalisar, type EntradaRecomendar } from './contrato.js';
import { PipelineIndisponivel, type Pipeline } from './tipos.js';

export interface OpcoesPipelineHttp {
  url: string;
  tempoLimiteMs: number;
  usarRecomendar: boolean;
}

export function criarPipelineHttp({ url, tempoLimiteMs, usarRecomendar }: OpcoesPipelineHttp): Pipeline {
  const base = url.replace(/\/+$/, '');

  async function chamar(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown, tempo = tempoLimiteMs): Promise<unknown> {
    let resposta: Response;
    try {
      resposta = await fetch(`${base}${caminho}`, {
        method: metodo,
        headers: corpo === undefined ? {} : { 'Content-Type': 'application/json' },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        signal: AbortSignal.timeout(tempo),
      });
    } catch (erro) {
      throw new PipelineIndisponivel(`${caminho}: ${(erro as Error).name === 'TimeoutError' ? 'tempo esgotado' : (erro as Error).message}`);
    }
    if (!resposta.ok) throw new PipelineIndisponivel(`${caminho}: HTTP ${resposta.status}`);
    try {
      return await resposta.json();
    } catch {
      throw new PipelineIndisponivel(`${caminho}: resposta não é JSON`);
    }
  }

  return {
    simulada: false,
    async saude() {
      try {
        const corpo = (await chamar('GET', '/v1/saude', undefined, 5_000)) as { contrato?: unknown };
        return corpo.contrato === VERSAO_CONTRATO_PIPELINE ? 'ok' : 'indisponivel';
      } catch {
        return 'indisponivel';
      }
    },
    analisar: async (entrada: EntradaAnalisar) => conferirAnalise(await chamar('POST', '/v1/analisar', entrada)),
    recomendar: usarRecomendar
      ? async (entrada: EntradaRecomendar) => conferirRecomendacao(await chamar('POST', '/v1/recomendar', entrada))
      : null,
  };
}
