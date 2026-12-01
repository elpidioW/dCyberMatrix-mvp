import { versoesConteudo, type ConteudoCarregado } from '../conteudo/carregar.js';
import { FATORES } from '../conteudo/tipos.js';
import { isoBrasilia, somarMinutos } from '../datas.js';
import type { CondicaoAbstencao, SaidaAnalisar, SaidaRecomendar } from '../pipeline/contrato.js';
import { decimal, textoDuasCasas } from '../regras/decimal.js';
import { calcularM, regraM, type Formulario, type RegraM } from '../regras/fator-m.js';
import { abaixoDoLimiar, calcularScore, pontosDoFator, regraScore, type Fatores, type RegraScore } from '../regras/score.js';
import { meioDoCaso, MontadorDePlano, type Classificado, type PlanoMontado, type RespostasChat } from './plano.js';
import { planoDaPipeline } from './recomendacao.js';
import { VERSAO_CONTRATO_CARTAO, type Cartao, type Codigo, type HorizonteCartao, type Perfil } from './tipos.js';

export interface CasoParaCartao {
  protocolo: string;
  criado_em: Date;
  perfil: Perfil;
  tipo_relato: string;
  relato_mascarado: string;
  respostas: RespostasChat;
}

export interface AvaliacaoDoCaso {
  codigo: string;
  formulario: Formulario;
}

export interface Analise {
  saida: SaidaAnalisar;
  simulada: boolean;
}

export type Decisao =
  | { estado: 'classificado' | 'sem_ameaca'; classificacao: Classificado; fatores: Fatores }
  | { estado: 'inconclusivo'; condicoes: CondicaoAbstencao[]; hipoteses: string[]; pergunta: string | null };

const TITULO_INCONCLUSIVO = 'Não deu para concluir o tipo de golpe';
const TITULO_INDISPONIVEL = 'Não deu para concluir a análise agora';

export class MontadorDeCartao {
  readonly plano: MontadorDePlano;
  private readonly score: RegraScore;
  private readonly m: RegraM;
  private readonly versoes: Record<string, string>;

  constructor(private readonly carregado: ConteudoCarregado) {
    this.plano = new MontadorDePlano(carregado.conteudo);
    this.score = regraScore(carregado.conteudo.regraScore);
    this.m = regraM(carregado.conteudo.regraScore);
    this.versoes = versoesConteudo(carregado);
  }

  private get conteudo() {
    return this.carregado.conteudo;
  }

  decidir(saida: SaidaAnalisar, respostas: RespostasChat): Decisao {
    const c = saida.classificacao;
    if (c.estado === 'inconclusivo' || c.abstencao || !c.familia || !c.estagio || !c.fatores) {
      return {
        estado: 'inconclusivo',
        condicoes: c.abstencao?.condicoes.length ? c.abstencao.condicoes : ['A3'],
        hipoteses: c.abstencao?.hipoteses ?? [],
        pergunta: c.abstencao?.pergunta_esclarecimento || null,
      };
    }
    const semAmeaca = c.familia === 'F0' || saida.deteccao.resultado === 'sem_ameaca';
    if (semAmeaca && (respostas.pagamento_feito === 'sim' || respostas.pediu_senha_codigo_ou_app === 'sim')) {
      return { estado: 'inconclusivo', condicoes: ['A1'], hipoteses: ['F1', 'F0'], pergunta: null };
    }
    const limiar = this.conteudo.regraScore.confianca_deteccao.limiar;
    if (!semAmeaca && abaixoDoLimiar(saida.deteccao.confianca, limiar)) {
      return { estado: 'inconclusivo', condicoes: ['A1'], hipoteses: [c.familia], pergunta: null };
    }
    const familia = semAmeaca ? 'F0' : c.familia;
    return {
      estado: semAmeaca ? 'sem_ameaca' : 'classificado',
      classificacao: {
        familia,
        estagio: c.estagio,
        tipo: c.tipo,
        dimensoes_impacto: semAmeaca ? [] : c.dimensoes_impacto,
        condicoes_piso: semAmeaca ? [] : c.condicoes_piso,
        tipos_identificados: c.tipos_identificados,
      },
      fatores: { ...c.fatores, E: Number(c.estagio.slice(1)) },
    };
  }

  private planoPara(
    decisao: Decisao,
    caso: CasoParaCartao,
    recomendacao: SaidaRecomendar | null,
  ): PlanoMontado {
    if (decisao.estado === 'inconclusivo') return this.plano.inconclusivo(decisao.hipoteses);
    if (decisao.estado === 'sem_ameaca') return this.plano.semAmeaca();
    const meio = meioDoCaso(caso.respostas, caso.relato_mascarado);
    const daPipeline = recomendacao && planoDaPipeline(this.plano, recomendacao, decisao.classificacao, caso.respostas, meio);
    return daPipeline || this.plano.classificado(decisao.classificacao, caso.respostas, meio);
  }

