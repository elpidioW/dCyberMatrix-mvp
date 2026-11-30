import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { carregarConteudo, ConteudoInvalido, lerJsonSemPontoFlutuante } from '../src/conteudo/carregar.js';
import { situacaoNorma, valeParaMeio } from '../src/conteudo/regras.js';
import { ARQUIVOS, type Conteudo } from '../src/conteudo/tipos.js';
import { verificarConteudo } from '../src/conteudo/verificar.js';
import { conteudoReal } from './apoio.js';

const copia = async (): Promise<Conteudo> => structuredClone((await conteudoReal()).conteudo);
const acao = (c: Conteudo, id: string) => c.catalogo.acoes.find((a) => a.catalogo_id === id)!;
const playbook = (c: Conteudo, id: string) => c.catalogo.playbooks.find((p) => p.id === id)!;

describe('carga do conteúdo', () => {
  it('carrega os cinco arquivos com versão e hash', async () => {
    const { arquivos, conteudo } = await conteudoReal();
    expect(Object.keys(arquivos).sort()).toEqual(Object.keys(ARQUIVOS).sort());
    for (const a of Object.values(arquivos)) {
      expect(a.versao).toMatch(/^\d+\.\d+\.\d+$/);
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(conteudo.catalogo.acoes.length).toBeGreaterThan(100);
    expect(conteudo.questionario.perguntas).toHaveLength(25);
  });

  it('o conteúdo atual não tem problema', async () => {
    expect(verificarConteudo(await copia()).problemas).toEqual([]);
  });

  it('avisa quando há normas sem registro_id', async () => {
    const { conteudo } = await conteudoReal();
    const pendentes = conteudo.normas.normas.filter((n) => n.registro_id === null).length;
    const { avisos } = verificarConteudo(await copia());
    if (pendentes > 0) expect(avisos).toContain(`${pendentes} de ${conteudo.normas.normas.length} normas ainda sem registro_id`);
  });

  it('mantém os decimais como texto', async () => {
    const { regraScore } = (await conteudoReal()).conteudo;
    expect(regraScore.fatores.map((f) => f.peso)).toEqual(['0.30', '0.25', '0.20', '0.15', '0.10']);
    expect(regraScore.fator_m.base).toBe('1.15');
    expect(regraScore.confianca_deteccao.limiar).toBe('0.60');
  });

  it('recusa número decimal no JSON, inclusive 1.0', () => {
    expect(() => lerJsonSemPontoFlutuante('{"peso": 0.30}', 'x.json')).toThrow(ConteudoInvalido);
    expect(() => lerJsonSemPontoFlutuante('{"M": 1.0}', 'x.json')).toThrow(/M = 1.0/);
    expect(() => lerJsonSemPontoFlutuante('{"x": 1e2}', 'x.json')).toThrow(ConteudoInvalido);
    expect(lerJsonSemPontoFlutuante('{"peso": "0.30", "nivel": 4}', 'x.json')).toEqual({ peso: '0.30', nivel: 4 });
  });

  it('acusa arquivo ausente, JSON quebrado e decimal como número', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'conteudo-'));
    const { conteudo } = await conteudoReal();
    for (const [chave, arquivo] of Object.entries(ARQUIVOS)) {
      if (chave === 'normas') continue;
      await mkdir(dirname(join(dir, arquivo)), { recursive: true });
      let texto = JSON.stringify(conteudo[chave as keyof Conteudo]);
      if (chave === 'regraScore') texto = texto.replace('"peso":"0.30"', '"peso":0.30');
      if (chave === 'questionario') texto = texto.slice(0, -1);
      await writeFile(join(dir, arquivo), texto);
    }
    const erro = await carregarConteudo(dir).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ConteudoInvalido);
    const problemas = (erro as ConteudoInvalido).problemas.join('\n');
    expect(problemas).toMatch(/normas\/normas\.json: não foi possível ler/);
    expect(problemas).toMatch(/assess\/questionario\.json: JSON inválido/);
    expect(problemas).toMatch(/score\/regra-score\.json: número decimal deve ser texto \(peso = 0\.30\)/);
  });
});

