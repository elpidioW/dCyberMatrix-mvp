// Peças de tela comuns, com a disposição de design/prototipo/prototipo-v1.html.
import type { Andamento, FaixaId } from './api/tipos';
import { esc, FAIXAS, selo, seloInconclusivo, seloSemAmeaca } from './util';

/** Cabeçalho da página: sobretítulo, título, subtítulo (HTML já escapado) e ações à direita. */
export function cabecalho(sobretitulo: string, titulo: string, sub = '', direita = ''): string {
  return `<div class="head"><div><p class="dc-sobretitulo">${esc(sobretitulo)}</p><h1 tabindex="-1">${esc(titulo)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${
    direita ? `<div class="dc-linha nao-imprimir">${direita}</div>` : ''
  }</div>`;
}

export type Etapa = 'relatar' | 'perguntas' | 'analise' | 'cartao' | 'acompanhamento';

const ETAPAS: [Etapa, string][] = [
  ['relatar', '1 · Relatar'],
  ['perguntas', '2 · Perguntas rápidas'],
  ['analise', '3 · Análise'],
  ['cartao', '4 · Cartão do Incidente'],
  ['acompanhamento', '5 · Acompanhamento'],
];

/**
 * Etapas do relato. As três primeiras acontecem na mesma página (/relatar) e não têm endereço;
 * cartão e acompanhamento viram link quando já existe protocolo.
 */
export function etapas(atual: Etapa, protocolo = ''): string {
  const p = encodeURIComponent(protocolo);
  const itens = ETAPAS.map(([id, rotulo]) => {
    const corrente = id === atual ? ' aria-current="step"' : '';
    if (protocolo && id === 'cartao') return `<a href="/caso/${p}"${corrente}>${rotulo}</a>`;
    if (protocolo && id === 'acompanhamento') return `<a href="/acompanhar/${p}"${corrente}>${rotulo}</a>`;
    return `<span${corrente}>${rotulo}</span>`;
  });
  return `<nav class="etapas" aria-label="Etapas do relato">${itens.join('')}</nav>`;
}

/** Barra de progresso 0–100. */
export function barra(valor: number, tipo?: FaixaId | null): string {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return `<div class="barra${tipo ? ` barra--${tipo}` : ''}" aria-hidden="true"><div style="--v: ${v}"></div></div>`;
}

/** Faixa de cor para um percentual de maturidade (abaixo de 40 pesa mais). */
export function tipoMaturidade(percentual: number): FaixaId {
  return percentual < 40 ? 'alto' : percentual < 70 ? 'moderado' : 'baixo';
}

/** Selo do resumo de um caso (classificado, sem ameaça ou inconclusivo). */
export function seloDoCaso(a: Andamento): string {
  const r = a.resumo;
  if (!r) return '<span class="pill">Em análise</span>';
  if (r.estado_cartao === 'inconclusivo') return seloInconclusivo();
  if (r.estado_cartao === 'sem_ameaca') return seloSemAmeaca();
  return r.faixa ? selo(r.faixa, `${r.score} · ${nomeFaixa(r.faixa)}`) : '';
}

/** "Alto", "Crítico"… (sem o "Risco"). */
export function nomeFaixa(f: FaixaId): string {
  const n = FAIXAS[f].nome.replace('Risco ', '');
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export const ICONE_OK = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" style="display:inline"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
