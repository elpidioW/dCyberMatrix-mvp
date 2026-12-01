import { Decimal as DecimalBase } from 'decimal.js';

const MESMO_CONTEXTO_DA_REFERENCIA_EM_PYTHON = { precision: 28, rounding: DecimalBase.ROUND_HALF_EVEN };
const SEM_NOTACAO_CIENTIFICA = { toExpNeg: -30, toExpPos: 30 };

export const Decimal = DecimalBase.clone({ ...MESMO_CONTEXTO_DA_REFERENCIA_EM_PYTHON, ...SEM_NOTACAO_CIENTIFICA });
export type Decimal = InstanceType<typeof Decimal>;

export class EntradaInvalida extends Error {
  override name = 'EntradaInvalida';
}

const FORMATO_DECIMAL = /^-?\d+(\.\d+)?$/;

export function decimal(valor: unknown): Decimal {
  if (valor instanceof Decimal) return valor;
  if (typeof valor !== 'string' || !FORMATO_DECIMAL.test(valor)) {
    throw new EntradaInvalida(`decimal deve vir como texto (ex.: "1.15"), recebido: ${JSON.stringify(valor)}`);
  }
  return new Decimal(valor);
}

export function arredondaInteiro(valor: Decimal): Decimal {
  return valor.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export function arredondaCentesimo(valor: Decimal): Decimal {
  return valor.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function texto(valor: Decimal): string {
  return valor.isZero() ? '0' : valor.toString();
}

export function textoDuasCasas(valor: Decimal): string {
  const [inteira, fracao = ''] = arredondaCentesimo(valor).toString().split('.');
  return `${inteira}.${fracao.padEnd(2, '0')}`;
}
