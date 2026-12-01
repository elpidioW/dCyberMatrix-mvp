import { describe, expect, it } from 'vitest';
import type { RegraScoreDoc } from '../src/conteudo/tipos.js';
import { calcularScore, regraScore, type Fatores } from '../src/regras/score.js';
import { lerJson } from './apoio.js';

interface Relato {
  id: string;
  rotulos: { estado: string; familia: string | null; fatores: Fatores | null; M: string | null; condicoes_piso: string[] };
  esperado: { score: number; faixa: string; bruto: string; piso_efetivo: string | null; teto_familia_aplicado: boolean; faixa_aceita: [number, number] } | null;
}

const regra = regraScore(lerJson<RegraScoreDoc>('conteudo/score/regra-score.json'));
const { relatos } = lerJson<{ relatos: Relato[] }>('conteudo/conjunto-ouro/relatos.json');
const classificados = relatos.filter((r) => r.rotulos.estado === 'classificado');

describe('conjunto-ouro: score dos rótulos', () => {
  it.each(classificados.map((r) => [r.id, r] as const))('%s', (_id, relato) => {
    const { familia, fatores, M, condicoes_piso } = relato.rotulos;
    const resultado = calcularScore(regra, { familia: familia!, fatores: fatores!, M: M!, condicoes: condicoes_piso });
    const esperado = relato.esperado!;
    expect(resultado).toMatchObject({
      final: esperado.score,
      faixa: esperado.faixa,
      bruto: esperado.bruto,
      piso_efetivo: esperado.piso_efetivo,
      teto_familia_aplicado: esperado.teto_familia_aplicado,
    });
    expect(resultado.final).toBeGreaterThanOrEqual(esperado.faixa_aceita[0]);
    expect(resultado.final).toBeLessThanOrEqual(esperado.faixa_aceita[1]);
  });

  it('inconclusivos não têm score esperado', () => {
    for (const relato of relatos.filter((r) => r.rotulos.estado === 'inconclusivo')) {
      expect(relato.esperado).toBeNull();
      expect(relato.rotulos.fatores).toBeNull();
    }
  });
});
