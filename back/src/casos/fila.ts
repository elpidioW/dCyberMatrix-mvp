import type { CalculadoraAssess } from '../assess/resultado.js';
import type { AvaliacaoDoCaso, MontadorDeCartao } from '../cartao/montar.js';
import type { RespostasChat } from '../cartao/plano.js';
import type { Cartao } from '../cartao/tipos.js';
import { VERSAO_CONTRATO_PIPELINE, type ContextoPipeline, type SaidaAnalisar, type SaidaRecomendar } from '../pipeline/contrato.js';
import type { Pipeline } from '../pipeline/tipos.js';
import type { Caso, RepositorioAvaliacoes, RepositorioCasos } from './repositorio.js';

export interface OpcoesFila {
  tentativas: number;
  esperasMs: readonly number[];
  intervaloMs: number;
  reservaMs: number;
}

export interface DependenciasFila {
  casos: RepositorioCasos;
  avaliacoes: RepositorioAvaliacoes;
  montador: MontadorDeCartao;
  assess: CalculadoraAssess;
  pipeline: Pipeline;
  log?: Pick<Console, 'info' | 'warn' | 'error'>;
}

const FRASES_DO_CHAT: [keyof RespostasChat, string][] = [
  ['pagamento_feito', 'Já fiz o pagamento.'],
  ['pediu_senha_codigo_ou_app', 'Informei senha ou código, ou instalei um aplicativo, a pedido de quem entrou em contato.'],
  ['dados_de_clientes', 'Dados de clientes ou funcionários foram usados ou expostos.'],
];

export function contextoDoCaso(respostas: RespostasChat): ContextoPipeline {
  const meio = respostas.meio_pagamento;
  return {
    meio_pagamento: meio && meio !== 'nao_sei' ? meio : null,
    setor: null,
    trata_dados_pessoais: respostas.dados_de_clientes === 'sim' ? true : null,
  };
}

export function respostasTriagem(respostas: RespostasChat): { id: string; resposta: string }[] {
  return FRASES_DO_CHAT.filter(([campo]) => respostas[campo] === 'sim').map(([campo, frase]) => ({ id: `chat.${campo}`, resposta: frase }));
}

export class Fila {
  private ativo = false;
  private temporizador: NodeJS.Timeout | undefined;
  private emAndamento: Promise<void> = Promise.resolve();
  private readonly log: Pick<Console, 'info' | 'warn' | 'error'>;

  constructor(
    private readonly deps: DependenciasFila,
    private readonly opcoes: OpcoesFila,
  ) {
    this.log = deps.log ?? console;
  }

  iniciar(): void {
    if (this.ativo) return;
    this.ativo = true;
    this.agendar(0);
  }

  async parar(): Promise<void> {
    this.ativo = false;
    clearTimeout(this.temporizador);
    await this.emAndamento;
  }

  avisar(): void {
    if (this.ativo) this.agendar(0);
  }

  async processarProximo(): Promise<boolean> {
    const caso = await this.deps.casos.pegarProximo(this.opcoes.reservaMs);
    if (!caso) return false;
    await this.processar(caso);
    return true;
  }

  private agendar(ms: number): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => {
      this.emAndamento = this.ciclo();
    }, ms);
  }

  private async ciclo(): Promise<void> {
    let processou = false;
    try {
      processou = await this.processarProximo();
    } catch (erro) {
      this.log.error('fila: erro ao processar caso', erro);
    }
    if (this.ativo) this.agendar(processou ? 0 : this.opcoes.intervaloMs);
  }

  private async processar(caso: Caso): Promise<void> {
    const avaliacao = await this.avaliacao(caso);
    let resultado: { cartao: Cartao; concluidoEm: Date; saida: SaidaAnalisar; recomendacao: SaidaRecomendar | null };
    try {
      resultado = await this.analisar(caso, avaliacao);
    } catch (erro) {
      const falha = (erro as Error).message;
      if (caso.tentativas < this.opcoes.tentativas) {
        const espera = this.opcoes.esperasMs[caso.tentativas - 1] ?? this.opcoes.esperasMs.at(-1) ?? 0;
        this.log.warn(`fila: tentativa ${caso.tentativas} do caso ${caso.id} falhou (${falha}); nova tentativa em ${espera} ms`);
        await this.deps.casos.registrarFalha(caso.id, falha, espera);
        return;
      }
      this.log.warn(`fila: caso ${caso.id} concluído sem análise após ${caso.tentativas} tentativas (${falha})`);
      const concluidoEm = new Date();
      await this.gravar(caso, this.deps.montador.montar(this.paraCartao(caso), concluidoEm, null, avaliacao), concluidoEm, null);
      return;
    }
    await this.gravar(caso, resultado.cartao, resultado.concluidoEm, { analisar: resultado.saida, recomendar: resultado.recomendacao });
  }

  private async analisar(caso: Caso, avaliacao: AvaliacaoDoCaso | null) {
    const { pipeline, montador } = this.deps;
    const contexto = contextoDoCaso(caso.respostas);
    const saida = await pipeline.analisar({
      contrato: VERSAO_CONTRATO_PIPELINE,
      protocolo: caso.id,
      relato: caso.relato_mascarado,
      contexto,
      respostas_triagem: respostasTriagem(caso.respostas),
    });
    const analise = { saida, simulada: pipeline.simulada };
    const semRecomendacao = montador.montar(this.paraCartao(caso), new Date(), analise, avaliacao);

    let recomendacao: SaidaRecomendar | null = null;
    if (pipeline.recomendar && semRecomendacao.estado === 'classificado' && semRecomendacao.score) {
      try {
        recomendacao = await pipeline.recomendar({
          contrato: VERSAO_CONTRATO_PIPELINE,
          protocolo: caso.id,
          relato_mascarado: caso.relato_mascarado,
          classificacao: saida.classificacao,
          score: { valor: semRecomendacao.score.valor, faixa: semRecomendacao.score.faixa.id },
          contexto,
        });
      } catch (erro) {
        this.log.warn(`fila: /v1/recomendar falhou no caso ${caso.id}; plano montado pelo back (${(erro as Error).message})`);
      }
    }
    const concluidoEm = new Date();
    const cartao = montador.montar(this.paraCartao(caso), concluidoEm, analise, avaliacao, recomendacao);
    return { cartao, concluidoEm, saida, recomendacao };
  }

  private async gravar(caso: Caso, cartao: Cartao, concluidoEm: Date, analise: unknown): Promise<void> {
    await this.deps.casos.concluir(caso.id, cartao, concluidoEm, analise);
    this.log.info(`fila: caso ${caso.id} concluído (${cartao.estado}${cartao.score ? `, score ${cartao.score.valor}` : ''})`);
  }

  private paraCartao(caso: Caso) {
    return {
      protocolo: caso.protocolo,
      criado_em: caso.criado_em,
      perfil: caso.perfil,
      tipo_relato: caso.tipo_relato,
      relato_mascarado: caso.relato_mascarado,
      respostas: caso.respostas,
    };
  }

  private async avaliacao(caso: Caso): Promise<AvaliacaoDoCaso | null> {
    if (caso.perfil !== 'empresa' || !caso.avaliacao_codigo) return null;
    const avaliacao = await this.deps.avaliacoes.porCodigo(caso.avaliacao_codigo);
    if (!avaliacao) return null;
    return { codigo: avaliacao.codigo, formulario: this.deps.assess.formulario(avaliacao, caso.criado_em) };
  }
}