describe('defeitos injetados no conteúdo são detectados', () => {
  const casos: [string, (c: Conteudo) => void, RegExp][] = [
    ['ação inexistente no playbook', (c) => playbook(c, 'PB-PIX-BOLETO').acoes.contingencia!.push('PIX-C99'), /PB-PIX-BOLETO: ação PIX-C99 não existe/],
    ['primeira ação inexistente', (c) => { playbook(c, 'PB-RAN').primeira_acao = 'RAN-C99'; }, /ação RAN-C99 não existe/],
    ['ação de prevenção inexistente na pergunta', (c) => c.questionario.perguntas[0]!.acoes.push('PV-99'), /Q01: ação PV-99 não existe/],
    ['norma inexistente na família', (c) => c.taxonomia.familias[0]!.normas.push('LEI-0000'), /norma LEI-0000 não existe/],
    ['norma inexistente na ação', (c) => { acao(c, 'PIX-C01').normas = ['LEI-0000']; }, /PIX-C01: norma LEI-0000 não existe/],
    ['família inexistente na pergunta', (c) => c.questionario.perguntas[0]!.familias.push('F9'), /família F9 não existe/],
    ['ação permitida na abstenção inexistente', (c) => c.taxonomia.abstencao.acoes_permitidas.push('GER-99'), /abstenção: ação GER-99 não existe/],
    ['catalogo_id repetido', (c) => c.catalogo.acoes.push({ ...acao(c, 'PIX-C01') }), /ação PIX-C01 repetida/],
    ['MED em ação de boleto', (c) => { acao(c, 'PIX-C02').meios_pagamento = ['pix', 'boleto']; }, /PIX-C02: cita o MED, mas não é só Pix/],
    ['MED citado só no texto', (c) => { acao(c, 'PIX-C04').texto += ' Peça a devolução pelo MED.'; }, /PIX-C04: cita o MED/],
    ['MED em encaminhamento sem meio', (c) => { delete playbook(c, 'PB-PIX-BOLETO').encaminhamentos[1]!.meios_pagamento; }, /encaminhamento .*MED.*não é só Pix/],
    ['norma a conferir em ação sem verificar', (c) => { acao(c, 'PIX-I01').verificar = false; }, /PIX-I01: cita CP-ART171-P2A \(verificar: true\)/],
    ['peso como número', (c) => { (c.regraScore.fatores[0] as { peso: unknown }).peso = 0.3; }, /peso de I: decimal deve vir como texto/],
    ['M sem formulário como número', (c) => { (c.regraScore.fator_m as { sem_formulario: unknown }).sem_formulario = 1; }, /sem_formulario: decimal deve vir como texto/],
    ['limiares divergentes', (c) => { c.taxonomia.abstencao.limiar_confianca = '0.70'; }, /limiar de confiança diferente/],
    ['fator a menos', (c) => { c.regraScore.fatores.pop(); }, /fatores devem ser exatamente/],
    ['buraco entre faixas', (c) => { c.regraScore.faixas[1]!.minimo = 31; }, /faixas não cobrem o valor 30/],
    ['etapa de cálculo desconhecida', (c) => c.regraScore.ordem_calculo.push('bonus'), /etapa de cálculo desconhecida bonus/],
    ['registro_id repetido', (c) => { c.normas.normas[0]!.registro_id = 'X1'; c.normas.normas[1]!.registro_id = 'X1'; }, /registro_id X1 repetido/],
    ['registro_id vazio', (c) => { c.normas.normas[0]!.registro_id = ' '; }, /registro_id deve ser texto não vazio/],
    ['pergunta em duas camadas', (c) => c.questionario.camadas[1]!.perguntas.push('Q01'), /Q01 aparece em mais de uma camada/],
    ['peso de pergunta zero', (c) => { c.questionario.perguntas[0]!.peso = 0; }, /Q01: peso deve ser inteiro positivo/],
  ];

  it.each(casos)('%s', async (_nome, defeito, mensagem) => {
    const conteudo = await copia();
    defeito(conteudo);
    expect(verificarConteudo(conteudo).problemas.join('\n')).toMatch(mensagem);
  });
});

describe('regras de exibição do conteúdo', () => {
  it('norma com verificar: true nunca sai como "aplica-se"', async () => {
    const { normas } = (await conteudoReal()).conteudo.normas;
    for (const norma of normas) {
      expect(situacaoNorma(norma)).toBe(norma.verificar ? 'a_conferir' : 'aplica_se');
    }
    expect(normas.some((n) => n.verificar)).toBe(true);
  });

  it('MED só quando o meio é Pix', async () => {
    const c = (await conteudoReal()).conteudo;
    const medPix = acao(c, 'PIX-C02');
    const banco = acao(c, 'PIX-C03');
    expect(valeParaMeio(medPix, 'pix')).toBe(true);
    for (const meio of ['boleto', 'transferencia', 'cartao', 'nao_sei', undefined] as const) {
      expect(valeParaMeio(medPix, meio)).toBe(false);
      expect(valeParaMeio(banco, meio)).toBe(true);
    }
    const encaminhamentoMed = playbook(c, 'PB-PIX-BOLETO').encaminhamentos.find((e) => e.normas?.includes('BCB-PIX-MED'))!;
    expect(valeParaMeio(encaminhamentoMed, 'pix')).toBe(true);
    expect(valeParaMeio(encaminhamentoMed, 'boleto')).toBe(false);
  });

  it('ação sem meio de pagamento vale para qualquer meio', async () => {
    expect(valeParaMeio(acao((await conteudoReal()).conteudo, 'PIX-C01'), 'boleto')).toBe(true);
  });
});
