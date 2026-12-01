// Utilidades: HTML seguro, formatação em pt-BR e memória local (protocolo e código do Assess).
import type { FaixaId, HorizonteId } from './api/tipos';

/** Escapa texto para interpolar em HTML. Todo dado vindo da API ou do usuário passa por aqui. */
export function esc(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FUSO = 'America/Sao_Paulo';

function partes(iso: string): Record<string, string> {
  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return Object.fromEntries(fmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
}

/** "25/11/2026, 14h02" */
export function dataHora(iso: string): string {
  const p = partes(iso);
  return `${p.day}/${p.month}/${p.year}, ${p.hour}h${p.minute}`;
}

/** "25/11, 14h02" */
export function diaHora(iso: string): string {
  const p = partes(iso);
  return `${p.day}/${p.month}, ${p.hour}h${p.minute}`;
}

/** "14h02" */
export function hora(iso: string): string {
  const p = partes(iso);
  return `${p.hour}h${p.minute}`;
}

/** "14h32 de hoje", "14h32 de amanhã" ou "26/11, 14h32" */
export function quando(iso: string): string {
  const alvo = partes(iso);
  const hoje = partes(new Date().toISOString());
  const amanha = partes(new Date(Date.now() + 86400_000).toISOString());
  const mesmoDia = (a: Record<string, string>) => a.day === alvo.day && a.month === alvo.month && a.year === alvo.year;
  if (mesmoDia(hoje)) return `${alvo.hour}h${alvo.minute} de hoje`;
  if (mesmoDia(amanha)) return `${alvo.hour}h${alvo.minute} de amanhã`;
  return diaHora(iso);
}

/** "2026-05-24" → "24/05/2027" sem passar por fuso. */
export function data(isoData: string): string {
  const [a, m, d] = isoData.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** Decimal em texto ("0.30") para exibição ("0,30"). Não converte para Number. */
export function decimal(texto: string): string {
  return texto.replace('.', ',');
}

/** Tempo restante até o prazo: { valor: "4<small>h</small> 22<small>min</small>", vencido } */
export function restante(iso: string): { html: string; vencido: boolean } {
  let min = Math.round((Date.parse(iso) - Date.now()) / 60000);
  const vencido = min < 0;
  min = Math.abs(min);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const html = d > 0 ? `${d}<small>d</small> ${h}<small>h</small>` : h > 0 ? `${h}<small>h</small> ${m}<small>min</small>` : `${m}<small>min</small>`;
  return { html, vencido };
}

export const HORIZONTES: Record<HorizonteId, { rotulo: string; valor: string; unidade: string; fatia: string }> = {
  contingencia: { rotulo: 'Primeiros', valor: '30', unidade: 'min', fatia: '50%' },
  intervencao: { rotulo: 'Até', valor: '24', unidade: 'h', fatia: '25%' },
  depois: { rotulo: 'Até', valor: '72', unidade: 'h', fatia: '10%' },
  prevencao: { rotulo: 'Para não repetir', valor: '30–90', unidade: 'dias', fatia: '0%' },
};

export const FAIXAS: Record<FaixaId, { nome: string; aviso: string; faixaTexto: string }> = {
  // Limites e comportamento de conteudo/score/regra-score.json (faixas).
  baixo: { nome: 'Risco baixo', aviso: 'neutro', faixaTexto: 'Faixa baixa vai de 0 a 29: orientação e prevenção, sem prazo.' },
  moderado: { nome: 'Risco moderado', aviso: 'neutro', faixaTexto: 'Faixa moderada vai de 30 a 54: plano de ação em até 72 h.' },
  alto: { nome: 'Risco alto', aviso: 'alto', faixaTexto: 'Faixa alta vai de 55 a 79: agir agora e observar os prazos.' },
  critico: { nome: 'Risco crítico', aviso: 'critico', faixaTexto: 'Faixa crítica vai de 80 a 100: agir agora e buscar apoio especializado.' },
};

const MARCA_SELO = '<span class="dc-selo__marca" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';

/** Selo de faixa com os 4 segmentos (severidade nunca só por cor). */
export function selo(faixa: FaixaId | null, texto: string, grande = false): string {
  const mod = faixa ? ` dc-selo--${faixa}` : '';
  return `<span class="dc-selo${grande ? ' dc-selo--grande' : ''}${mod}">${MARCA_SELO}${esc(texto)}</span>`;
}

export function seloInconclusivo(texto = 'Inconclusivo'): string {
  return `<span class="dc-selo dc-selo--inconclusivo">${MARCA_SELO}${esc(texto)}</span>`;
}

export function seloSemAmeaca(texto = 'Sem ameaça identificada'): string {
  return `<span class="dc-selo">${MARCA_SELO}${esc(texto)}</span>`;
}

// ---------- memória local ----------

const CHAVE_PROTOCOLOS = 'dc-protocolos';
const CHAVE_AVALIACAO = 'dc-avaliacao';

export function lembrarProtocolo(protocolo: string): void {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_PROTOCOLOS) ?? '[]') as string[];
    localStorage.setItem(CHAVE_PROTOCOLOS, JSON.stringify([protocolo, ...lista.filter((p) => p !== protocolo)].slice(0, 20)));
  } catch {
    /* sem armazenamento: o usuário anota o protocolo */
  }
}

export function esquecerProtocolo(protocolo: string): void {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_PROTOCOLOS) ?? '[]') as string[];
    localStorage.setItem(CHAVE_PROTOCOLOS, JSON.stringify(lista.filter((p) => p !== protocolo)));
  } catch {
    /* idem */
  }
}

export function protocolosLembrados(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_PROTOCOLOS) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function lembrarAvaliacao(codigo: string): void {
  try {
    localStorage.setItem(CHAVE_AVALIACAO, codigo);
  } catch {
    /* idem */
  }
}

export function avaliacaoLembrada(): string | null {
  try {
    return localStorage.getItem(CHAVE_AVALIACAO);
  } catch {
    return null;
  }
}
