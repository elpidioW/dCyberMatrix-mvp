import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrar } from '../src/banco/migrar.js';
import { criarPool, type Pool } from '../src/banco/pool.js';
import type { ConteudoCarregado } from '../src/conteudo/carregar.js';
import { semear } from '../src/conteudo/semear.js';
import { conteudoReal } from './apoio.js';

const databaseUrl = process.env.DATABASE_URL_TESTE;
if (databaseUrl && !/_teste(\?|$)/.test(databaseUrl)) {
  throw new Error('DATABASE_URL_TESTE precisa apontar para um banco cujo nome termina em _teste: o teste apaga o schema');
}
const MIGRACOES = new URL('../migracoes', import.meta.url).pathname;

describe.skipIf(!databaseUrl)('banco (DATABASE_URL_TESTE)', () => {
  let pool: Pool;
  let carregado: ConteudoCarregado;

  beforeAll(async () => {
    pool = criarPool(databaseUrl!);
    carregado = await conteudoReal();
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('aplica as migrações uma vez só', async () => {
    expect(await migrar(pool, MIGRACOES)).toEqual(['001_conteudo.sql', '002_casos.sql']);
    expect(await migrar(pool, MIGRACOES)).toEqual([]);
  });

  it('carrega todo o conteúdo', async () => {
    const { conteudo } = carregado;
    const { alterados, linhas } = await semear(pool, carregado);
    expect(alterados).toHaveLength(6);
    expect(linhas).toEqual({
      familia: conteudo.taxonomia.familias.length,
      norma: conteudo.normas.normas.length,
      playbook: conteudo.catalogo.playbooks.length,
      acao: conteudo.catalogo.acoes.length,
      pergunta: conteudo.questionario.perguntas.length,
    });
  });

  it('não regrava o que não mudou', async () => {
    const antes = await pool.query('SELECT arquivo, carregado_em FROM conteudo_arquivo ORDER BY arquivo');
    expect((await semear(pool, carregado)).alterados).toEqual([]);
    const depois = await pool.query('SELECT arquivo, carregado_em FROM conteudo_arquivo ORDER BY arquivo');
    expect(depois.rows).toEqual(antes.rows);
  });

  it('guarda os decimais como texto', async () => {
    const { rows } = await pool.query(`
      SELECT documento->'fatores'->0->'peso' AS peso, jsonb_typeof(documento->'fatores'->0->'peso') AS tipo
        FROM conteudo_arquivo WHERE arquivo = 'score/regra-score.json'`);
    expect(rows[0]).toEqual({ peso: '0.30', tipo: 'string' });
  });

  it('guarda os campos que o back consulta', async () => {
    const med = await pool.query(`SELECT meios_pagamento, verificar, horizonte FROM acao WHERE catalogo_id = 'PIX-C02'`);
    expect(med.rows[0]).toEqual({ meios_pagamento: ['pix'], verificar: true, horizonte: 'contingencia' });
    const norma = await pool.query(`SELECT verificar, registro_id FROM norma WHERE id = 'LGPD-ART46'`);
    expect(norma.rows[0]).toEqual({ verificar: false, registro_id: null });
    const pergunta = await pool.query(`SELECT camada, funcao, peso, critica, familias FROM pergunta WHERE id = 'Q09'`);
    expect(pergunta.rows[0]).toEqual({ camada: 1, funcao: 'PR', peso: 3, critica: true, familias: ['F1', 'F3', 'F7'] });
  });

  it('atualiza o que mudou e apaga o que saiu do conteúdo', async () => {
    const alterado = structuredClone(carregado);
    const acoes = alterado.conteudo.catalogo.acoes;
    acoes.find((a) => a.catalogo_id === 'PIX-C01')!.texto = 'Texto novo.';
    alterado.conteudo.catalogo.acoes = acoes.filter((a) => a.catalogo_id !== 'GER-06');
    alterado.arquivos.catalogo = { ...alterado.arquivos.catalogo, sha256: 'f'.repeat(64) };

    const { alterados, linhas } = await semear(pool, alterado);
    expect(alterados).toEqual(['playbooks/catalogo.json']);
    expect(linhas.acao).toBe(carregado.conteudo.catalogo.acoes.length - 1);
    const { rows } = await pool.query(`SELECT texto FROM acao WHERE catalogo_id = 'PIX-C01'`);
    expect(rows[0].texto).toBe('Texto novo.');

    await semear(pool, carregado);
    const volta = await pool.query(`SELECT count(*)::int AS n FROM acao`);
    expect(volta.rows[0].n).toBe(carregado.conteudo.catalogo.acoes.length);
  });

  it('duas cargas ao mesmo tempo não se atrapalham', async () => {
    const resultados = await Promise.all([semear(pool, carregado), semear(pool, carregado)]);
    expect(resultados.map((r) => r.linhas)).toEqual([resultados[0]!.linhas, resultados[0]!.linhas]);
  });
});
