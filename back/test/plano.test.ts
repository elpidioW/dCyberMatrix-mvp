import { beforeAll, describe, expect, it } from 'vitest';
import { escolherPlaybook, MontadorDePlano, type Classificado, type RespostasChat } from '../src/cartao/plano.js';
import { conteudoReal } from './apoio.js';

const r03: Classificado = {
  familia: 'F1',
  estagio: 'E4',
  tipo: 'BEC / falso fornecedor',
  dimensoes_impacto: ['financeiro'],
  condicoes_piso: ['perda_financeira_em_andamento'],
};
const respostasR03: RespostasChat = {
  pagamento_feito: 'sim',
  quando: 'hoje',
  meio_pagamento: 'boleto',
  pediu_senha_codigo_ou_app: 'nao',
  canal_de_sempre: 'nao',
  dados_de_clientes: 'nao',
};

let montador: MontadorDePlano;
const ids = (plano: { acoes: { catalogo_id: string }[] }) => plano.acoes.map((a) => a.catalogo_id);

beforeAll(async () => {
  montador = new MontadorDePlano((await conteudoReal()).conteudo);
});

describe('plano do cartão', () => {
  it('R03 (boleto, sem senha, sem dados de clientes) sai como no exemplo do cartão', () => {
    const plano = montador.classificado(r03, respostasR03, 'boleto');
    expect(plano.playbook?.id).toBe('PB-PIX-BOLETO');
    expect(plano.acoes).toEqual([
      { catalogo_id: 'PIX-C03', horizonte: 'contingencia' },
      { catalogo_id: 'PIX-C01', horizonte: 'contingencia' },
      { catalogo_id: 'PIX-C04', horizonte: 'contingencia' },
      { catalogo_id: 'PIX-I01', horizonte: 'intervencao' },
      { catalogo_id: 'PIX-I02', horizonte: 'intervencao' },
      { catalogo_id: 'PIX-I03', horizonte: 'intervencao' },
      { catalogo_id: 'PIX-I04', horizonte: 'intervencao' },
      { catalogo_id: 'PIX-I05', horizonte: 'intervencao' },
      { catalogo_id: 'PIX-I06', horizonte: 'depois' },
      { catalogo_id: 'PIX-I08', horizonte: 'depois' },
    ]);
    expect(plano.encaminhamentos.some((e) => e.normas?.includes('BCB-PIX-MED'))).toBe(false);
  });

  it('com Pix, PIX-C02 vira a primeira ação e o MED entra nos encaminhamentos', () => {
    const plano = montador.classificado(r03, { ...respostasR03, meio_pagamento: 'pix' }, 'pix');
    expect(ids(plano)[0]).toBe('PIX-C02');
    expect(ids(plano)).toContain('PIX-C03');
    expect(plano.encaminhamentos.some((e) => e.normas?.includes('BCB-PIX-MED'))).toBe(true);
  });

  it.each(['nao_sei', undefined] as const)('meio de pagamento %s não traz a ação nem o encaminhamento só de Pix', (meio) => {
    const { meio_pagamento: _meio, ...semMeio } = respostasR03;
    const plano = montador.classificado(r03, meio ? { ...semMeio, meio_pagamento: meio } : semMeio, meio);
    expect(ids(plano)).not.toContain('PIX-C02');
    expect(ids(plano)[0]).toBe('PIX-C03');
    expect(plano.encaminhamentos.some((e) => e.meios_pagamento?.length)).toBe(false);
  });

  it.each([
    ['pediu_senha_codigo_ou_app', 'PIX-C05'],
    ['dados_de_clientes', 'PIX-I07'],
  ] as const)('%s decide se %s entra; "não sei" mantém', (campo, acao) => {
    for (const [resposta, entra] of [['sim', true], ['nao', false], ['nao_sei', true]] as const) {
      expect(ids(montador.classificado(r03, { ...respostasR03, [campo]: resposta }, 'boleto')).includes(acao)).toBe(entra);
    }
  });

  it('caso inconclusivo só tem as ações permitidas; GER-07 só com hipótese de site ou rede', () => {
    expect(ids(montador.inconclusivo(['F1', 'F0']))).toEqual(['GER-01', 'GER-02', 'GER-03', 'GER-04']);
    expect(ids(montador.inconclusivo(['F6', 'F0']))).toContain('GER-07');
    const plano = montador.inconclusivo([]);
    expect(plano.enquadramento).toEqual([]);
    expect(plano.prevencao).toEqual([]);
    expect(plano.limites.length).toBeGreaterThan(0);
  });

  it('sem ameaça traz só GER-05', () => {
    expect(ids(montador.semAmeaca())).toEqual(['GER-05']);
  });

  it.each([
    [{ ...r03, estagio: 'E1', condicoes_piso: [] }, 'boleto', ['PB-PIX-BOLETO', 'sem-pagamento']],
    [{ ...r03, estagio: 'E2', dimensoes_impacto: [] }, undefined, ['PB-SEN', 'so-clique']],
    [{ ...r03, estagio: 'E3' }, undefined, ['PB-SEN', null]],
    [{ ...r03, familia: 'F2', estagio: 'E4', dimensoes_impacto: ['disponibilidade'] }, undefined, ['PB-RAN', null]],
    [{ ...r03, familia: 'F4', estagio: 'E3' }, undefined, ['PB-VAZ', null]],
    [{ ...r03, familia: 'F6', estagio: 'E3' }, undefined, [null, null]],
  ] as const)('gatilho do playbook %#', (c, meio, esperado) => {
    expect(escolherPlaybook(c as Classificado, meio)).toEqual(esperado);
  });

  it('F2 sem sinal de ransomware fica só com as ações seguras do PB-RAN', () => {
    const plano = montador.classificado({ ...r03, familia: 'F2', estagio: 'E3', dimensoes_impacto: [], condicoes_piso: [] }, {}, undefined);
    expect(ids(plano)).toEqual(['RAN-C01', 'RAN-C03', 'GER-03']);
  });

  it('família sem playbook usa as ações gerais da família', () => {
    expect(ids(montador.classificado({ ...r03, familia: 'F6', estagio: 'E3' }, {}, undefined))).toEqual(['GER-07', 'GER-03']);
    expect(ids(montador.classificado({ ...r03, familia: 'F8', estagio: 'E4' }, {}, undefined))).toEqual(['GER-08', 'GER-09', 'GER-03']);
  });

  it('F8 com pagamento feito troca "não pague" (GER-08) por "não faça novos pagamentos" (GER-10)', () => {
    const f8 = { ...r03, familia: 'F8', estagio: 'E4' };
    expect(ids(montador.classificado(f8, { pagamento_feito: 'sim' }, undefined))).toEqual(['GER-10', 'GER-09', 'GER-03']);
    expect(ids(montador.classificado(f8, { pagamento_feito: 'nao_sei' }, undefined))).toEqual(['GER-08', 'GER-09', 'GER-03']);
    // o plano da pipeline não conhece a resposta do chat: a troca vale nos dois sentidos
    const daPipeline = [{ catalogo_id: 'GER-08', horizonte: 'contingencia' as const }, { catalogo_id: 'GER-10', horizonte: 'contingencia' as const }];
    expect(montador.filtrar(daPipeline, { pagamento_feito: 'sim' }, undefined).map((a) => a.catalogo_id)).toEqual(['GER-10']);
    expect(montador.filtrar(daPipeline, { pagamento_feito: 'nao' }, undefined).map((a) => a.catalogo_id)).toEqual(['GER-08']);
  });

  it('norma com verificar: true nunca sai como aplica_se; LGPD art. 46 só se aplica com dados pessoais', () => {
    const semDados = montador.classificado(r03, respostasR03, 'boleto').enquadramento;
    expect(semDados.every((e) => e.situacao === 'a_conferir')).toBe(true);
    const comDados = montador.classificado({ ...r03, dimensoes_impacto: ['financeiro', 'dados_pessoais'] }, respostasR03, 'boleto');
    expect(comDados.enquadramento[0]).toEqual({ norma_id: 'LGPD-ART46', situacao: 'aplica_se' });
    const { normas } = montador as unknown as { normas: Map<string, { verificar: boolean }> };
    for (const e of comDados.enquadramento) {
      if (normas.get(e.norma_id)?.verificar) expect(e.situacao).toBe('a_conferir');
    }
  });

  it('normas de comunicação de incidente só entram com dados pessoais', () => {
    const vaz = { ...r03, familia: 'F4', estagio: 'E4', dimensoes_impacto: ['confidencialidade'] };
    const sem = montador.classificado(vaz, {}, undefined).enquadramento.map((e) => e.norma_id);
    const com = montador.classificado({ ...vaz, dimensoes_impacto: ['dados_pessoais'] }, {}, undefined).enquadramento.map((e) => e.norma_id);
    expect(sem).not.toContain('LGPD-ART48');
    expect(com).toContain('LGPD-ART48');
  });

  it('nenhuma ação do plano fica fora do catálogo ou repetida', () => {
    for (const familia of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']) {
      for (const estagio of ['E0', 'E1', 'E2', 'E3', 'E4']) {
        const plano = montador.classificado({ ...r03, familia, estagio }, {}, 'pix');
        expect(plano.acoes.length).toBeGreaterThan(0);
        expect(new Set(ids(plano)).size).toBe(plano.acoes.length);
        for (const id of [...ids(plano), ...plano.prevencao, ...plano.nao_faca]) expect(montador.acao(id)).toBeDefined();
      }
    }
  });
});
