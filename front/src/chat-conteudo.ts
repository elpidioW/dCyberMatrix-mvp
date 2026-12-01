// Textos e perguntas do chat, lidos de conteudo/chatbot/ (validados por conteudo/_ferramentas/validar.py).
// As chaves e os valores seguem o contrato do back; aqui só há leitura e a regra de exibição.
import fluxoJson from '../../conteudo/chatbot/fluxo.json';
import consentimentoJson from '../../conteudo/chatbot/consentimento.json';
import resumosJson from '../../conteudo/chatbot/resumos.json';
import limitesJson from '../../conteudo/chatbot/limites.json';
import type { Perfil, RespostasGuiadas, TipoRelato } from './api/tipos';

export interface Opcao {
  valor: string;
  rotulo: string;
}

export interface CondicaoExibicao {
  perfil?: string[];
  tipo_relato?: string[];
  respostas?: Record<string, string[]>;
}

export interface Pergunta {
  chave: keyof RespostasGuiadas;
  texto: string;
  legenda?: string;
  opcoes: Opcao[];
  mostrar_se: CondicaoExibicao;
}

export interface EstadoChat {
  perfil?: Perfil;
  tipo_relato?: TipoRelato;
  respostas: RespostasGuiadas;
}

export const fluxo = fluxoJson;
export const consentimento = consentimentoJson;
export const resumos = resumosJson;
export const limites = limitesJson;

export const PERFIS: Opcao[] = fluxo.perfis;
export const TIPOS: Opcao[] = fluxo.tipos_relato;
export const PERGUNTAS = fluxo.perguntas as Pergunta[];

/** Versão do texto de consentimento enviada ao criar o caso (é a versão do arquivo). */
export const VERSAO_CONSENTIMENTO: string = consentimento.versao;

/** Seções do consentimento que podem ser mostradas: as com `verificar: true` ainda não têm fonte. */
export const SECOES_CONSENTIMENTO = consentimento.secoes.filter((s) => !s.verificar);

/** Troca os marcadores {nome} pelos valores; marcador sem valor fica como está. */
export function preencher(texto: string, valores: Record<string, string | number>): string {
  return texto.replace(/\{([a-z_]+)\}/g, (inteiro, nome: string) => (nome in valores ? String(valores[nome]) : inteiro));
}

/** A pergunta vale quando todas as condições de `mostrar_se` valem. */
export function perguntaVale(p: Pergunta, e: EstadoChat): boolean {
  const c = p.mostrar_se;
  if (c.perfil && !(e.perfil && c.perfil.includes(e.perfil))) return false;
  if (c.tipo_relato && !(e.tipo_relato && c.tipo_relato.includes(e.tipo_relato))) return false;
  for (const [chave, valores] of Object.entries(c.respostas ?? {})) {
    const resposta = e.respostas[chave as keyof RespostasGuiadas];
    if (resposta === undefined || !valores.includes(resposta)) return false;
  }
  return true;
}

/** Perguntas que valem agora, na ordem do conteúdo. */
export function perguntasValidas(e: EstadoChat): Pergunta[] {
  return PERGUNTAS.filter((p) => perguntaVale(p, e));
}

/** Apaga respostas de perguntas que deixaram de valer (ex.: "quando" depois de trocar para "ainda não paguei"). */
export function limparRespostasInvalidas(e: EstadoChat): void {
  const validas = new Set(perguntasValidas(e).map((p) => p.chave));
  for (const chave of Object.keys(e.respostas) as (keyof RespostasGuiadas)[]) {
    if (!validas.has(chave)) delete e.respostas[chave];
  }
}