  montar(
    caso: CasoParaCartao,
    concluidoEm: Date,
    analise: Analise | null,
    avaliacao: AvaliacaoDoCaso | null,
    recomendacao: SaidaRecomendar | null = null,
  ): Cartao {
    const decisao: Decisao = analise
      ? this.decidir(analise.saida, caso.respostas)
      : { estado: 'inconclusivo', condicoes: [], hipoteses: [], pergunta: null };
    const plano = this.planoPara(decisao, caso, recomendacao);
    const horizontes = this.horizontes(plano, caso.criado_em);
    const primeiro = horizontes[0];
    const primeira = primeiro?.acoes[0];
    if (!primeiro || !primeira) throw new Error('plano sem ações');

    const limiar = this.conteudo.regraScore.confianca_deteccao;
    const confianca = analise?.saida.deteccao.confianca ?? '0.00';
    const motivos = analise ? [...new Set(analise.saida.deteccao.sinais.map((s) => s.sinal))] : [];

    return {
      versao_contrato: VERSAO_CONTRATO_CARTAO,
      protocolo: caso.protocolo,
      criado_em: isoBrasilia(caso.criado_em),
      concluido_em: isoBrasilia(concluidoEm),
      estado: decisao.estado,
      titulo: this.titulo(decisao, analise),
      perfil: caso.perfil,
      relato_mascarado: caso.relato_mascarado,
      tipo_relato: caso.tipo_relato,
      respostas: caso.respostas,
      deteccao: {
        confianca,
        limiar: limiar.limiar,
        limiar_provisorio: limiar.provisorio,
        acima_do_limiar: analise !== null && !abaixoDoLimiar(confianca, limiar.limiar),
        motivos,
      },
      classificacao: decisao.estado === 'inconclusivo' ? null : {
        familia: this.familia(decisao.classificacao.familia),
        tipo: decisao.classificacao.tipo,
        estagio: this.estagio(decisao.classificacao.estagio),
        dimensoes_impacto: decisao.classificacao.dimensoes_impacto.map((id) => ({
          id,
          nome: this.conteudo.taxonomia.dimensoes_impacto.find((d) => d.id === id)?.nome ?? id,
        })),
        motivos: (analise?.saida.deteccao.sinais ?? []).map((s) => (s.trecho ? { texto: s.sinal, trecho: s.trecho } : { texto: s.sinal })),
      },
      score: decisao.estado === 'inconclusivo' ? null : this.calcularScore(decisao, caso.perfil, avaliacao),
      playbook: plano.playbook ? { id: plano.playbook.id, nome: plano.playbook.nome, variante: plano.variante } : null,
      faca_agora: { catalogo_id: primeira.catalogo_id, horizonte: primeiro.horizonte, prazo_ate: primeiro.prazo_ate },
      plano: horizontes,
      nao_faca: plano.nao_faca.map((id) => this.itemSimples(id)),
      prevencao: plano.prevencao.map((id) => this.itemSimples(id)),
      encaminhamentos: plano.encaminhamentos.map((e) => ({
        situacao: e.situacao,
        destino: e.destino,
        observacao: e.observacao ?? null,
        verificar: e.verificar ?? false,
      })),
      enquadramento: plano.enquadramento.map((e) => ({
        norma_id: e.norma_id,
        titulo: this.plano.norma(e.norma_id)?.nome ?? e.norma_id,
        situacao: e.situacao,
      })),
      limites: plano.limites,
      abstencao: decisao.estado === 'inconclusivo'
        ? {
            motivo: analise ? 'abstencao' : 'analise_indisponivel',
            condicoes: decisao.condicoes.map((id) => ({
              id,
              descricao: this.conteudo.taxonomia.abstencao.condicoes.find((x) => x.id === id)?.descricao ?? id,
            })),
            hipoteses: decisao.hipoteses.map((f) => {
              const familia = this.familia(f);
              return { familia, descricao: familia.nome };
            }),
            pergunta: decisao.pergunta,
          }
        : null,
      progresso: { feitas: 0, total: horizontes.reduce((t, h) => t + h.acoes.length, 0) },
      modelo: analise ? this.modelo(analise) : null,
      versoes_conteudo: this.versoes,
    };
  }

