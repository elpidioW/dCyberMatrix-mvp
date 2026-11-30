import { describe, expect, it } from 'vitest';
import type { Pergunta, QuestionarioDoc, RegraScoreDoc } from '../src/conteudo/tipos.js';
import { EntradaInvalida } from '../src/regras/decimal.js';
import { calcularM, regraM, type Formulario } from '../src/regras/fator-m.js';
import { lerJson } from './apoio.js';

interface CasoM {
  id: string;
  entrada: { familia: string; formulario: Formulario | null };
  esperado: Record<string, unknown>;
  valor_da_fonte?: { m?: string | null; M: string } | null;
}

const regra = regraM(lerJson<RegraScoreDoc>('conteudo/score/regra-score.json'));
const { perguntas } = lerJson<QuestionarioDoc>('conteudo/assess/questionario.json');
const { casos_m: casos } = lerJson<{ casos_m: CasoM[] }>('conteudo/score/casos-teste.json');
const tudo = (nivel: Formulario['respostas'][string]): Formulario => ({
  idade_dias: 0,
  respostas: Object.fromEntries(perguntas.map((q) => [q.id, nivel])),
});

describe('fator M', () => {
  it('tem casos de teste para rodar', () => {
    expect(casos.length).toBeGreaterThanOrEqual(19);
  });

  it.each(casos.map((c) => [c.id, c] as const))('%s reproduz o esperado', (_id, caso) => {
    expect(calcularM(regra, perguntas, caso.entrada.formulario, caso.entrada.familia)).toEqual(caso.esperado);
  });

  it.each(casos.filter((c) => c.valor_da_fonte).map((c) => [c.id, c] as const))('%s bate com o valor publicado', (_id, caso) => {
    const resultado = calcularM(regra, perguntas, caso.entrada.formulario, caso.entrada.familia);
    expect(resultado.M).toBe(caso.valor_da_fonte?.M);
    if (caso.valor_da_fonte?.m) expect(resultado.m).toBe(caso.valor_da_fonte.m);
  });

  it('formulário com 180 dias vale; com 181 vence', () => {
    expect(calcularM(regra, perguntas, { ...tudo(4), idade_dias: 180 }, 'F1').motivo).toBe('calculado');
    expect(calcularM(regra, perguntas, { ...tudo(4), idade_dias: 181 }, 'F1').motivo).toBe('vencido');
  });

  it('piso de 1,05 só nas famílias ligadas à pergunta crítica', () => {
    const formulario = { idade_dias: 0, respostas: { ...tudo(4).respostas, Q23: 'nao_sei' as const } };
    expect(calcularM(regra, perguntas, formulario, 'F2')).toMatchObject({ M: '1.05', piso_aplicado_por: ['Q23'] });
    expect(calcularM(regra, perguntas, formulario, 'F1')).toMatchObject({ piso_aplicado_por: [] });
    expect(calcularM(regra, perguntas, formulario, 'F1').M).not.toBe('1.05');
  });

  it('não arredonda m antes de calcular M (m = 78/125 = 0,624)', () => {
    const sinteticas = [
      { id: 'Q01', funcao: 'PR', peso: 78, critica: false, familias: [] },
      { id: 'Q02', funcao: 'PR', peso: 47, critica: false, familias: [] },
    ] as unknown as Pergunta[];
    const resultado = calcularM(regra, sinteticas, { idade_dias: 0, respostas: { Q01: 4, Q02: 0 } }, 'F1');
    expect(resultado).toMatchObject({ m: '0.62', M: '0.99' });
  });

  it('chega a 0,915 exato onde o ponto flutuante daria 0,91499…', () => {
    const sinteticas = [
      { id: 'Q01', funcao: 'RC', peso: 3, critica: false, familias: ['F2'] },
      { id: 'Q02', funcao: 'PR', peso: 47, critica: false, familias: ['F1'] },
    ] as unknown as Pergunta[];
    const resultado = calcularM(regra, sinteticas, { idade_dias: 0, respostas: { Q01: 'nao_sei', Q02: 4 } }, 'F1');
    expect(resultado).toMatchObject({ m: '0.94', M: '0.92' });
  });

  it.each([
    ['pergunta desconhecida', { idade_dias: 0, respostas: { Q99: 4 } }],
    ['nível fora da escala', { idade_dias: 0, respostas: { Q01: 5 } }],
    ['nível fracionário', { idade_dias: 0, respostas: { Q01: 2.5 } }],
    ['resposta em texto livre', { idade_dias: 0, respostas: { Q01: 'sim' } }],
    ['resposta para pergunta não apresentada', { idade_dias: 0, apresentadas: ['Q01'], respostas: { Q02: 4 } }],
  ])('recusa %s', (_nome, formulario) => {
    expect(() => calcularM(regra, perguntas, formulario as Formulario, 'F1')).toThrow(EntradaInvalida);
  });

  it('recusa "Não se aplica" em pergunta que não admite', () => {
    const naoAdmite = perguntas.find((q) => !q.admite_nao_se_aplica);
    expect(naoAdmite).toBeDefined();
    const formulario = { idade_dias: 0, respostas: { [naoAdmite!.id]: 'nao_se_aplica' as const } };
    expect(() => calcularM(regra, perguntas, formulario, 'F1')).toThrow(EntradaInvalida);
  });
});
