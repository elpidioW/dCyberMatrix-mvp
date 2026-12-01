import { beforeAll, describe, expect, it } from 'vitest';
import { CalculadoraAssess, type Avaliacao } from '../src/assess/resultado.js';
import type { RespostaAssess } from '../src/conteudo/tipos.js';
import { EntradaInvalida } from '../src/regras/decimal.js';
import { conteudoReal, lerJson } from './apoio.js';

const exemplo = lerJson<Record<string, any>>('docs/exemplos/assess-resultado.json');
const respostasDoExemplo: Record<string, RespostaAssess> = {
  ...Object.fromEntries((exemplo.lacunas as { pergunta_id: string; resposta: RespostaAssess }[]).map((l) => [l.pergunta_id, l.resposta])),
  Q05: 3, Q08: 3, Q11: 3, Q12: 3, Q14: 3,
};
const avaliacaoDoExemplo: Avaliacao = {
  codigo: exemplo.codigo,
  perfil: 'empresa',
  camadas: [1, 2],
  respostas: respostasDoExemplo,
  versao_questionario: '1.0.0',
  criado_em: new Date('2026-11-25T15:10:00-03:00'),
  atualizado_em: new Date('2026-11-25T15:19:00-03:00'),
};

let calculadora: CalculadoraAssess;
beforeAll(async () => {
  calculadora = new CalculadoraAssess((await conteudoReal()).conteudo);
});

describe('resultado do Assess', () => {
  it('reproduz docs/exemplos/assess-resultado.json (m = 0,415 → 0,42; M = 1,05)', () => {
    expect(calculadora.calcular(avaliacaoDoExemplo)).toEqual(exemplo);
  });

  it('camada 2 só é liberada com m da triagem ≥ 0,40', () => {
    const triagem = (nivel: RespostaAssess) => ({
      camadas: [1],
      respostas: Object.fromEntries(calculadora.apresentadas([1]).map((id) => [id, nivel])),
    });
    expect(calculadora.camada2Liberada(triagem(1))).toBe(false);
    expect(calculadora.camada2Liberada(triagem(2))).toBe(true);
  });

  it('com menos de 80% respondido, M fica 1,00', () => {
    const resultado = calculadora.calcular({ ...avaliacaoDoExemplo, camadas: [1], respostas: { Q01: 4 } });
    expect(resultado).toMatchObject({ motivo: 'cobertura_insuficiente', M_base: '1.00' });
    expect(Object.values(resultado.M_por_familia).every((M) => M === '1.00')).toBe(true);
  });

  it('recusa resposta de pergunta da camada 2 sem a camada apresentada', () => {
    expect(() => calculadora.calcular({ ...avaliacaoDoExemplo, camadas: [1] })).toThrow(EntradaInvalida);
  });

  it('o formulário do caso conta a idade a partir da última atualização', () => {
    const daqui181 = new Date(avaliacaoDoExemplo.atualizado_em.getTime() + 181 * 86_400_000);
    expect(calculadora.formulario(avaliacaoDoExemplo, daqui181).idade_dias).toBe(181);
  });
});
