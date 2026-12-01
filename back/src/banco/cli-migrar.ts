import { lerConfig } from '../config.js';
import { migrar } from './migrar.js';
import { criarPool } from './pool.js';

const config = lerConfig();
const pool = criarPool(config.databaseUrl);
try {
  const aplicadas = await migrar(pool, config.migracoesDir);
  console.log(aplicadas.length > 0 ? `migrações aplicadas: ${aplicadas.join(', ')}` : 'banco já está na última migração');
} finally {
  await pool.end();
}
