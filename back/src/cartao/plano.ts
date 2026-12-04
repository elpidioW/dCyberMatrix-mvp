import { valeParaMeio } from '../conteudo/regras.js';
import type { Acao, Conteudo, Encaminhamento, MeioPagamento, Norma, Playbook } from '../conteudo/tipos.js';

export type HorizontePlano = 'contingencia' | 'intervencao' | 'depois';
export const HORIZONTES_PLANO: readonly HorizontePlano[] = ['contingencia', 'intervencao', 'depois'];

export type SimNao = 'sim' | 'nao' | 'nao_sei';

export interface RespostasChat {
  pagamento_feito?: SimNao;
  quando?: string;
  meio_pagamento?: MeioPagamento | 'nao_sei';
  pediu_senha_codigo_ou_app?: SimNao;
  canal_de_sempre?: SimNao;
  dados_de_clientes?: SimNao;
}

export interface Classificado {
  familia: string;
  estagio: string;
  tipo: string | null;
  dimensoes_impacto: readonly string[];
  condicoes_piso: readonly string[];
  tipos_identificados?: readonly unknown[];
}

export interface Enquadrado {
  norma_id: string;
  situacao: 'aplica_se' | 'a_conferir';
}

export interface PlanoMontado {
  origem: 'back' | 'pipeline';
  playbook: Playbook | null;
  variante: string | null;
  acoes: { catalogo_id: string; horizonte: HorizontePlano }[];
  prevencao: string[];
  nao_faca: string[];
  encaminhamentos: Encaminhamento[];
  enquadramento: Enquadrado[];
  limites: string[];
}

const NAO_FACA_GERAL = ['GER-N01', 'GER-N02', 'GER-N03'];
const MAX_PREVENCAO = 4;
const SO_CONTEXTO = ['CP-', 'LEI-', 'MARCO-CIVIL', 'DEC-', 'ANPD-RES4', 'ANPD-RES2'];
const SO_COM_DADOS_PESSOAIS = ['LGPD-ART48', 'ANPD-RES15'];
const SETORIAIS = new Set(['CMN-4893-2021', 'ANATEL-RES740-2020']);

const CONDICOES_DO_CHAT: Record<string, (r: RespostasChat) => boolean> = {
  'PIX-C05': (r) => r.pediu_senha_codigo_ou_app !== 'nao',
  'PIX-I07': (r) => r.dados_de_clientes !== 'nao',
};

export function valePelasRespostas(catalogoId: string, respostas: RespostasChat): boolean {
  return CONDICOES_DO_CHAT[catalogoId]?.(respostas) ?? true;
}

// Ação trocada por outra conforme a resposta do chat. Vale também para o plano da pipeline, que não recebe as respostas.
const quemJaPagou = (r: RespostasChat) => (r.pagamento_feito === 'sim' ? 'GER-10' : 'GER-08');
const TROCAS_DO_CHAT: Record<string, (r: RespostasChat) => string> = {
  'GER-08': quemJaPagou, // "Não pague" contradiz quem já pagou
  'GER-10': quemJaPagou,
};

export function trocaPelasRespostas(catalogoId: string, respostas: RespostasChat): string {
  return TROCAS_DO_CHAT[catalogoId]?.(respostas) ?? catalogoId;
}

export function meioDoCaso(respostas: RespostasChat, relatoMascarado: string): MeioPagamento | 'nao_sei' | undefined {
  if (respostas.meio_pagamento && respostas.meio_pagamento !== 'nao_sei') return respostas.meio_pagamento;
  const texto = relatoMascarado.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const achado = (['boleto', 'pix', 'cartao', 'transferencia'] as const).find((m) => texto.includes(m));
  return achado ?? respostas.meio_pagamento;
}

export class MontadorDePlano {
  private readonly acoes: Map<string, Acao>;
  private readonly playbooks: Map<string, Playbook>;
  private readonly normas: Map<string, Norma>;

  constructor(private readonly conteudo: Conteudo) {
    this.acoes = new Map(conteudo.catalogo.acoes.map((a) => [a.catalogo_id, a]));
    this.playbooks = new Map(conteudo.catalogo.playbooks.map((p) => [p.id, p]));
    this.normas = new Map(conteudo.normas.normas.map((n) => [n.id, n]));
  }

