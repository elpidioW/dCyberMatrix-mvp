import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import type { Pool } from '../src/banco/pool.js';
import { conteudoReal } from './apoio.js';

const poolFalso = (bancoNoAr: boolean) =>
  ({ query: async () => (bancoNoAr ? { rows: [] } : Promise.reject(new Error('sem conexão'))) }) as unknown as Pool;

const app = async (bancoNoAr = true, origemFront: string | null = 'http://localhost:5173') =>
  criarApp({ pool: poolFalso(bancoNoAr), conteudo: await conteudoReal(), origemFront, pipeline: null });

describe('app', () => {
  it('GET /api/v1/saude responde ok com as versões do conteúdo', async () => {
    const res = await request(await app()).get('/api/v1/saude');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      banco: 'ok',
      pipeline: 'nao_configurada',
      versoes_conteudo: { taxonomia: '1.0.0', regra_score: '1.0.0', catalogo: '1.0.0', normas: '1.0.0', questionario: '1.0.0', limites: '1.0.0' },
    });
  });

  it('GET /api/v1/saude responde 503 sem banco', async () => {
    const res = await request(await app(false)).get('/api/v1/saude');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degradado', banco: 'erro' });
  });

  it('rota inexistente devolve o erro no formato da API', async () => {
    const res = await request(await app()).get('/api/v1/nada');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ erro: { codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.', detalhes: null } });
  });

  it('JSON malformado devolve entrada_invalida', async () => {
    const res = await request(await app()).post('/api/v1/saude').set('Content-Type', 'application/json').send('{"a":');
    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe('entrada_invalida');
  });

  it('libera CORS só para a origem do front', async () => {
    const liberada = await request(await app()).get('/api/v1/saude').set('Origin', 'http://localhost:5173');
    expect(liberada.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const outra = await request(await app()).get('/api/v1/saude').set('Origin', 'http://malicioso.example');
    expect(outra.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('não expõe o framework', async () => {
    const res = await request(await app()).get('/api/v1/saude');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
