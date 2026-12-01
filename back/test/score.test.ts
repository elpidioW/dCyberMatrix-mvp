import { describe, expect, it } from 'vitest';
import type { RegraScoreDoc } from '../src/conteudo/tipos.js';
import { EntradaInvalida } from '../src/regras/decimal.js';
import { calcularScore, regraScore, type EntradaScore } from '../src/regras/score.js';
import { lerJson } from './apoio.js';

interface CasoScore {
  id: string;
  entrada: { familia: string; fatores: EntradaScore['fatores']; M: string; condicoes: string[] };
  esperado: Record<string, unknown>;
  valor_da_fonte?: { final: number; faixa: string } | null;
}

const regra = regraScore(lerJson<RegraScoreDoc>('conteudo/score/regra-score.json'));
const { casos_score: casos } = lerJson<{ casos_score: CasoScore[] }>('conteudo/score/casos-teste.json');
const entradaDe = (caso: CasoScore): EntradaScore => ({ ...caso.entrada });
const R03: EntradaScore = { familia: 'F1', fatores: { I: 3, E: 4, D: 1, A: 2, U: 4 }, M: '1.00', condicoes: [] };

describe('motor de score', () => {
  it('tem casos de teste para rodar', () => {
    expect(casos.length).toBeGreaterThanOrEqual(27);
  });

  it.each(casos.map((c) => [c.id, c] as const))('%s reproduz o esperado', (_id, caso) => {
    expect(calcularScore(regra, entradaDe(caso))).toEqual(caso.esperado);
  });

  it.each(casos.filter((c) => c.valor_da_fonte).map((c) => [c.id, c] as const))('%s bate com o valor publicado', (_id, caso) => {
    const resultado = calcularScore(regra, entradaDe(caso));
    expect({ final: resultado.final, faixa: resultado.faixa }).toEqual(caso.valor_da_fonte);
  });

  it('não depende da ordem das condições de piso para o valor final', () => {
    const condicoes = ['perda_financeira_em_andamento', 'ransomware_ativo', 'vazamento_sensivel_confirmado'];
    const ida = calcularScore(regra, { ...R03, fatores: { I: 0, E: 0, D: 0, A: 0, U: 0 }, condicoes });
    const volta = calcularScore(regra, { ...R03, fatores: { I: 0, E: 0, D: 0, A: 0, U: 0 }, condicoes: [...condicoes].reverse() });
    expect(ida.final).toBe(80);
    expect(volta.final).toBe(80);
  });

  it.each([
    ['fator acima de 4', { ...R03, fatores: { ...R03.fatores, I: 5 } }],
    ['fator negativo', { ...R03, fatores: { ...R03.fatores, U: -1 } }],
    ['fator fracionário', { ...R03, fatores: { ...R03.fatores, D: 1.5 } }],
    ['fator faltando', { ...R03, fatores: { I: 3, E: 4, D: 1, A: 2 } }],
    ['fator a mais', { ...R03, fatores: { ...R03.fatores, X: 1 } }],
    ['M como número', { ...R03, M: 1 }],
    ['M abaixo de 0,90', { ...R03, M: '0.89' }],
    ['M acima de 1,15', { ...R03, M: '1.16' }],
    ['condição desconhecida', { ...R03, condicoes: ['dinheiro_sumiu'] }],
  ])('recusa %s', (_nome, entrada) => {
    expect(() => calcularScore(regra, entrada as EntradaScore)).toThrow(EntradaInvalida);
  });
});