  acao(id: string): Acao | undefined {
    return this.acoes.get(id);
  }

  playbook(id: string): Playbook | undefined {
    return this.playbooks.get(id);
  }

  norma(id: string): Norma | undefined {
    return this.normas.get(id);
  }

  limitesPadrao(): string[] {
    return this.conteudo.limites.itens.map((i) => i.texto);
  }

  inconclusivo(hipoteses: readonly string[]): PlanoMontado {
    const permitidas = this.conteudo.taxonomia.abstencao.acoes_permitidas
      .filter((id) => id !== 'GER-07' || hipoteses.some((f) => f === 'F5' || f === 'F6'));
    return this.vazio(permitidas.map((id) => ({ catalogo_id: id, horizonte: 'contingencia' as const })));
  }

  semAmeaca(): PlanoMontado {
    return this.vazio([{ catalogo_id: 'GER-05', horizonte: 'contingencia' }]);
  }

  classificado(c: Classificado, respostas: RespostasChat, meio: MeioPagamento | 'nao_sei' | undefined): PlanoMontado {
    const [pbId, varianteId] = escolherPlaybook(c, meio);
    const prevencaoDaFamilia = this.conteudo.catalogo.acoes
      .filter((a) => a.tipo === 'prevencao' && (a.familias ?? []).includes(c.familia))
      .map((a) => a.catalogo_id);
    const playbook = pbId ? this.playbooks.get(pbId) : undefined;

    let acoes: { catalogo_id: string; horizonte: HorizontePlano }[];
    let prevencao: string[];
    if (playbook && varianteId) {
      const variante = playbook.variantes?.find((v) => v.id === varianteId);
      acoes = [...(variante?.acoes ?? []), 'GER-02', 'GER-03'].map((id) => ({ catalogo_id: id, horizonte: 'contingencia' }));
      prevencao = variante?.prevencao ?? [];
    } else if (playbook) {
      acoes = HORIZONTES_PLANO.flatMap((h) => (playbook.acoes[h] ?? []).map((id) => ({ catalogo_id: id, horizonte: h })));
      prevencao = playbook.prevencao;
      if (playbook.id === 'PB-RAN' && !ehRansomware(c)) {
        acoes = [
          ...acoes.filter((a) => a.catalogo_id === 'RAN-C01' || a.catalogo_id === 'RAN-C03'),
          { catalogo_id: 'GER-03', horizonte: 'contingencia' },
        ];
        prevencao = prevencaoDaFamilia;
      }
      const primeira = (playbook.primeira_acao_condicional ?? []).find((p) => p.condicao.includes('Pix') && meio === 'pix')?.acao
        ?? playbook.primeira_acao;
      acoes = [...acoes.filter((a) => a.catalogo_id === primeira), ...acoes.filter((a) => a.catalogo_id !== primeira)];
    } else {
      const gerais = c.familia === 'F5' || c.familia === 'F6' ? ['GER-07', 'GER-03']
        : c.familia === 'F8' ? ['GER-08', 'GER-09', 'GER-03']
        : ['GER-01', 'GER-02', 'GER-03'];
      acoes = gerais.map((id) => ({ catalogo_id: id, horizonte: 'contingencia' }));
      prevencao = prevencaoDaFamilia;
    }

    const filtradas = this.filtrar(acoes, respostas, meio);
    const prevencaoFinal = unicos(prevencao).filter((id) => this.acoes.has(id)).slice(0, MAX_PREVENCAO);
    return {
      origem: 'back',
      playbook: playbook ?? null,
      variante: playbook && varianteId ? varianteId : null,
      acoes: filtradas,
      prevencao: prevencaoFinal,
      nao_faca: playbook?.nao_faca ?? NAO_FACA_GERAL,
      encaminhamentos: playbook ? playbook.encaminhamentos.filter((e) => valeParaMeio(e, meio)) : [],
      enquadramento: this.enquadrar(c, [...filtradas.map((a) => a.catalogo_id), ...prevencaoFinal]),
      limites: playbook?.limites ?? this.limitesPadrao(),
    };
  }

