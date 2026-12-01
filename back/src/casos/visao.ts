import type { AcaoCartao, Cartao } from '../cartao/tipos.js';
import { isoBrasilia } from '../datas.js';
import type { AcaoDoCaso, Caso, Evento } from './repositorio.js';

function comMarcacoes(cartao: Cartao, acoes: Map<string, AcaoDoCaso>): Cartao {
  let feitas = 0;
  let total = 0;
  const plano = cartao.plano.map((h) => ({
    ...h,
    acoes: h.acoes.map((a): AcaoCartao => {
      const marcada = acoes.get(a.catalogo_id);
      total += 1;
      if (marcada?.feita) feitas += 1;
      return {
        ...a,
        feita: marcada?.feita ?? false,
        feita_em: marcada?.feita_em ? isoBrasilia(marcada.feita_em) : null,
        nota: marcada?.nota ?? null,
      };
    }),
  }));
  return { ...cartao, plano, progresso: { feitas, total } };
}

export function cartaoDoCaso(caso: Caso & { cartao: Cartao }, acoes: Map<string, AcaoDoCaso>): Cartao {
  return comMarcacoes(caso.cartao, acoes);
}

export function andamentoDoCaso(caso: Caso, acoes: Map<string, AcaoDoCaso>, eventos: Evento[], posicaoFila: number | null) {
  const linha = eventos.map((e) => ({
    evento: e.evento,
    em: isoBrasilia(e.em),
    ...(e.catalogo_id ? { catalogo_id: e.catalogo_id } : {}),
  }));
  const base = {
    protocolo: caso.protocolo,
    estado: caso.estado,
    criado_em: isoBrasilia(caso.criado_em),
    atualizado_em: isoBrasilia(caso.atualizado_em),
    posicao_fila: caso.estado === 'na_fila' ? posicaoFila : null,
  };
  if (caso.estado !== 'concluido' || !caso.cartao) {
    return { ...base, resumo: null, proximo_prazo: null, progresso: { feitas: 0, total: 0 }, linha_do_tempo: linha, plano: [] };
  }

  const cartao = comMarcacoes(caso.cartao, acoes);
  const todas = cartao.plano.flatMap((h) => h.acoes);
  const facaAgora = todas.find((a) => a.catalogo_id === cartao.faca_agora.catalogo_id);
  const pendente = cartao.plano.find((h) => h.prazo_ate && h.acoes.some((a) => !a.feita));
  return {
    ...base,
    resumo: {
      titulo: cartao.titulo,
      estado_cartao: cartao.estado,
      familia: cartao.classificacao?.familia.codigo ?? null,
      score: cartao.score?.valor ?? null,
      faixa: cartao.score?.faixa.id ?? null,
      faca_agora: facaAgora
        ? { catalogo_id: facaAgora.catalogo_id, texto: facaAgora.texto, prazo_ate: cartao.faca_agora.prazo_ate }
        : null,
    },
    proximo_prazo: pendente?.prazo_ate
      ? { horizonte: pendente.horizonte, prazo_ate: pendente.prazo_ate, pendentes: pendente.acoes.filter((a) => !a.feita).length }
      : null,
    progresso: cartao.progresso,
    linha_do_tempo: linha,
    plano: cartao.plano.map((h) => ({
      horizonte: h.horizonte,
      nome: h.nome,
      prazo_ate: h.prazo_ate,
      feitas: h.acoes.filter((a) => a.feita).length,
      total: h.acoes.length,
      acoes: h.acoes.map(({ catalogo_id, texto, feita, feita_em, nota }) => ({ catalogo_id, texto, feita, feita_em, nota })),
    })),
  };
}
