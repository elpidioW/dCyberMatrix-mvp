import type { MeioPagamento, Norma } from './tipos.js';

export type SituacaoNorma = 'aplica_se' | 'a_conferir';

const TODOS_OS_MEIOS: readonly MeioPagamento[] = ['pix', 'boleto', 'transferencia', 'cartao'];

export function situacaoNorma(norma: Pick<Norma, 'verificar'>): SituacaoNorma {
  return norma.verificar ? 'a_conferir' : 'aplica_se';
}

export function valeParaMeio(
  item: { meios_pagamento?: readonly MeioPagamento[] | null },
  meio: MeioPagamento | 'nao_sei' | undefined,
): boolean {
  const meios = item.meios_pagamento;
  if (!meios || meios.length === 0) return true;
  if (meio === undefined || meio === 'nao_sei') return TODOS_OS_MEIOS.every((m) => meios.includes(m));
  return meios.includes(meio);
}
