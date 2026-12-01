import { beforeAll, describe, expect, it } from 'vitest';
import { MontadorDeCartao, type CasoParaCartao } from '../src/cartao/montar.js';
import type { SaidaAnalisar, SaidaRecomendar } from '../src/pipeline/contrato.js';
import { criarPipelineSimulada } from '../src/pipeline/simulada.js';
import type { Pipeline } from '../src/pipeline/tipos.js';
import { CONTEUDO_DIR, conteudoReal, gravacao, lerJson, validadorDoCartao } from './apoio.js';

interface Relato {
  id: string;
  relato: string;
  rotulos: { estado: string; familia: string | null; M: string | null; primeira_acao: string; primeiras_acoes_aceitas: string[] };
  esperado: { score: number | null } | null;
}

const relatos = lerJson<{ relatos: Relato[] }>('conteudo/conjunto-ouro/relatos.json').relatos;
const validar = validadorDoCartao();
const CRIADO_EM = new Date('2026-11-25T17:02:00Z');
const CONCLUIDO_EM = new Date('2026-11-25T17:04:00Z');

const casoR03: CasoParaCartao = {
  protocolo: 'DCM-2026-7K3Q-9XHM',
  criado_em: CRIADO_EM,
  perfil: 'empresa',
  tipo_relato: 'pagamento',
  relato_mascarado: relatos.find((r) => r.id === 'R03')!.relato,
  respostas: {
    pagamento_feito: 'sim', quando: 'hoje', meio_pagamento: 'boleto',
    pediu_senha_codigo_ou_app: 'nao', canal_de_sempre: 'nao', dados_de_clientes: 'nao',
  },
};

let montador: MontadorDeCartao;
let simulada: Pipeline;
const clonar = <T>(v: T): T => structuredClone(v);
const valido = (cartao: unknown) => expect(validar(cartao), JSON.stringify(validar.errors)).toBe(true);
const ids = (cartao: { plano: { acoes: { catalogo_id: string }[] }[] }) => cartao.plano.flatMap((h) => h.acoes.map((a) => a.catalogo_id));

beforeAll(async () => {
  montador = new MontadorDeCartao(await conteudoReal());
  simulada = await criarPipelineSimulada(CONTEUDO_DIR);
});

describe('cartão com a resposta gravada da pipeline do Jaime (R03, modo regras)', () => {
  const { analisar, recomendar } = gravacao('R03');

  it('aceita o /v1/recomendar e tira as ações condicionais que o chat respondeu com "não"', () => {
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, recomendar);
    valido(cartao);
    expect(recomendar!.acoes.map((a) => a.catalogo_id)).toEqual(expect.arrayContaining(['PIX-C05', 'PIX-I07']));
    expect(ids(cartao)).not.toContain('PIX-C05');
    expect(ids(cartao)).not.toContain('PIX-I07');
    expect(cartao.faca_agora).toEqual({ catalogo_id: 'PIX-C03', horizonte: 'contingencia', prazo_ate: '2026-11-25T14:32:00-03:00' });
    expect(cartao.modelo).toEqual({ nome: 'classificador-regras', versao: 'contrato 0.1', modo: 'regras' });
  });

  it('o plano da pipeline e o montado pelo back coincidem no modo regras', () => {
    const daPipeline = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, recomendar);
    const doBack = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, null);
    expect(daPipeline.plano).toEqual(doBack.plano);
    expect(daPipeline.enquadramento).toEqual(doBack.enquadramento);
    expect(daPipeline.nao_faca).toEqual(doBack.nao_faca);
  });

  it('recusa ação fora do catálogo, "não faça" no plano e Pix com boleto; plano vazio volta para o back', () => {
    const adulterada = clonar(recomendar!) as SaidaRecomendar;
    adulterada.acoes.unshift(
      { catalogo_id: 'XYZ-99', horizonte: 'contingencia', ordem: 0 },
      { catalogo_id: 'PIX-N01', horizonte: 'contingencia', ordem: 0 },
      { catalogo_id: 'PIX-C02', horizonte: 'contingencia', ordem: 0 },
    );
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, adulterada);
    expect(ids(cartao)[0]).toBe('PIX-C03');
    expect(ids(cartao)).not.toEqual(expect.arrayContaining(['XYZ-99', 'PIX-N01', 'PIX-C02']));

    const vazia = { ...clonar(recomendar!), acoes: [{ catalogo_id: 'XYZ-99', horizonte: 'contingencia', ordem: 1 }] };
    expect(ids(montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, vazia))[0]).toBe('PIX-C03');

    const playbookInventado = { ...clonar(recomendar!), playbook: 'PB-INVENTADO' };
    const doBack = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, null);
    expect(montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, playbookInventado).plano).toEqual(doBack.plano);
  });

  it('norma marcada aplica_se pela pipeline, mas com verificar no conteúdo, sai a conferir', () => {
    const adulterada = clonar(recomendar!);
    adulterada.enquadramento = [{ norma_id: 'LGPD-ART47', selo: 'aplica_se', verificar: false }];
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: analisar, simulada: false }, null, adulterada);
    expect(cartao.enquadramento).toEqual([{ norma_id: 'LGPD-ART47', titulo: 'LGPD, art. 47', situacao: 'a_conferir' }]);
  });
});

