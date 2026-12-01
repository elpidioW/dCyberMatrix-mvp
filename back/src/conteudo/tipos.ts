export const FATORES = ['I', 'E', 'D', 'A', 'U'] as const;
export type Fator = (typeof FATORES)[number];

export const FUNCOES = ['GV', 'ID', 'PR', 'DE', 'RS', 'RC'] as const;
export type Funcao = (typeof FUNCOES)[number];

export type MeioPagamento = 'pix' | 'boleto' | 'transferencia' | 'cartao';

interface Cabecalho {
  versao: string;
  atualizado_em: string;
  situacao: string;
  fonte: string;
}

export interface RegraScoreDoc extends Cabecalho {
  multiplicador_escala: string;
  fatores: { id: Fator; nome: string; peso: string; niveis: { valor: number; criterio: string }[] }[];
  pisos: { condicao: string; descricao: string; minimo: number }[];
  teto_familia: { familia: string; maximo: number };
  limite_maximo: number;
  faixas: { id: string; nome: string; minimo: number; maximo: number; comportamento: string }[];
  ordem_calculo: string[];
  fator_m: {
    base: string;
    coeficiente: string;
    minimo: string;
    maximo: string;
    sem_formulario: string;
    cobertura_minima_percentual: number;
    validade_dias: number;
    piso_lacuna_critica: string;
    piso_so_nas_familias_ligadas: boolean;
    limiar_camada_2: string;
  };
  confianca_deteccao: { limiar: string; provisorio: boolean };
}

export interface Familia {
  codigo: string;
  nome: string;
  normas: string[];
  playbooks?: string[];
}

export interface TaxonomiaDoc extends Cabecalho {
  estagios: { codigo: string; valor: number; nome: string }[];
  dimensoes_impacto: { id: string; nome: string }[];
  familias: Familia[];
  regras_desempate: { id: string; ordem: number }[];
  abstencao: {
    limiar_confianca: string;
    condicoes: { id: string; descricao: string }[];
    acoes_permitidas: string[];
  };
}

export interface Norma {
  id: string;
  nome: string;
  diploma?: string;
  resumo?: string;
  nos_referenciais: boolean;
  verificar: boolean;
  registro_id: string | null;
  versao: string;
}

export interface NormasDoc extends Cabecalho {
  normas: Norma[];
}

export type Horizonte = 'contingencia' | 'intervencao' | 'depois' | 'prevencao';

export interface Acao {
  catalogo_id: string;
  tipo: 'acao' | 'variante' | 'geral' | 'nao_faca' | 'prevencao';
  horizonte?: Horizonte | null;
  texto: string;
  porque?: string;
  motivo?: string;
  familias?: string[];
  prazo?: string;
  prazo_dias?: number;
  esforco?: string;
  quem_executa?: string;
  como_verificar?: string;
  condicao?: string;
  meios_pagamento?: MeioPagamento[];
  normas?: string[];
  playbooks?: string[];
  aciona_playbooks?: string[];
  lacunas?: string[];
  irreversivel?: boolean;
  verificar?: boolean;
  versao: string;
}

export interface Encaminhamento {
  situacao: string;
  destino: string;
  observacao?: string;
  meios_pagamento?: MeioPagamento[];
  normas?: string[];
  verificar?: boolean;
}

export interface Playbook {
  id: string;
  nome: string;
  familias: string[];
  primeira_acao: string;
  primeira_acao_condicional?: { condicao: string; acao: string }[] | null;
  acoes: Partial<Record<'contingencia' | 'intervencao' | 'depois', string[]>>;
  variantes?: { id: string; estagios: string[]; acoes: string[]; prevencao?: string[] }[];
  prevencao: string[];
  nao_faca: string[];
  encaminhamentos: Encaminhamento[];
  limites: string[];
  versao: string;
}

export interface CatalogoDoc extends Cabecalho {
  horizontes: { id: Horizonte; nome: string; minutos: number | null }[];
  acoes: Acao[];
  playbooks: Playbook[];
}

export type RespostaAssess = number | 'nao_sei' | 'nao_se_aplica';

export interface Pergunta {
  id: string;
  ordem: number;
  camada: number;
  texto: string;
  funcao: Funcao;
  peso: number;
  critica: boolean;
  familias: string[];
  admite_nao_se_aplica?: boolean;
  lacuna: { id: string; descricao: string };
  acoes: string[];
  referencias?: Record<string, string>;
  versao: string;
}

export interface QuestionarioDoc extends Cabecalho {
  escala_resposta: {
    niveis: { nivel: number; rotulo: string; nota: string }[];
    nao_sei: { valor: 'nao_sei'; rotulo: string };
    nao_se_aplica: { valor: 'nao_se_aplica'; rotulo: string };
  };
  niveis_maturidade_por_funcao: { nivel: string; minimo_percentual: number; maximo_percentual: number }[];
  camadas: { id: number; nome: string; tempo_estimado_min: number; perguntas: string[]; regra: string }[];
  funcoes: { id: Funcao; nome: string }[];
  perguntas: Pergunta[];
}

export interface LimitesDoc extends Cabecalho {
  titulo: string;
  itens: { id: string; texto: string }[];
}

export interface Conteudo {
  taxonomia: TaxonomiaDoc;
  regraScore: RegraScoreDoc;
  normas: NormasDoc;
  catalogo: CatalogoDoc;
  questionario: QuestionarioDoc;
  limites: LimitesDoc;
}

export const ARQUIVOS = {
  taxonomia: 'taxonomia/taxonomia.json',
  regraScore: 'score/regra-score.json',
  normas: 'normas/normas.json',
  catalogo: 'playbooks/catalogo.json',
  questionario: 'assess/questionario.json',
  limites: 'chatbot/limites.json',
} as const satisfies Record<keyof Conteudo, string>;
