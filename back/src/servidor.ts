import { criarApp } from './app.js';
import { migrar } from './banco/migrar.js';
import { criarPool } from './banco/pool.js';
import { lerConfig } from './config.js';
import { carregarConteudo } from './conteudo/carregar.js';
import { semear } from './conteudo/semear.js';

const config = lerConfig();
const conteudo = await carregarConteudo(config.conteudoDir);
for (const aviso of conteudo.avisos) console.warn(`aviso: ${aviso}`);

const pool = criarPool(config.databaseUrl);
const migracoes = await migrar(pool, config.migracoesDir);
if (migracoes.length > 0) console.log(`migrações aplicadas: ${migracoes.join(', ')}`);
if (config.semearNaInicializacao) {
  const { alterados } = await semear(pool, conteudo);
  if (alterados.length > 0) console.log(`conteúdo carregado: ${alterados.join(', ')}`);
}

const servidor = criarApp({ pool, conteudo, origemFront: config.origemFront }).listen(config.porta, () => {
  console.log(`back ouvindo na porta ${config.porta}`);
});

const encerrar = () => {
  servidor.close(() => void pool.end().then(() => process.exit(0)));
};
process.on('SIGTERM', encerrar);
process.on('SIGINT', encerrar);
