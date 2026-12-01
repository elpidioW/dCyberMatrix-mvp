import { describe, expect, it } from 'vitest';
import { arredondaCentesimo, arredondaInteiro, decimal, EntradaInvalida, texto, textoDuasCasas } from '../src/regras/decimal.js';

describe('decimal', () => {
  it('aceita só texto', () => {
    expect(decimal('1.15').toString()).toBe('1.15');
    expect(() => decimal(1.15)).toThrow(EntradaInvalida);
    expect(() => decimal('1,15')).toThrow(EntradaInvalida);
    expect(() => decimal('1e2')).toThrow(EntradaInvalida);
  });

  it('arredonda meio para cima, não para o par', () => {
    expect(arredondaInteiro(decimal('62.5')).toString()).toBe('63');
    expect(arredondaInteiro(decimal('63.5')).toString()).toBe('64');
    expect(arredondaCentesimo(decimal('0.915')).toString()).toBe('0.92');
    expect(arredondaCentesimo(decimal('1.045')).toString()).toBe('1.05');
  });

  it('1,15 − 0,25 × 0,94 dá 0,915 exato', () => {
    const M = decimal('1.15').minus(decimal('0.25').times(decimal('0.94')));
    expect(M.toString()).toBe('0.915');
    expect(textoDuasCasas(M)).toBe('0.92');
  });

  it('formata como a referência em Python', () => {
    expect(texto(decimal('27.50'))).toBe('27.5');
    expect(texto(decimal('70.00'))).toBe('70');
    expect(texto(decimal('0.000'))).toBe('0');
    expect(textoDuasCasas(decimal('1'))).toBe('1.00');
    expect(textoDuasCasas(decimal('0.9'))).toBe('0.90');
  });
});
