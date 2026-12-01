import { FATORES, type Fator, type RegraScoreDoc } from '../conteudo/tipos.js';
import { arredondaInteiro, Decimal, decimal, EntradaInvalida, texto } from './decimal.js';

export type Fatores = Record<Fator, number>;

export interface EntradaScore {
  familia: string;
  fatores: Fatores;
  M: string;
  condicoes?: readonly string[];
}

export interface ResultadoScore {
  soma_ponderada: string;
  bruto: string;
  arredondado: number;
  pisos_acionados: string[];
  piso_efetivo: string | null;
  teto_familia_aplicado: boolean;
  limite_aplicado: boolean;
  final: number;
  faixa: string;
}

export interface RegraScore {
  pesos: Record<Fator, Decimal>;
  escala: Decimal;
  pisos: Map<string, number>;
  tetoFamilia: { familia: string; maximo: number };
  limite: number;
  faixas: { id: string; minimo: number; maximo: number }[];
  ordem: string[];
  mMinimo: Decimal;
  mMaximo: Decimal;
}

export function regraScore(doc: RegraScoreDoc): RegraScore {
  const pesos = Object.fromEntries(doc.fatores.map((f) => [f.id, decimal(f.peso)])) as Record<Fator, Decimal>;
  return {
    pesos,
    escala: decimal(doc.multiplicador_escala),
    pisos: new Map(doc.pisos.map((p) => [p.condicao, p.minimo])),
    tetoFamilia: doc.teto_familia,
    limite: doc.limite_maximo,
    faixas: doc.faixas,
    ordem: doc.ordem_calculo,
    mMinimo: decimal(doc.fator_m.minimo),
    mMaximo: decimal(doc.fator_m.maximo),
  };
}

export function faixaDe(regra: RegraScore, score: number): string {
  const faixa = regra.faixas.find((f) => f.minimo <= score && score <= f.maximo);
  if (!faixa) throw new EntradaInvalida(`score ${score} fora de todas as faixas`);
  return faixa.id;
}

export function calcularScore(regra: RegraScore, entrada: EntradaScore): ResultadoScore {
  validarFatores(entrada.fatores);
  const M = decimal(entrada.M);
  if (M.lessThan(regra.mMinimo) || M.greaterThan(regra.mMaximo)) {
    throw new EntradaInvalida(`M ${entrada.M} fora da faixa ${regra.mMinimo}–${regra.mMaximo}`);
  }
  const condicoes = [...(entrada.condicoes ?? [])];
  const desconhecidas = condicoes.filter((c) => !regra.pisos.has(c));
  if (desconhecidas.length > 0) throw new EntradaInvalida(`condições de piso desconhecidas: ${desconhecidas.join(', ')}`);

  const soma = FATORES.reduce((total, f) => total.plus(regra.pesos[f].times(entrada.fatores[f])), new Decimal(0));
  const bruto = regra.escala.times(soma).times(M);

  let valor = bruto;
  let arredondado: number | undefined;
  let pisoEfetivo: string | null = null;
  let tetoAplicado = false;
  let limiteAplicado = false;

  for (const etapa of regra.ordem) {
    switch (etapa) {
      case 'formula':
        break;
      case 'arredondamento':
        valor = arredondaInteiro(valor);
        arredondado = valor.toNumber();
        break;
      case 'pisos':
        for (const condicao of condicoes) {
          const minimo = regra.pisos.get(condicao) ?? 0;
          if (valor.lessThan(minimo)) {
            valor = new Decimal(minimo);
            pisoEfetivo = condicao;
          }
        }
        break;
      case 'teto_familia':
        if (entrada.familia === regra.tetoFamilia.familia && valor.greaterThan(regra.tetoFamilia.maximo)) {
          valor = new Decimal(regra.tetoFamilia.maximo);
          tetoAplicado = true;
        }
        break;
      case 'limite_maximo':
        if (valor.greaterThan(regra.limite)) {
          valor = new Decimal(regra.limite);
          limiteAplicado = true;
        }
        break;
      default:
        throw new EntradaInvalida(`etapa de cálculo desconhecida: ${etapa}`);
    }
  }
  if (arredondado === undefined || !valor.isInteger()) {
    throw new EntradaInvalida('a ordem de cálculo precisa incluir o arredondamento');
  }

  const final = valor.toNumber();
  return {
    soma_ponderada: texto(soma),
    bruto: texto(bruto),
    arredondado,
    pisos_acionados: [...condicoes].sort(),
    piso_efetivo: pisoEfetivo,
    teto_familia_aplicado: tetoAplicado,
    limite_aplicado: limiteAplicado,
    final,
    faixa: faixaDe(regra, final),
  };
}

function validarFatores(fatores: Fatores): void {
  const chaves = Object.keys(fatores).sort();
  if (chaves.join() !== [...FATORES].sort().join()) {
    throw new EntradaInvalida(`fatores devem ser exatamente ${FATORES.join(', ')}: ${chaves.join(', ')}`);
  }
  for (const f of FATORES) {
    const valor: unknown = fatores[f];
    if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 0 || valor > 4) {
      throw new EntradaInvalida(`fator ${f} deve ser inteiro de 0 a 4: ${JSON.stringify(valor)}`);
    }
  }
}

export function pontosDoFator(regra: RegraScore, fator: Fator, nivel: number): string {
  const pontos = regra.pesos[fator].times(nivel).times(regra.escala);
  return pontos.isInteger() ? `${pontos.toString()}.0` : pontos.toString();
}

export function abaixoDoLimiar(confianca: string, limiar: string): boolean {
  return decimal(confianca).lessThan(decimal(limiar));
}
