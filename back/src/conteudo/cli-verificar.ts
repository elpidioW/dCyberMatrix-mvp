import { fileURLToPath } from 'node:url';
import { carregarConteudo, ConteudoInvalido } from './carregar.js';

const diretorio = process.argv[2] ?? process.env.CONTEUDO_DIR ?? fileURLToPath(new URL('../../../conteudo', import.meta.url));
try {
  const { arquivos, avisos } = await carregarConteudo(diretorio);
  for (const { arquivo, versao } of Object.values(arquivos)) console.log(`ok  ${arquivo} ${versao}`);
  for (const aviso of avisos) console.warn(`aviso: ${aviso}`);
} catch (erro) {
  if (!(erro instanceof ConteudoInvalido)) throw erro;
  console.error(erro.message);
  process.exitCode = 1;
}