  private calcularScore(
    decisao: Extract<Decisao, { classificacao: Classificado }>,
    perfil: Perfil,
    avaliacao: AvaliacaoDoCaso | null,
  ): Cartao['score'] {
    const { classificacao: c, fatores } = decisao;
    const m = perfil === 'pessoa_fisica'
      ? { M: textoDuasCasas(this.m.semFormulario), motivo: 'pessoa_fisica', piso_aplicado_por: [] as string[] }
      : calcularM(this.m, this.conteudo.questionario.perguntas, avaliacao?.formulario ?? null, c.familia);
    const resultado = calcularScore(this.score, { familia: c.familia, fatores, M: m.M, condicoes: c.condicoes_piso });
    const faixa = this.conteudo.regraScore.faixas.find((f) => f.id === resultado.faixa);
    if (!faixa) throw new Error(`faixa ${resultado.faixa} ausente`);
    return {
      valor: resultado.final,
      faixa: { id: faixa.id, nome: faixa.nome, minimo: faixa.minimo, maximo: faixa.maximo, comportamento: faixa.comportamento },
      fatores: FATORES.map((id) => {
        const fator = this.conteudo.regraScore.fatores.find((f) => f.id === id);
        if (!fator) throw new Error(`fator ${id} ausente`);
        return {
          id,
          nome: fator.nome,
          nivel: fatores[id],
          peso: textoDuasCasas(decimal(fator.peso)),
          pontos: pontosDoFator(this.score, id, fatores[id]),
          o_que_pesou: fator.niveis.find((n) => n.valor === fatores[id])?.criterio ?? '',
        };
      }),
      soma_ponderada: resultado.soma_ponderada,
      bruto: resultado.bruto,
      arredondado: resultado.arredondado,
      M: m.M,
      M_origem: {
        motivo: m.motivo,
        avaliacao: perfil === 'empresa' && avaliacao ? avaliacao.codigo : null,
        piso_aplicado_por: m.piso_aplicado_por,
      },
      pisos_acionados: resultado.pisos_acionados,
      piso_efetivo: resultado.piso_efetivo,
      teto_familia_aplicado: resultado.teto_familia_aplicado,
      limite_aplicado: resultado.limite_aplicado,
    };
  }

  private horizontes(plano: PlanoMontado, criadoEm: Date): HorizonteCartao[] {
    return this.conteudo.catalogo.horizontes.flatMap((h): HorizonteCartao[] => {
      const ids = plano.acoes.filter((a) => a.horizonte === h.id).map((a) => a.catalogo_id);
      if (ids.length === 0) return [];
      const acoes = ids.map((id) => {
        const a = this.plano.acao(id);
        if (!a) throw new Error(`ação ${id} ausente do catálogo`);
        return a;
      });
      const semPrazo = h.minutos === null || acoes.every((a) => a.horizonte === null);
      return [{
        horizonte: h.id,
        nome: h.nome,
        prazo_ate: semPrazo ? null : isoBrasilia(somarMinutos(criadoEm, h.minutos ?? 0)),
        acoes: acoes.map((a) => ({
          catalogo_id: a.catalogo_id,
          texto: a.texto,
          porque: a.porque ?? null,
          quem_executa: a.quem_executa ?? null,
          como_verificar: a.como_verificar ?? null,
          irreversivel: a.irreversivel ?? false,
          verificar: a.verificar ?? false,
          feita: false,
          feita_em: null,
          nota: null,
        })),
      }];
    });
  }

  private itemSimples(id: string) {
    const a = this.plano.acao(id);
    return { catalogo_id: id, texto: a?.texto ?? id, porque: a?.porque ?? a?.motivo ?? null };
  }

  private familia(codigo: string): Codigo {
    return { codigo, nome: this.conteudo.taxonomia.familias.find((f) => f.codigo === codigo)?.nome ?? codigo };
  }

  private estagio(codigo: string): Codigo {
    return { codigo, nome: this.conteudo.taxonomia.estagios.find((e) => e.codigo === codigo)?.nome ?? codigo };
  }

  private titulo(decisao: Decisao, analise: Analise | null): string {
    if (!analise) return TITULO_INDISPONIVEL;
    if (decisao.estado === 'inconclusivo') return TITULO_INCONCLUSIVO;
    const { tipo, familia } = decisao.classificacao;
    return (tipo || this.familia(familia).nome).slice(0, 80);
  }

  private modelo({ saida, simulada }: Analise): NonNullable<Cartao['modelo']> {
    const modo = saida.meta.motor === 'regras' ? 'regras' : saida.meta.motor === 'modelo' ? 'modelo' : 'misto';
    const nome = simulada ? 'pipeline-simulada' : saida.meta.modelo ?? 'classificador-regras';
    return { nome: nome.slice(0, 80), versao: `contrato ${saida.contrato}`, modo };
  }
}
