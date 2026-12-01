import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { conferirAnalise, conferirRecomendacao, RespostaForaDoContrato } from '../src/pipeline/contrato.js';
import { criarPipelineHttp } from '../src/pipeline/http.js';
import { PipelineIndisponivel } from '../src/pipeline/tipos.js';
import { contextoDoCaso, respostasTriagem } from '../src/casos/fila.js';
import { gravacao } from './apoio.js';

const pedido = {
  contrato: '0.1',
  protocolo: '00000000-0000-4000-8000-000000000000',
  relato: 'paguei um boleto',
  contexto: { meio_pagamento: 'boleto', setor: null, trata_dados_pessoais: null },
  respostas_triagem: [],
};

describe('conferência da resposta da pipeline', () => {
  it('aceita as respostas gravadas do /v1/analisar e do /v1/recomendar', () => {
    expect(() => conferirAnalise(gravacao('R03').analisar)).not.toThrow();
    expect(() => conferirAnalise(gravacao('R28').analisar)).not.toThrow();
    expect(() => conferirRecomendacao(gravacao('R03').recomendar)).not.toThrow();
  });

  it.each([
    ['contrato de outra versão', (r: any) => { r.contrato = '0.2'; }],
    ['família fora da taxonomia', (r: any) => { r.classificacao.familia = 'F9'; }],
    ['confiança como número', (r: any) => { r.deteccao.confianca = 0.91; }],
    ['fator acima de 4', (r: any) => { r.classificacao.fatores.I = 5; }],
    ['fator fracionário', (r: any) => { r.classificacao.fatores.D = 1.5; }],
    ['classificado sem fatores', (r: any) => { r.classificacao.fatores = null; }],
    ['classificado com abstenção', (r: any) => { r.classificacao.abstencao = { condicoes: ['A1'], hipoteses: [], pergunta_esclarecimento: 'x' }; }],
    ['condição de piso desconhecida', (r: any) => { r.classificacao.condicoes_piso = ['qualquer'] }],
    ['dimensão desconhecida', (r: any) => { r.classificacao.dimensoes_impacto = ['reputacao']; }],
  ])('recusa %s', (_nome, defeito) => {
    const resposta = structuredClone(gravacao('R03').analisar) as any;
    defeito(resposta);
    expect(() => conferirAnalise(resposta)).toThrow(RespostaForaDoContrato);
  });

  it('manda ao /v1/analisar só o que o chat afirmou, como frase, e o meio de pagamento no contexto', () => {
    const respostas = { pagamento_feito: 'sim', meio_pagamento: 'nao_sei', pediu_senha_codigo_ou_app: 'nao', dados_de_clientes: 'sim' } as const;
    expect(contextoDoCaso(respostas)).toEqual({ meio_pagamento: null, setor: null, trata_dados_pessoais: true });
    expect(contextoDoCaso({ meio_pagamento: 'pix' }).meio_pagamento).toBe('pix');
    expect(respostasTriagem(respostas).map((r) => r.id)).toEqual(['chat.pagamento_feito', 'chat.dados_de_clientes']);
  });
});

describe('cliente HTTP da pipeline', () => {
  let servidor: Server | undefined;
  afterEach(() => new Promise<void>((ok) => (servidor ? servidor.close(() => ok()) : ok())));

  async function pipelineFalsa(responder: (caminho: string, corpo: string) => { status: number; corpo: unknown; atrasoMs?: number }) {
    const recebidos: { caminho: string; corpo: unknown }[] = [];
    servidor = createServer((req, res) => {
      let corpo = '';
      req.on('data', (p) => (corpo += p));
      req.on('end', () => {
        recebidos.push({ caminho: req.url ?? '', corpo: corpo ? JSON.parse(corpo) : null });
        const r = responder(req.url ?? '', corpo);
        setTimeout(() => {
          res.writeHead(r.status, { 'Content-Type': 'application/json' });
          res.end(typeof r.corpo === 'string' ? r.corpo : JSON.stringify(r.corpo));
        }, r.atrasoMs ?? 0);
      });
    });
    await new Promise<void>((ok) => servidor!.listen(0, '127.0.0.1', () => ok()));
    const url = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`;
    return { recebidos, pipeline: criarPipelineHttp({ url, tempoLimiteMs: 200, usarRecomendar: true }) };
  }

  it('chama /v1/analisar e confere a resposta', async () => {
    const { pipeline, recebidos } = await pipelineFalsa(() => ({ status: 200, corpo: gravacao('R03').analisar }));
    expect((await pipeline.analisar(pedido)).classificacao.familia).toBe('F1');
    expect(recebidos).toEqual([{ caminho: '/v1/analisar', corpo: pedido }]);
  });

  it.each([
    ['5xx', { status: 503, corpo: { erro: 'x' } }],
    ['422', { status: 422, corpo: { erro: 'x' } }],
    ['corpo que não é JSON', { status: 200, corpo: '<html>' }],
    ['tempo esgotado', { status: 200, corpo: {}, atrasoMs: 1_000 }],
  ])('%s vira PipelineIndisponivel', async (_nome, resposta) => {
    const { pipeline } = await pipelineFalsa(() => resposta);
    await expect(pipeline.analisar(pedido)).rejects.toThrow(PipelineIndisponivel);
  });

  it('resposta fora do contrato é recusada', async () => {
    const { pipeline } = await pipelineFalsa(() => ({ status: 200, corpo: { ...gravacao('R03').analisar, contrato: '9' } }));
    await expect(pipeline.analisar(pedido)).rejects.toThrow(RespostaForaDoContrato);
  });

  it('saúde: ok com o contrato certo; indisponível se fora do ar', async () => {
    const { pipeline } = await pipelineFalsa(() => ({ status: 200, corpo: { contrato: '0.1', motor: 'regras' } }));
    expect(await pipeline.saude()).toBe('ok');
    const foraDoAr = criarPipelineHttp({ url: 'http://127.0.0.1:9', tempoLimiteMs: 200, usarRecomendar: false });
    expect(await foraDoAr.saude()).toBe('indisponivel');
    expect(foraDoAr.recomendar).toBeNull();
  });
});
