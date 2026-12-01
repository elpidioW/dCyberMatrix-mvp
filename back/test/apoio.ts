import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { carregarConteudo, type ConteudoCarregado } from '../src/conteudo/carregar.js';
import type { SaidaAnalisar, SaidaRecomendar } from '../src/pipeline/contrato.js';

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

export function validadorDoCartao() {
  const contrato = lerJson<Record<string, unknown>>('docs/contrato-cartao.json');
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats.default(ajv);
  ajv.addSchema(contrato);
  const validar = ajv.getSchema(`${contrato.$id as string}#/$defs/CartaoIncidente`);
  if (!validar) throw new Error('CartaoIncidente ausente do contrato');
  return validar;
}

export interface GravacaoPipeline {
  analisar: SaidaAnalisar;
  recomendar: SaidaRecomendar | null;
}

export function gravacao(id: 'R03' | 'R28'): GravacaoPipeline {
  return lerJson<GravacaoPipeline>(`back/test/fixtures/pipeline-${id}.json`);
}
