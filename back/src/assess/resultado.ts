import type { Conteudo, Pergunta, RespostaAssess } from '../conteudo/tipos.js';
import { dataBrasilia, diasEntre, isoBrasilia } from '../datas.js';
import { decimal } from '../regras/decimal.js';
import { calcularM, ehLacunaCritica, regraM, type Formulario, type RegraM } from '../regras/fator-m.js';

export interface Avaliacao {
  codigo: string;
  perfil: 'empresa' | 'pessoa_fisica';
  camadas: number[];
  respostas: Record<string, RespostaAssess>;
  versao_questionario: string;
  criado_em: Date;
  atualizado_em: Date;
}

const FAMILIAS_COM_M = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'];
const FAMILIA_SEM_LIGACAO = '';

export class CalculadoraAssess {
  private readonly regra: RegraM;
  private readonly perguntas: Map<string, Pergunta>;

  constructor(private readonly conteudo: Conteudo) {
    this.regra = regraM(conteudo.regraScore);
    this.perguntas = new Map(conteudo.questionario.perguntas.map((q) => [q.id, q]));
  }

  apresentadas(camadas: readonly number[]): string[] {
    return this.conteudo.questionario.camadas.filter((c) => camadas.includes(c.id)).flatMap((c) => c.perguntas);
  }

  formulario(avaliacao: Avaliacao, em: Date): Formulario {
    return {
      idade_dias: diasEntre(avaliacao.atualizado_em, em),
      apresentadas: this.apresentadas(avaliacao.camadas),
      respostas: avaliacao.respostas,
    };
  }

  calcular(avaliacao: Avaliacao) {
    const { questionario, catalogo } = this.conteudo;
    const formulario = this.formulario(avaliacao, avaliacao.atualizado_em);
    const geral = calcularM(this.regra, questionario.perguntas, formulario, FAMILIA_SEM_LIGACAO);
    const porFamilia = Object.fromEntries(
      FAMILIAS_COM_M.map((f) => [f, calcularM(this.regra, questionario.perguntas, formulario, f).M]),
    );
    const percentual = (valor: string | null) => (valor === null ? 0 : decimal(valor).times(100).toNumber());
    const nivel = (p: number) =>
      questionario.niveis_maturidade_por_funcao.find((n) => n.minimo_percentual <= p && p <= n.maximo_percentual)?.nivel ?? '';
    const maturidade = percentual(geral.m);

    const lacunas = (formulario.apresentadas ?? [])
      .filter((id) => {
        const r = avaliacao.respostas[id];
        return r === 'nao_sei' || (typeof r === 'number' && r <= 2);
      })
      .map((id) => this.lacuna(id, avaliacao.respostas[id]!))
      .sort((a, b) => Number(b.critica) - Number(a.critica) || b.peso - a.peso || a.nivel - b.nivel || a.ordem - b.ordem);

    const guide: {
      ordem: number; catalogo_id: string; texto: string; porque: string | null; esforco: string; prazo_dias: number;
      lacunas: string[]; prioridade: 'critica' | 'normal';
    }[] = [];
    for (const lacuna of lacunas) {
      for (const id of lacuna.acoes) {
        const existente = guide.find((g) => g.catalogo_id === id);
        if (existente) {
          existente.lacunas.push(lacuna.lacuna_id);
          if (lacuna.critica) existente.prioridade = 'critica';
          continue;
        }
        const acao = catalogo.acoes.find((a) => a.catalogo_id === id);
        if (!acao) continue;
        guide.push({
          ordem: guide.length + 1,
          catalogo_id: id,
          texto: acao.texto,
          porque: acao.porque ?? null,
          esforco: acao.esforco ?? '',
          prazo_dias: acao.prazo_dias ?? 30,
          lacunas: [lacuna.lacuna_id],
          prioridade: lacuna.critica ? 'critica' : 'normal',
        });
      }
    }

    return {
      codigo: avaliacao.codigo,
      perfil: avaliacao.perfil,
      criado_em: isoBrasilia(avaliacao.criado_em),
      atualizado_em: isoBrasilia(avaliacao.atualizado_em),
      valido_ate: dataBrasilia(new Date(avaliacao.atualizado_em.getTime() + this.regra.validadeDias * 86_400_000)),
      versao_questionario: avaliacao.versao_questionario,
      camadas: { apresentadas: [...avaliacao.camadas].sort(), camada_2_liberada: this.camada2Liberada(avaliacao) },
      aplicaveis: geral.aplicaveis,
      respondidas: geral.respondidas,
      motivo: geral.motivo,
      m: geral.m ?? '0.00',
      maturidade_percentual: maturidade,
      maturidade_nivel: nivel(maturidade),
      M_base: geral.M,
      M_por_familia: porFamilia,
      niveis_funcao: questionario.funcoes.map((f) => {
        const p = percentual(geral.niveis_funcao?.[f.id] ?? null);
        return { funcao: f.id, nome: f.nome, percentual: p, nivel: nivel(p) };
      }),
      lacunas_criticas: geral.lacunas_criticas,
      lacunas: lacunas.map(({ nivel: _n, ordem: _o, ...l }) => l),
      guide,
    };
  }

  camada2Liberada(avaliacao: Pick<Avaliacao, 'camadas' | 'respostas'>): boolean {
    if (avaliacao.camadas.includes(2)) return true;
    const triagem = { idade_dias: 0, apresentadas: this.apresentadas([1]), respostas: this.respostasDe(avaliacao.respostas, [1]) };
    return calcularM(this.regra, this.conteudo.questionario.perguntas, triagem, FAMILIA_SEM_LIGACAO).camada_2_liberada;
  }

  respostasDe(respostas: Record<string, RespostaAssess>, camadas: readonly number[]): Record<string, RespostaAssess> {
    const ids = new Set(this.apresentadas(camadas));
    return Object.fromEntries(Object.entries(respostas).filter(([id]) => ids.has(id)));
  }

  private lacuna(id: string, resposta: RespostaAssess) {
    const q = this.perguntas.get(id)!;
    const escala = this.conteudo.questionario.escala_resposta;
    const rotulo = resposta === 'nao_sei' ? escala.nao_sei.rotulo
      : resposta === 'nao_se_aplica' ? escala.nao_se_aplica.rotulo
      : escala.niveis.find((n) => n.nivel === resposta)?.rotulo ?? String(resposta);
    return {
      pergunta_id: id,
      lacuna_id: q.lacuna.id,
      descricao: q.lacuna.descricao,
      funcao: q.funcao,
      resposta,
      resposta_rotulo: rotulo,
      critica: q.critica && ehLacunaCritica(resposta),
      peso: q.peso,
      acoes: q.acoes,
      nivel: typeof resposta === 'number' ? resposta : 0,
      ordem: q.ordem,
    };
  }
}
