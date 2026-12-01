import { Router } from 'express';
import type { Pool } from '../banco/pool.js';
import { versoesConteudo, type ConteudoCarregado } from '../conteudo/carregar.js';
import type { Pipeline } from '../pipeline/tipos.js';

export function rotasSaude(pool: Pool, conteudo: ConteudoCarregado, pipeline: Pipeline | null): Router {
  const versoes = versoesConteudo(conteudo);
  return Router().get('/saude', async (_req, res) => {
    const [banco, situacaoPipeline] = await Promise.all([
      pool.query('SELECT 1').then(() => 'ok' as const, () => 'erro' as const),
      pipeline ? pipeline.saude() : Promise.resolve('nao_configurada' as const),
    ]);
    res.status(banco === 'ok' ? 200 : 503).json({
      status: banco === 'ok' ? 'ok' : 'degradado',
      banco,
      pipeline: situacaoPipeline,
      versoes_conteudo: versoes,
    });
  });
}
