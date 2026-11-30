import { Router } from 'express';
import type { Pool } from '../banco/pool.js';
import { versoesConteudo, type ConteudoCarregado } from '../conteudo/carregar.js';

export function rotasSaude(pool: Pool, conteudo: ConteudoCarregado): Router {
  const versoes = versoesConteudo(conteudo);
  return Router().get('/saude', async (_req, res) => {
    const banco = await pool.query('SELECT 1').then(() => 'ok' as const, () => 'erro' as const);
    res.status(banco === 'ok' ? 200 : 503).json({
      status: banco === 'ok' ? 'ok' : 'degradado',
      banco,
      pipeline: 'nao_configurada',
      versoes_conteudo: versoes,
    });
  });
}