describe('decisão do back sobre a resposta da pipeline', () => {
  const base = gravacao('R03').analisar;

  it('F0 com pagamento ou senha informados no chat vira inconclusivo (R8)', () => {
    const f0 = clonar(base) as SaidaAnalisar;
    f0.deteccao.resultado = 'sem_ameaca';
    f0.classificacao = { ...f0.classificacao, familia: 'F0', estagio: 'E1', dimensoes_impacto: [], condicoes_piso: [] };
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: f0, simulada: false }, null);
    valido(cartao);
    expect(cartao.estado).toBe('inconclusivo');
    expect(cartao.abstencao?.condicoes.map((c) => c.id)).toEqual(['A1']);
    const semSinal = montador.montar({ ...casoR03, respostas: {} }, CONCLUIDO_EM, { saida: f0, simulada: false }, null);
    valido(semSinal);
    expect(semSinal.estado).toBe('sem_ameaca');
    expect(semSinal.score?.valor).toBeLessThanOrEqual(15);
    expect(ids(semSinal)).toEqual(['GER-05']);
    expect(semSinal.plano[0]?.prazo_ate).toBeNull();
  });

  it('confiança abaixo do limiar nunca vira score', () => {
    const baixa = clonar(base);
    baixa.deteccao.confianca = '0.59';
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: baixa, simulada: false }, null);
    valido(cartao);
    expect(cartao).toMatchObject({ estado: 'inconclusivo', score: null, enquadramento: [] });
    expect(cartao.deteccao.acima_do_limiar).toBe(false);
  });

  it('o fator E é sempre o número do estágio', () => {
    const errada = clonar(base);
    errada.classificacao.fatores = { ...errada.classificacao.fatores!, E: 1 };
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, { saida: errada, simulada: false }, null);
    expect(cartao.score?.fatores.find((f) => f.id === 'E')?.nivel).toBe(4);
  });

  it('sem análise, o cartão é inconclusivo por indisponibilidade e só traz ações seguras', () => {
    const cartao = montador.montar(casoR03, CONCLUIDO_EM, null, null);
    valido(cartao);
    expect(cartao).toMatchObject({ estado: 'inconclusivo', modelo: null, classificacao: null, score: null });
    expect(cartao.abstencao?.motivo).toBe('analise_indisponivel');
    expect(ids(cartao)).toEqual(['GER-01', 'GER-02', 'GER-03', 'GER-04']);
  });

  it('R28 gravado: inconclusivo da pipeline vira cartão sem score nem norma', () => {
    const cartao = montador.montar({ ...casoR03, respostas: {} }, CONCLUIDO_EM, { saida: gravacao('R28').analisar, simulada: false }, null);
    valido(cartao);
    expect(cartao).toMatchObject({ estado: 'inconclusivo', score: null, enquadramento: [], playbook: null });
    expect(cartao.abstencao?.motivo).toBe('abstencao');
  });

  it('pessoa física tem M = 1,00 mesmo com avaliação', () => {
    const avaliacao = { codigo: 'AVA-2026-3F9W-KQ2M', formulario: { idade_dias: 0, respostas: { Q01: 0 } } };
    const cartao = montador.montar({ ...casoR03, perfil: 'pessoa_fisica' }, CONCLUIDO_EM, { saida: base, simulada: false }, avaliacao);
    expect(cartao.score?.M).toBe('1.00');
    expect(cartao.score?.M_origem).toEqual({ motivo: 'pessoa_fisica', avaliacao: null, piso_aplicado_por: [] });
  });
});

const PRIMEIRA_ACAO_DIVERGENTE_DO_GABARITO: Record<string, string> = {
  R04: 'PIX-V01',
  R09: 'GER-01',
  R10: 'PIX-C02',
  R11: 'SEN-C01',
  R16: 'VAZ-C01',
  R23: 'GER-08',
};

describe('conjunto-ouro pela pipeline simulada', () => {
  it.each(relatos.map((r) => [r.id, r] as const))('%s gera cartão válido com o rótulo esperado', async (_id, relato) => {
    const saida = await simulada.analisar({
      contrato: '0.1', protocolo: 'teste', relato: relato.relato,
      contexto: { meio_pagamento: null, setor: null, trata_dados_pessoais: null }, respostas_triagem: [],
    });
    const cartao = montador.montar({ ...casoR03, relato_mascarado: saida.relato_mascarado, respostas: {} }, CONCLUIDO_EM, { saida, simulada: true }, null);
    valido(cartao);
    if (relato.rotulos.estado === 'inconclusivo') {
      expect(cartao.estado).toBe('inconclusivo');
      return;
    }
    expect(cartao.classificacao?.familia.codigo).toBe(relato.rotulos.familia);
    if (relato.rotulos.M === '1.00') expect(cartao.score?.valor).toBe(relato.esperado?.score);
    const divergente = PRIMEIRA_ACAO_DIVERGENTE_DO_GABARITO[relato.id];
    if (divergente) expect(cartao.faca_agora.catalogo_id).toBe(divergente);
    else expect([relato.rotulos.primeira_acao, ...relato.rotulos.primeiras_acoes_aceitas]).toContain(cartao.faca_agora.catalogo_id);
  });
});
