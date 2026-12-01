import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { carregarConteudo, type ConteudoCarregado } from '../src/conteudo/carregar.js';

export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
export const CONTEUDO_DIR = `${RAIZ}conteudo`;

export function lerJson<T>(caminhoRelativoARaiz: string): T {
  return JSON.parse(readFileSync(`${RAIZ}${caminhoRelativoARaiz}`, 'utf8')) as T;
}

let cache: Promise<ConteudoCarregado> | undefined;
export function conteudoReal(): Promise<ConteudoCarregado> {
  cache ??= carregarConteudo(CONTEUDO_DIR);
  return cache;
}
