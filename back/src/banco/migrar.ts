import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emTransacao, type Pool } from './pool.js';

const TRAVA_MIGRACOES = 7_310_001;

export async function migrar(pool: Pool, diretorio: string): Promise<string[]> {
  const arquivos = (await readdir(diretorio)).filter((nome) => /^\d{3}_[\w-]+\.sql$/.test(nome)).sort();
  return emTransacao(pool, async (cliente) => {
    await cliente.query('SELECT pg_advisory_xact_lock($1)', [TRAVA_MIGRACOES]);
    await cliente.query(`
      CREATE TABLE IF NOT EXISTS migracao (
        nome       text PRIMARY KEY,
        aplicada_em timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await cliente.query<{ nome: string }>('SELECT nome FROM migracao');
    const aplicadas = new Set(rows.map((r) => r.nome));
    const novas = arquivos.filter((nome) => !aplicadas.has(nome));
    for (const nome of novas) {
      await cliente.query(await readFile(join(diretorio, nome), 'utf8'));
      await cliente.query('INSERT INTO migracao (nome) VALUES ($1)', [nome]);
    }
    return novas;
  });
}
