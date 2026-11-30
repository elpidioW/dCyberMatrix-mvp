import { decimal, EntradaInvalida } from '../regras/decimal.js';
import { FATORES, FUNCOES, type Conteudo, type MeioPagamento } from './tipos.js';

const ETAPAS_CALCULO = new Set(['formula', 'arredondamento', 'pisos', 'teto_familia', 'limite_maximo']);
const NORMA_MED = 'BCB-PIX-MED';
const CITA_MED = /\bMED\b/;

export interface ResultadoVerificacao {
  problemas: string[];
  avisos: string[];
}

export function verificarConteudo(conteudo: Conteudo): ResultadoVerificacao {
  const problemas: string[] = [];
  const avisos: string[] = [];
  const { taxonomia, regraScore, normas, catalogo, questionario } = conteudo;

  const familias = idsUnicos('taxonomia: família', taxonomia.familias.map((f) => f.codigo), problemas);
  const idsNormas = idsUnicos('normas: norma', normas.normas.map((n) => n.id), problemas);
  const acoes = idsUnicos('catálogo: ação', catalogo.acoes.map((a) => a.catalogo_id), problemas);
  const playbooks = idsUnicos('catálogo: playbook', catalogo.playbooks.map((p) => p.id), problemas);
  const perguntas = idsUnicos('questionário: pergunta', questionario.perguntas.map((q) => q.id), problemas);
  const lacunas = new Set(questionario.perguntas.map((q) => q.lacuna.id));
  const normaPorId = new Map(normas.normas.map((n) => [n.id, n]));

  const exigir = (onde: string, ids: readonly string[] | null | undefined, existentes: Set<string>, tipo: string) => {
    for (const id of ids ?? []) {
      if (!existentes.has(id)) problemas.push(`${onde}: ${tipo} ${id} não existe`);
    }
  };

  verificarDecimais(conteudo, problemas);
  verificarRegraScore(conteudo, problemas);

  for (const familia of taxonomia.familias) {
    exigir(`taxonomia ${familia.codigo}`, familia.normas, idsNormas, 'norma');
    exigir(`taxonomia ${familia.codigo}`, familia.playbooks, playbooks, 'playbook');
  }
  exigir('taxonomia abstenção', taxonomia.abstencao.acoes_permitidas, acoes, 'ação');

  for (const acao of catalogo.acoes) {
    const onde = `catálogo ${acao.catalogo_id}`;
    exigir(onde, acao.normas, idsNormas, 'norma');
    exigir(onde, acao.playbooks, playbooks, 'playbook');
    exigir(onde, acao.aciona_playbooks, playbooks, 'playbook');
    exigir(onde, acao.lacunas, lacunas, 'lacuna');
    const citaMed = (acao.normas ?? []).includes(NORMA_MED) || CITA_MED.test(`${acao.texto} ${acao.porque ?? ''}`);
    if (citaMed && !soPix(acao.meios_pagamento)) problemas.push(`${onde}: cita o MED, mas não é só Pix`);
    const normaAConferir = (acao.normas ?? []).find((id) => normaPorId.get(id)?.verificar);
    if (normaAConferir && !acao.verificar) {
      problemas.push(`${onde}: cita ${normaAConferir} (verificar: true), mas não está marcada com verificar`);
    }
  }

  for (const playbook of catalogo.playbooks) {
    const onde = `playbook ${playbook.id}`;
    exigir(onde, playbook.familias, familias, 'família');
    exigir(onde, [playbook.primeira_acao], acoes, 'ação');
    exigir(onde, (playbook.primeira_acao_condicional ?? []).map((c) => c.acao), acoes, 'ação');
    for (const ids of Object.values(playbook.acoes)) exigir(onde, ids, acoes, 'ação');
    for (const variante of playbook.variantes ?? []) {
      exigir(`${onde} variante ${variante.id}`, [...variante.acoes, ...(variante.prevencao ?? [])], acoes, 'ação');
    }
    exigir(onde, playbook.prevencao, acoes, 'ação');
    exigir(onde, playbook.nao_faca, acoes, 'ação');
    for (const encaminhamento of playbook.encaminhamentos) {
      exigir(`${onde} encaminhamento "${encaminhamento.destino}"`, encaminhamento.normas, idsNormas, 'norma');
      const citaMed =
        (encaminhamento.normas ?? []).includes(NORMA_MED) ||
        CITA_MED.test(`${encaminhamento.destino} ${encaminhamento.situacao} ${encaminhamento.observacao ?? ''}`);
      if (citaMed && !soPix(encaminhamento.meios_pagamento)) {
        problemas.push(`${onde} encaminhamento "${encaminhamento.destino}": cita o MED, mas não é só Pix`);
      }
    }
  }

  const camadaDaPergunta = new Map<string, number>();
  for (const camada of questionario.camadas) {
    exigir(`questionário camada ${camada.id}`, camada.perguntas, perguntas, 'pergunta');
    for (const id of camada.perguntas) {
      if (camadaDaPergunta.has(id)) problemas.push(`questionário: ${id} aparece em mais de uma camada`);
      camadaDaPergunta.set(id, camada.id);
    }
  }
  for (const pergunta of questionario.perguntas) {
    const onde = `questionário ${pergunta.id}`;
    exigir(onde, pergunta.acoes, acoes, 'ação');
    exigir(onde, pergunta.familias, familias, 'família');
    if (!(FUNCOES as readonly string[]).includes(pergunta.funcao)) problemas.push(`${onde}: função ${pergunta.funcao} desconhecida`);
    if (!Number.isInteger(pergunta.peso) || pergunta.peso <= 0) problemas.push(`${onde}: peso deve ser inteiro positivo`);
    if (camadaDaPergunta.get(pergunta.id) !== pergunta.camada) problemas.push(`${onde}: camada não bate com a lista de camadas`);
  }

  const registros = new Set<string>();
  let semRegistro = 0;
  for (const norma of normas.normas) {
    if (norma.registro_id === null) {
      semRegistro += 1;
    } else if (typeof norma.registro_id !== 'string' || norma.registro_id.trim() === '') {
      problemas.push(`normas ${norma.id}: registro_id deve ser texto não vazio ou null`);
    } else if (registros.has(norma.registro_id)) {
      problemas.push(`normas ${norma.id}: registro_id ${norma.registro_id} repetido`);
    } else {
      registros.add(norma.registro_id);
    }
  }
  if (semRegistro > 0) avisos.push(`${semRegistro} de ${normas.normas.length} normas ainda sem registro_id`);

  return { problemas, avisos };
}

