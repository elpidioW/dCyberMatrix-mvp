import type { RespostasChat } from './plano.js';

export const VERSAO_CONTRATO_CARTAO = '1.1.0';

export type EstadoCartao = 'classificado' | 'sem_ameaca' | 'inconclusivo';
export type Perfil = 'empresa' | 'pessoa_fisica';
export type HorizonteId = 'contingencia' | 'intervencao' | 'depois' | 'prevencao';

export interface Codigo {
  codigo: string;
  nome: string;
}

export interface AcaoCartao {
  catalogo_id: string;
  texto: string;
  porque: string | null;
  quem_executa: string | null;
  como_verificar: string | null;
  irreversivel: boolean;
  verificar: boolean;
  feita: boolean;
  feita_em: string | null;
  nota: string | null;
}

export interface HorizonteCartao {
  horizonte: HorizonteId;
  nome: string;
  prazo_ate: string | null;
  acoes: AcaoCartao[];
}

export interface ItemSimples {
  catalogo_id: string;
  texto: string;
  porque: string | null;
}

export interface ScoreCartao {
  valor: number;
  faixa: { id: string; nome: string; minimo: number; maximo: number; comportamento: string };
  fatores: { id: string; nome: string; nivel: number; peso: string; pontos: string; o_que_pesou: string }[];
  soma_ponderada: string;
  bruto: string;
  arredondado: number;
  M: string;
  M_origem: { motivo: string; avaliacao: string | null; piso_aplicado_por: string[] };
  pisos_acionados: string[];
  piso_efetivo: string | null;
  teto_familia_aplicado: boolean;
  limite_aplicado: boolean;
}

export interface Cartao {
  versao_contrato: string;
  protocolo: string;
  criado_em: string;
  concluido_em: string;
  estado: EstadoCartao;
  titulo: string;
  perfil: Perfil;
  relato_mascarado: string;
  tipo_relato: string;
  respostas: RespostasChat;
  deteccao: { confianca: string; limiar: string; limiar_provisorio: boolean; acima_do_limiar: boolean; motivos: string[] };
  classificacao: {
    familia: Codigo;
    tipo: string | null;
    estagio: Codigo;
    dimensoes_impacto: { id: string; nome: string }[];
    motivos: { texto: string; trecho?: string }[];
  } | null;
  score: ScoreCartao | null;
  playbook: { id: string; nome: string; variante: string | null } | null;
  faca_agora: { catalogo_id: string; horizonte: HorizonteId; prazo_ate: string | null };
  plano: HorizonteCartao[];
  nao_faca: ItemSimples[];
  prevencao: ItemSimples[];
  encaminhamentos: { situacao: string; destino: string; observacao: string | null; verificar: boolean }[];
  enquadramento: { norma_id: string; titulo: string; situacao: 'aplica_se' | 'a_conferir' }[];
  limites: string[];
  abstencao: {
    motivo: 'abstencao' | 'analise_indisponivel';
    condicoes: { id: string; descricao: string }[];
    hipoteses: { familia: Codigo; descricao: string }[];
    pergunta: string | null;
  } | null;
  progresso: { feitas: number; total: number };
  modelo: { nome: string; versao: string; modo: 'modelo' | 'regras' | 'misto' } | null;
  versoes_conteudo: Record<string, string>;
}
