import { readdirSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { lerJson, RAIZ } from './apoio.js';

const contrato = lerJson<Record<string, unknown>>('docs/contrato-cartao.json');
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats.default(ajv);
ajv.addSchema(contrato);
const validador = (definicao: string) => {
  const validar = ajv.getSchema(`${contrato.$id as string}#/$defs/${definicao}`);
  if (!validar) throw new Error(`definição ${definicao} não encontrada`);
  return validar;
};

const EXEMPLOS: Record<string, string> = {
  'cartao-': 'CartaoIncidente',
};

describe('contrato do cartão', () => {
  const arquivos = readdirSync(`${RAIZ}docs/exemplos`).filter((a) => Object.keys(EXEMPLOS).some((p) => a.startsWith(p)));

  it('há exemplos de cada definição', () => {
    for (const prefixo of Object.keys(EXEMPLOS)) expect(arquivos.some((a) => a.startsWith(prefixo))).toBe(true);
  });

  it.each(arquivos)('docs/exemplos/%s passa no schema', (arquivo) => {
    const definicao = Object.entries(EXEMPLOS).find(([prefixo]) => arquivo.startsWith(prefixo))![1];
    const validar = validador(definicao);
    expect(validar(lerJson(`docs/exemplos/${arquivo}`)), JSON.stringify(validar.errors)).toBe(true);
  });

  it.each([
    ['inconclusivo com score', (c: any) => { c.score = { valor: 10 }; }],
    ['inconclusivo com norma', (c: any) => { c.enquadramento = [{ norma_id: 'LGPD-ART46', titulo: 'x', situacao: 'aplica_se' }]; }],
    ['protocolo sequencial', (c: any) => { c.protocolo = 'DCM-2026-000123'; }],
    ['situação de norma fora da lista', (c: any) => { c.estado = 'classificado'; c.enquadramento = [{ norma_id: 'LGPD-ART46', titulo: 'x', situacao: 'pode_se_aplicar' }]; }],
    ['campo desconhecido', (c: any) => { c.extra = 1; }],
  ])('o cartão recusa %s', (_nome, defeito) => {
    const cartao = lerJson<any>('docs/exemplos/cartao-R28-inconclusivo.json');
    defeito(cartao);
    expect(validador('CartaoIncidente')(cartao)).toBe(false);
  });
});
