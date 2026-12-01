import { describe, expect, it } from 'vitest';
import { gerarCodigo, normalizarCodigo } from '../src/casos/codigo.js';

describe('protocolo e código do Assess', () => {
  it('gera no formato do contrato, com o ano de Brasília', () => {
    expect(gerarCodigo('DCM', new Date('2027-01-01T02:00:00Z'))).toMatch(/^DCM-2026-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(gerarCodigo('AVA')).toMatch(/^AVA-\d{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });

  it('não repete em mil gerações', () => {
    expect(new Set(Array.from({ length: 1000 }, () => gerarCodigo('DCM'))).size).toBe(1000);
  });

  it.each([
    ['dcm-2026-7k3q-9xhm', 'DCM-2026-7K3Q-9XHM'],
    ['DCM20267K3Q9XHM', 'DCM-2026-7K3Q-9XHM'],
    [' DCM-2026-7K3Q-9XHM ', 'DCM-2026-7K3Q-9XHM'],
    ['DCM-2026-7K3O-9XHL', 'DCM-2026-7K30-9XH1'],
  ])('normaliza %s', (entrada, esperado) => {
    expect(normalizarCodigo(entrada, 'DCM')).toBe(esperado);
  });

  it.each(['DCM-2026-000123', 'DCM-2026-7K3Q-9XHU', 'AVA-2026-7K3Q-9XHM', '', 'DCM-2026-7K3Q-9XHM-1', 'x'.repeat(100)])(
    'recusa %s',
    (entrada) => {
      expect(normalizarCodigo(entrada, 'DCM')).toBeNull();
    },
  );
});
