// Tipos do contrato do back (docs/api.md e docs/contrato-cartao.json, v1.0.0).
// Decimais chegam como texto ("0.30") e não devem virar Number para cálculo.

export type SimNao = 'sim' | 'nao' | 'nao_sei';
export type Perfil = 'empresa' | 'pessoa_fisica';
export type TipoRelato =
  | 'pagamento'
  | 'conta_ou_senha'
  | 'arquivos_ou_computador'
  | 'dados_expostos'
  | 'site'
  | 'ameaca_ou_extorsao'
  | 'mensagem_suspeita'
  | 'outro';

export interface RespostasGuiadas {
  pagamento_feito?: SimNao;
  quando?: 'menos_de_1h' | 'hoje' | 'ontem' | 'esta_semana' | 'mais_antigo' | 'nao_sei';
  meio_pagamento?: 'pix' | 'boleto' | 'transferencia' | 'cartao' | 'nao_sei';
  pediu_senha_codigo_ou_app?: SimNao;
  canal_de_sempre?: SimNao;
  dados_de_clientes?: SimNao;
}

export interface NovoCaso {
  consentimento: { aceito: true; versao_texto: string };
  perfil: Perfil;
  tipo_relato: TipoRelato;
  relato: string;
  respostas: RespostasGuiadas;
  avaliacao: string | null;
}

export interface CasoCriado {
  protocolo: string;
  estado: EstadoAndamento;
  criado_em: string;
}

export type EstadoAndamento = 'na_fila' | 'analisando' | 'concluido';
export type EstadoCartao = 'classificado' | 'sem_ameaca' | 'inconclusivo';
export type FaixaId = 'baixo' | 'moderado' | 'alto' | 'critico';
export type HorizonteId = 'contingencia' | 'intervencao' | 'depois' | 'prevencao';

export interface Andamento {
  protocolo: string;
  estado: EstadoAndamento;
  criado_em: string;
  atualizado_em: string;
  posicao_fila: number | null;
  resumo: {
    titulo: string;
    estado_cartao: EstadoCartao;
    score: number | null;
    faixa: FaixaId | null;
    faca_agora: { catalogo_id: string; texto: string; prazo_ate: string | null } | null;
  } | null;
  proximo_prazo: { horizonte: HorizonteId; prazo_ate: string; pendentes: number } | null;
  progresso: Progresso;
  linha_do_tempo: EventoTempo[];
  plano: HorizonteResumo[];
}

export interface Progresso {
  feitas: number;
  total: number;
}

export interface EventoTempo {
  evento: 'relato_recebido' | 'analise_iniciada' | 'cartao_gerado' | 'acao_feita' | 'acao_desfeita' | string;
  em: string;
  catalogo_id?: string;
}

export interface HorizonteResumo {
  horizonte: HorizonteId;
  nome: string;
  prazo_ate: string | null;
  feitas: number;
  total: number;
  acoes: AcaoResumo[];
}

export interface AcaoResumo {
  catalogo_id: string;
  texto: string;
  feita: boolean;
  feita_em: string | null;
  nota: string | null;
}

export interface Acao extends AcaoResumo {
  porque: string | null;
  quem_executa: string | null;
  como_verificar: string | null;
  irreversivel: boolean;
  verificar: boolean;
}

export interface HorizontePlano {
  horizonte: HorizonteId;
  nome: string;
  prazo_ate: string | null;
  acoes: Acao[];
}

export interface Codigo {
  codigo: string;
  nome: string;
}

export interface Fator {
  id: 'I' | 'E' | 'D' | 'A' | 'U';
  nome: string;
  nivel: number;
  peso: string;
  pontos: string;
  o_que_pesou: string | null;
}

export interface Score {
  valor: number;
  faixa: { id: FaixaId; nome: string; minimo: number; maximo: number; comportamento?: string };
  fatores: Fator[];
  soma_ponderada: string;
  bruto: string;
  arredondado: number;
  M: string;
  M_origem: { motivo: string; avaliacao: string | null; piso_aplicado_por: string[] };
  pisos_acionados: string[];
  piso_efetivo: number | null;
  teto_familia_aplicado: boolean;
  limite_aplicado: boolean;
}

