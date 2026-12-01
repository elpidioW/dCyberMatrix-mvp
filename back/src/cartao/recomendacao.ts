import type { MeioPagamento } from '../conteudo/tipos.js';
import type { SaidaRecomendar } from '../pipeline/contrato.js';
import { HORIZONTES_PLANO, type Classificado, type HorizontePlano, type MontadorDePlano, type PlanoMontado, type RespostasChat } from './plano.js';

export function planoDaPipeline(
  montador: MontadorDePlano,
  recomendacao: SaidaRecomendar,
  c: Classificado,
  respostas: RespostasChat,
  meio: MeioPagamento | 'nao_sei' | undefined,
): PlanoMontado | null {
  const playbook = recomendacao.playbook === null ? null : montador.playbook(recomendacao.playbook);
  if (playbook === undefined) return null;
  const variante = recomendacao.variante;
  if (variante !== null && !playbook?.variantes?.some((v) => v.id === variante)) return null;

  const candidatas = recomendacao.acoes
    .filter((a): a is typeof a & { horizonte: HorizontePlano } => (HORIZONTES_PLANO as readonly string[]).includes(a.horizonte));
  const acoes = montador.filtrar(candidatas, respostas, meio);
  if (acoes.length === 0) return null;

  const prevencao = [...new Set(recomendacao.acoes.map((a) => a.catalogo_id))]
    .filter((id) => montador.acao(id)?.tipo === 'prevencao');
  const naoFaca = recomendacao.nao_faca.map((n) => n.catalogo_id).filter((id) => montador.acao(id)?.tipo === 'nao_faca');
  const local = montador.classificado(c, respostas, meio);

  return {
    origem: 'pipeline',
    playbook,
    variante,
    acoes,
    prevencao,
    nao_faca: naoFaca.length > 0 ? naoFaca : local.nao_faca,
    encaminhamentos: playbook ? local.encaminhamentos : [],
    enquadramento: recomendacao.enquadramento.flatMap((e) => {
      const norma = montador.norma(e.norma_id);
      if (!norma) return [];
      return [{ norma_id: e.norma_id, situacao: e.selo === 'aplica_se' && !norma.verificar ? 'aplica_se' : 'a_conferir' }];
    }),
    limites: playbook?.limites ?? montador.limitesPadrao(),
  };
}
