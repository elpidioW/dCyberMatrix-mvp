import { randomInt } from 'node:crypto';
import { anoEmBrasilia } from '../datas.js';

const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LEITURA_CROCKFORD: Record<string, string> = { O: '0', I: '1', L: '1' };

export type Prefixo = 'DCM' | 'AVA';

export function gerarCodigo(prefixo: Prefixo, agora = new Date()): string {
  const bloco = () => Array.from({ length: 4 }, () => ALFABETO[randomInt(32)]).join('');
  return `${prefixo}-${anoEmBrasilia(agora)}-${bloco()}-${bloco()}`;
}

export function normalizarCodigo(entrada: string, prefixo: Prefixo): string | null {
  if (entrada.length > 40) return null;
  const limpo = entrada.toUpperCase().replace(/[\s-]/g, '');
  const m = new RegExp(`^${prefixo}(\\d{4})([0-9A-Z]{8})$`).exec(limpo);
  if (!m) return null;
  const aleatorio = [...m[2]!].map((c) => LEITURA_CROCKFORD[c] ?? c).join('');
  if (![...aleatorio].every((c) => ALFABETO.includes(c))) return null;
  return `${prefixo}-${m[1]}-${aleatorio.slice(0, 4)}-${aleatorio.slice(4)}`;
}