export interface ItemTexto {
  catalogo_id: string;
  texto: string;
  porque: string | null;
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
  tipo_relato: TipoRelato;
  respostas: RespostasGuiadas;
  deteccao: {
    confianca: string;
    limiar: string;
    limiar_provisorio: boolean;
    acima_do_limiar: boolean;
    motivos: string[];
  };
  classificacao: {
    familia: Codigo;
    tipo: string | null;
    estagio: Codigo;
    dimensoes_impacto: { id: string; nome: string }[];
    motivos: { texto: string; trecho: string | null }[];
  } | null;
  score: Score | null;
  playbook: { id: string; nome: string; variante: string | null } | null;
  faca_agora: { catalogo_id: string; horizonte: HorizonteId; prazo_ate: string | null } | null;
  plano: HorizontePlano[];
  nao_faca: ItemTexto[];
  prevencao: ItemTexto[];
  encaminhamentos: { situacao: string; destino: string; observacao: string | null; verificar: boolean }[];
  enquadramento: { norma_id: string; titulo: string; situacao: 'aplica_se' | 'a_conferir' | string }[];
  limites: string[];
  abstencao: {
    motivo: string;
    condicoes: { id: string; descricao: string }[];
    hipoteses: { familia: Codigo; descricao: string }[];
    pergunta: string | null;
  } | null;
  progresso: Progresso;
  modelo: { nome: string; versao: string; modo: string } | null;
  versoes_conteudo: Record<string, string>;
}

export interface AcaoMarcada {
  acao: AcaoResumo;
  progresso: Progresso;
}

// Assess

export type RespostaAssess = number | 'nao_sei' | 'nao_se_aplica';

export interface PerguntaAssess {
  id: string;
  ordem: number;
  camada: 1 | 2;
  texto: string;
  funcao: string;
  peso: number;
  critica: boolean;
  admite_nao_se_aplica: boolean;
  lacuna: { id: string; descricao: string };
  referencias: { nist_csf?: string; nist_csf_resumo?: string; cis?: string };
}

export interface Questionario {
  versao: string;
  escala_resposta: {
    niveis: { nivel: number; rotulo: string; nota: string }[];
    nao_sei: { valor: 'nao_sei'; rotulo: string };
    nao_se_aplica: { valor: 'nao_se_aplica'; rotulo: string };
  };
  camadas: { id: 1 | 2; nome: string; tempo_estimado_min: number; perguntas: string[]; regra: string }[];
  funcoes: { id: string; nome: string }[];
  perguntas: PerguntaAssess[];
}

export interface ResultadoAssess {
  codigo: string;
  perfil: Perfil;
  criado_em: string;
  atualizado_em: string;
  valido_ate: string;
  versao_questionario: string;
  camadas: { apresentadas: number[]; camada_2_liberada: boolean };
  aplicaveis: number;
  respondidas: number;
  motivo: string;
  m: string;
  maturidade_percentual: number;
  maturidade_nivel: string;
  M_base: string;
  M_por_familia: Record<string, string>;
  niveis_funcao: { funcao: string; nome: string; percentual: number; nivel: string }[];
  lacunas_criticas: string[];
  lacunas: {
    pergunta_id: string;
    lacuna_id: string;
    descricao: string;
    funcao: string;
    resposta: RespostaAssess;
    resposta_rotulo: string;
    critica: boolean;
    peso: number;
    acoes: string[];
  }[];
  guide: {
    ordem: number;
    catalogo_id: string;
    texto: string;
    porque: string | null;
    esforco: string;
    prazo_dias: number;
    lacunas: string[];
    prioridade: 'critica' | 'normal';
  }[];
}

export interface ErroApi {
  erro: { codigo: string; mensagem: string; detalhes: unknown };
}