function idsUnicos(onde: string, ids: string[], problemas: string[]): Set<string> {
  const vistos = new Set<string>();
  for (const id of ids) {
    if (vistos.has(id)) problemas.push(`${onde} ${id} repetida`);
    vistos.add(id);
  }
  return vistos;
}

function soPix(meios: MeioPagamento[] | undefined): boolean {
  return meios?.length === 1 && meios[0] === 'pix';
}

function verificarDecimais({ regraScore, taxonomia }: Conteudo, problemas: string[]): void {
  const m = regraScore.fator_m;
  const campos: [string, unknown][] = [
    ['regra-score multiplicador_escala', regraScore.multiplicador_escala],
    ...regraScore.fatores.map((f): [string, unknown] => [`regra-score peso de ${f.id}`, f.peso]),
    ['regra-score fator_m.base', m.base],
    ['regra-score fator_m.coeficiente', m.coeficiente],
    ['regra-score fator_m.minimo', m.minimo],
    ['regra-score fator_m.maximo', m.maximo],
    ['regra-score fator_m.sem_formulario', m.sem_formulario],
    ['regra-score fator_m.piso_lacuna_critica', m.piso_lacuna_critica],
    ['regra-score fator_m.limiar_camada_2', m.limiar_camada_2],
    ['regra-score confianca_deteccao.limiar', regraScore.confianca_deteccao.limiar],
    ['taxonomia abstencao.limiar_confianca', taxonomia.abstencao.limiar_confianca],
  ];
  for (const [onde, valor] of campos) {
    try {
      decimal(valor);
    } catch (erro) {
      if (!(erro instanceof EntradaInvalida)) throw erro;
      problemas.push(`${onde}: ${erro.message}`);
    }
  }
  if (regraScore.confianca_deteccao.limiar !== taxonomia.abstencao.limiar_confianca) {
    problemas.push('limiar de confiança diferente entre regra-score e taxonomia');
  }
}

function verificarRegraScore({ regraScore }: Conteudo, problemas: string[]): void {
  const ids = regraScore.fatores.map((f) => f.id);
  if (ids.length !== FATORES.length || FATORES.some((f) => !ids.includes(f))) {
    problemas.push(`regra-score: fatores devem ser exatamente ${FATORES.join(', ')}`);
  }
  for (const etapa of regraScore.ordem_calculo) {
    if (!ETAPAS_CALCULO.has(etapa)) problemas.push(`regra-score: etapa de cálculo desconhecida ${etapa}`);
  }
  const faixas = [...regraScore.faixas].sort((a, b) => a.minimo - b.minimo);
  let esperado = 0;
  for (const faixa of faixas) {
    if (faixa.minimo !== esperado) problemas.push(`regra-score: faixas não cobrem o valor ${esperado}`);
    esperado = faixa.maximo + 1;
  }
  if (esperado !== regraScore.limite_maximo + 1) problemas.push('regra-score: faixas não terminam no limite máximo');
}
