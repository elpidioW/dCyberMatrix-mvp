import { FUNCOES, type Funcao, type Pergunta, type RegraScoreDoc, type RespostaAssess } from '../conteudo/tipos.js';
import { arredondaCentesimo, Decimal, decimal, EntradaInvalida, textoDuasCasas } from './decimal.js';

export interface Formulario {
  idade_dias: number;
  apresentadas?: readonly string[];
  respostas: Readonly<Record<string, RespostaAssess>>;
}

export type MotivoM = 'calculado' | 'sem_formulario' | 'vencido' | 'cobertura_insuficiente';

export interface ResultadoM {
  M: string;
  motivo: MotivoM;
  m: string | null;
  aplicaveis: number;
  respondidas: number;
  niveis_funcao: Record<Funcao, string | null> | null;
  lacunas_criticas: string[];
  piso_aplicado_por: string[];
  camada_2_liberada: boolean;
}

export interface RegraM {
  base: Decimal;
  coeficiente: Decimal;
  minimo: Decimal;
  maximo: Decimal;
  semFormulario: Decimal;
  coberturaMinimaPercentual: number;
  validadeDias: number;
  pisoLacunaCritica: Decimal;
  pisoSoNasFamiliasLigadas: boolean;
  limiarCamada2: Decimal;
}

export function regraM(doc: RegraScoreDoc): RegraM {
  const m = doc.fator_m;
  return {
    base: decimal(m.base),
    coeficiente: decimal(m.coeficiente),
    minimo: decimal(m.minimo),
    maximo: decimal(m.maximo),
    semFormulario: decimal(m.sem_formulario),
    coberturaMinimaPercentual: m.cobertura_minima_percentual,
    validadeDias: m.validade_dias,
    pisoLacunaCritica: decimal(m.piso_lacuna_critica),
    pisoSoNasFamiliasLigadas: m.piso_so_nas_familias_ligadas,
    limiarCamada2: decimal(m.limiar_camada_2),
  };
}

export function calcularM(
  regra: RegraM,
  perguntas: readonly Pergunta[],
  formulario: Formulario | null,
  familia: string,
): ResultadoM {
  const neutro = (motivo: MotivoM, extra: Partial<Pick<ResultadoM, 'aplicaveis' | 'respondidas' | 'lacunas_criticas'>> = {}): ResultadoM => ({
    M: textoDuasCasas(regra.semFormulario),
    motivo,
    m: null,
    aplicaveis: extra.aplicaveis ?? 0,
    respondidas: extra.respondidas ?? 0,
    niveis_funcao: null,
    lacunas_criticas: extra.lacunas_criticas ?? [],
    piso_aplicado_por: [],
    camada_2_liberada: false,
  });

  if (formulario === null) return neutro('sem_formulario');
  if (formulario.idade_dias > regra.validadeDias) return neutro('vencido');

  const porId = new Map(perguntas.map((q) => [q.id, q]));
  const pergunta = (id: string): Pergunta => {
    const q = porId.get(id);
    if (!q) throw new EntradaInvalida(`pergunta desconhecida: ${id}`);
    return q;
  };
  const apresentadas = formulario.apresentadas?.length ? [...formulario.apresentadas] : perguntas.map((q) => q.id);
  const respostas = formulario.respostas;
  validarRespostas(apresentadas, respostas, pergunta);

  const aplicaveis = apresentadas.filter((id) => respostas[id] !== 'nao_se_aplica');
  const respondidas = aplicaveis.filter((id) => Object.hasOwn(respostas, id));
  const lacunas = respondidas
    .filter((id) => pergunta(id).critica && ehLacunaCritica(respostas[id]))
    .sort();

  if (aplicaveis.length === 0 || respondidas.length * 100 < regra.coberturaMinimaPercentual * aplicaveis.length) {
    return neutro('cobertura_insuficiente', {
      aplicaveis: aplicaveis.length,
      respondidas: respondidas.length,
      lacunas_criticas: lacunas,
    });
  }

  const nota = (id: string): Decimal => {
    const r = respostas[id];
    return typeof r === 'number' ? new Decimal(r).dividedBy(4) : new Decimal(0);
  };
  const media = (ids: string[]): Decimal | null => {
    const pesoTotal = ids.reduce((t, id) => t.plus(pergunta(id).peso), new Decimal(0));
    if (pesoTotal.isZero()) return null;
    return ids.reduce((t, id) => t.plus(nota(id).times(pergunta(id).peso)), new Decimal(0)).dividedBy(pesoTotal);
  };

  const m = media(respondidas) ?? new Decimal(0);
  let M = arredondaCentesimo(regra.base.minus(regra.coeficiente.times(m)));
  const pisoPor = lacunas.filter((id) => !regra.pisoSoNasFamiliasLigadas || pergunta(id).familias.includes(familia));
  if (pisoPor.length > 0 && M.lessThan(regra.pisoLacunaCritica)) M = regra.pisoLacunaCritica;
  if (M.lessThan(regra.minimo) || M.greaterThan(regra.maximo)) {
    throw new EntradaInvalida(`M calculado ${M.toString()} fora da faixa`);
  }

  const niveis = Object.fromEntries(
    FUNCOES.map((funcao) => {
      const valor = media(respondidas.filter((id) => pergunta(id).funcao === funcao));
      return [funcao, valor === null ? null : textoDuasCasas(valor)];
    }),
  ) as Record<Funcao, string | null>;

  return {
    M: textoDuasCasas(M),
    motivo: 'calculado',
    m: textoDuasCasas(m),
    aplicaveis: aplicaveis.length,
    respondidas: respondidas.length,
    niveis_funcao: niveis,
    lacunas_criticas: lacunas,
    piso_aplicado_por: pisoPor,
    camada_2_liberada: m.greaterThanOrEqualTo(regra.limiarCamada2),
  };
}

export function ehLacunaCritica(resposta: RespostaAssess | undefined): boolean {
  return resposta === 'nao_sei' || (typeof resposta === 'number' && resposta <= 1);
}

function validarRespostas(
  apresentadas: string[],
  respostas: Readonly<Record<string, RespostaAssess>>,
  pergunta: (id: string) => Pergunta,
): void {
  for (const id of [...apresentadas, ...Object.keys(respostas)]) pergunta(id);
  for (const [id, resposta] of Object.entries(respostas)) {
    if (!apresentadas.includes(id)) throw new EntradaInvalida(`resposta para pergunta não apresentada: ${id}`);
    const valida =
      resposta === 'nao_sei' ||
      resposta === 'nao_se_aplica' ||
      (typeof resposta === 'number' && Number.isInteger(resposta) && resposta >= 0 && resposta <= 4);
    if (!valida) throw new EntradaInvalida(`resposta inválida em ${id}: ${JSON.stringify(resposta)}`);
    if (resposta === 'nao_se_aplica' && !pergunta(id).admite_nao_se_aplica) {
      throw new EntradaInvalida(`${id} não admite "Não se aplica"`);
    }
  }
}
