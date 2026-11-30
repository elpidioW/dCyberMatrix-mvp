import { migrar } from '../banco/migrar.js';
import { criarPool } from '../banco/pool.js';
import { lerConfig } from '../config.js';
import { carregarConteudo } from './carregar.js';
import { semear } from './semear.js';

const config = lerConfig();
const carregado = await carregarConteudo(config.conteudoDir);
for (const aviso of carregado.avisos) console.warn(`aviso: ${aviso}`);
const pool = criarPool(config.databaseUrl);
try {
  await migrar(pool, config.migracoesDir);
  const { alterados, linhas } = await semear(pool, carregado);
  console.log(alterados.length > 0 ? `arquivos carregados: ${alterados.join(', ')}` : 'conteúdo já estava carregado');
  console.log(`linhas: ${JSON.stringify(linhas)}`);
} finally {
  await pool.end();
}