  filtrar(
    acoes: readonly { catalogo_id: string; horizonte: HorizontePlano }[],
    respostas: RespostasChat,
    meio: MeioPagamento | 'nao_sei' | undefined,
  ): { catalogo_id: string; horizonte: HorizontePlano }[] {
    const vistas = new Set<string>();
    const trocadas = acoes.map((a) => ({ ...a, catalogo_id: trocaPelasRespostas(a.catalogo_id, respostas) }));
    return trocadas.filter(({ catalogo_id: id }) => {
      const acao = this.acoes.get(id);
      if (!acao || vistas.has(id) || acao.tipo === 'nao_faca' || acao.tipo === 'prevencao') return false;
      if (!valeParaMeio(acao, meio) || !valePelasRespostas(id, respostas)) return false;
      vistas.add(id);
      return true;
    });
  }

  enquadrar(c: Classificado, idsDasAcoes: readonly string[]): Enquadrado[] {
    if (c.familia === 'F0') return [];
    const familia = this.conteudo.taxonomia.familias.find((f) => f.codigo === c.familia);
    const candidatas = unicos([...(familia?.normas ?? []), ...idsDasAcoes.flatMap((id) => this.acoes.get(id)?.normas ?? [])]);
    const temDados = c.dimensoes_impacto.includes('dados_pessoais');
    const enquadradas = candidatas.flatMap((id): (Enquadrado & { ordem: number })[] => {
      const norma = this.normas.get(id);
      if (!norma || SETORIAIS.has(id)) return [];
      if (SO_COM_DADOS_PESSOAIS.some((p) => id.startsWith(p)) && !temDados) return [];
      const contexto = SO_CONTEXTO.some((p) => id.startsWith(p));
      const aplicaSe = !contexto && id === 'LGPD-ART46' && temDados && !norma.verificar;
      return [{ norma_id: id, situacao: aplicaSe ? 'aplica_se' : 'a_conferir', ordem: aplicaSe ? 0 : contexto ? 2 : 1 }];
    });
    return enquadradas.sort((a, b) => a.ordem - b.ordem).map(({ norma_id, situacao }) => ({ norma_id, situacao }));
  }

  private vazio(acoes: { catalogo_id: string; horizonte: HorizontePlano }[]): PlanoMontado {
    return {
      origem: 'back',
      playbook: null,
      variante: null,
      acoes: acoes.filter((a) => this.acoes.has(a.catalogo_id)),
      prevencao: [],
      nao_faca: NAO_FACA_GERAL,
      encaminhamentos: [],
      enquadramento: [],
      limites: this.limitesPadrao(),
    };
  }
}

export function escolherPlaybook(c: Classificado, meio: MeioPagamento | 'nao_sei' | undefined): [string | null, string | null] {
  const { familia: f, estagio: e } = c;
  const dims = new Set(c.dimensoes_impacto);
  const confirmado = e === 'E3' || e === 'E4';
  if (f === 'F2' && confirmado) return ['PB-RAN', null];
  if (['F1', 'F2', 'F3', 'F7'].includes(f) && e === 'E4' && (dims.has('financeiro') || f === 'F7')) return ['PB-PIX-BOLETO', null];
  if ((f === 'F4' && confirmado) || (f === 'F5' && e === 'E4' && dims.has('dados_pessoais') && dims.has('confidencialidade'))) {
    return ['PB-VAZ', null];
  }
  if ((f === 'F1' && e === 'E3') || (f === 'F3' && confirmado)) return ['PB-SEN', null];
  if ((f === 'F1' || f === 'F7') && (e === 'E1' || e === 'E2') && (meio === 'pix' || meio === 'boleto')) {
    return ['PB-PIX-BOLETO', 'sem-pagamento'];
  }
  if (f === 'F1' && e === 'E2') return ['PB-SEN', 'so-clique'];
  return [null, null];
}

function ehRansomware(c: Classificado): boolean {
  const tipoRansomware = (t: unknown) => {
    const { id, situacao } = (t ?? {}) as { id?: unknown; situacao?: unknown };
    return id === '1.1.4' && situacao !== 'suspeito';
  };
  return c.condicoes_piso.includes('ransomware_ativo') || (c.tipo ?? '').toLowerCase() === 'ransomware'
    || (c.tipos_identificados ?? []).some(tipoRansomware);
}

function unicos<T>(itens: readonly T[]): T[] {
  return [...new Set(itens)];
}
