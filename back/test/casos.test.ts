import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarApp, limites } from '../src/app.js';
import { CalculadoraAssess } from '../src/assess/resultado.js';
import { migrar } from '../src/banco/migrar.js';
import { criarPool, type Pool } from '../src/banco/pool.js';
import { MontadorDeCartao } from '../src/cartao/montar.js';
import { Fila } from '../src/casos/fila.js';
import { RepositorioAvaliacoes, RepositorioCasos } from '../src/casos/repositorio.js';
import type { ConteudoCarregado } from '../src/conteudo/carregar.js';
import { semear } from '../src/conteudo/semear.js';
import type { EntradaAnalisar, EntradaRecomendar } from '../src/pipeline/contrato.js';
import { criarPipelineSimulada } from '../src/pipeline/simulada.js';
import { PipelineIndisponivel, type Pipeline } from '../src/pipeline/tipos.js';
import { CONTEUDO_DIR, conteudoReal, gravacao, lerJson, validadorDoCartao } from './apoio.js';

const databaseUrl = process.env.DATABASE_URL_TESTE;
if (databaseUrl && !/_teste(\?|$)/.test(databaseUrl)) {
  throw new Error('DATABASE_URL_TESTE precisa apontar para um banco cujo nome termina em _teste: o teste apaga o schema');
}
const MIGRACOES = new URL('../migracoes', import.meta.url).pathname;
const R03 = lerJson<{ relatos: { id: string; relato: string }[] }>('conteudo/conjunto-ouro/relatos.json').relatos.find((r) => r.id === 'R03')!.relato;
const PROTOCOLO = /^DCM-\d{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

const novoCaso = (extra: Record<string, unknown> = {}) => ({
  consentimento: { aceito: true, versao_texto: '1.0.0' },
  perfil: 'empresa',
  tipo_relato: 'pagamento',
  relato: R03,
  respostas: {
    pagamento_feito: 'sim', quando: 'hoje', meio_pagamento: 'boleto',
    pediu_senha_codigo_ou_app: 'nao', canal_de_sempre: 'nao', dados_de_clientes: 'nao',
  },
  avaliacao: null,
  ...extra,
});

type Modo = 'simulada' | 'gravada' | 'fora_do_ar' | 'recomendar_fora_do_ar';

describe.skipIf(!databaseUrl)('casos e Assess (DATABASE_URL_TESTE)', () => {
  let pool: Pool;
  let carregado: ConteudoCarregado;
  let simulada: Pipeline;
  let modo: Modo = 'simulada';
  const chamadas: { analisar: EntradaAnalisar[]; recomendar: EntradaRecomendar[] } = { analisar: [], recomendar: [] };
  const validar = validadorDoCartao();

  const pipeline: Pipeline = {
    simulada: false,
    saude: async () => 'ok',
    analisar: async (entrada) => {
      chamadas.analisar.push(entrada);
      if (modo === 'fora_do_ar') throw new PipelineIndisponivel('/v1/analisar: HTTP 503');
      if (modo === 'simulada') return simulada.analisar(entrada);
      return { ...gravacao('R03').analisar, protocolo: entrada.protocolo };
    },
    recomendar: async (entrada) => {
      chamadas.recomendar.push(entrada);
      if (modo === 'recomendar_fora_do_ar') throw new PipelineIndisponivel('/v1/recomendar: tempo esgotado');
      return { ...gravacao('R03').recomendar!, protocolo: entrada.protocolo };
    },
  };

  let app: ReturnType<typeof criarApp>;
  let fila: Fila;
  const silencioso = { info: () => {}, warn: () => {}, error: () => {} };

  beforeAll(async () => {
    pool = criarPool(databaseUrl!);
    carregado = await conteudoReal();
    simulada = await criarPipelineSimulada(CONTEUDO_DIR);
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await migrar(pool, MIGRACOES);
    await semear(pool, carregado);
    app = criarApp({ pool, conteudo: carregado, origemFront: null, pipeline, limites: limites(1000, 1000, 100_000) });
    fila = new Fila(
      {
        casos: new RepositorioCasos(pool),
        avaliacoes: new RepositorioAvaliacoes(pool),
        montador: new MontadorDeCartao(carregado),
        assess: new CalculadoraAssess(carregado.conteudo),
        pipeline,
        log: silencioso,
      },
      { tentativas: 3, esperasMs: [0, 0], intervaloMs: 10, reservaMs: 60_000 },
    );
  });

  beforeEach(() => {
    modo = 'simulada';
    chamadas.analisar.length = 0;
    chamadas.recomendar.length = 0;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const criar = async (extra: Record<string, unknown> = {}) => {
    const res = await request(app).post('/api/v1/casos').send(novoCaso(extra));
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    return res.body.protocolo as string;
  };
  const processarTudo = async () => {
    while (await fila.processarProximo());
  };

  it('cria o caso, mostra a fila e responde 409 no cartão antes da análise', async () => {
    const protocolo = await criar({ relato: `${R03} meu cpf é 123.456.789-09` });
    expect(protocolo).toMatch(PROTOCOLO);
    const andamento = await request(app).get(`/api/v1/casos/${protocolo}/andamento`);
    expect(andamento.body).toMatchObject({ estado: 'na_fila', posicao_fila: 1, resumo: null, plano: [] });
    expect(andamento.body.linha_do_tempo.map((e: { evento: string }) => e.evento)).toEqual(['relato_recebido']);
    const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
    expect(cartao.status).toBe(409);
    expect(cartao.body.erro.codigo).toBe('em_analise');

    const { rows } = await pool.query('SELECT relato_mascarado FROM caso WHERE protocolo = $1', [protocolo]);
    expect(rows[0].relato_mascarado).toContain('[CPF]');
    expect(rows[0].relato_mascarado).not.toContain('123.456.789-09');
    await processarTudo();
    expect(chamadas.analisar[0]?.relato).toContain('[CPF]');
  });

  it('R03 com a pipeline simulada: cartão válido, score 70 e andamento com resumo', async () => {
    const protocolo = await criar();
    await processarTudo();
    const cartao = await request(app).get(`/api/v1/casos/${protocolo.toLowerCase().replaceAll('-', '')}/cartao`);
    expect(cartao.status).toBe(200);
    expect(validar(cartao.body), JSON.stringify(validar.errors)).toBe(true);
    expect(cartao.body).toMatchObject({ protocolo, estado: 'classificado', score: { valor: 70 }, progresso: { feitas: 0, total: 10 } });

    const andamento = await request(app).get(`/api/v1/casos/${protocolo}/andamento`);
    expect(andamento.body).toMatchObject({
      estado: 'concluido',
      posicao_fila: null,
      resumo: { estado_cartao: 'classificado', score: 70, faixa: 'alto', faca_agora: { catalogo_id: 'PIX-C03' } },
      proximo_prazo: { horizonte: 'contingencia', pendentes: 3 },
    });
    expect(andamento.body.linha_do_tempo.map((e: { evento: string }) => e.evento)).toEqual(['relato_recebido', 'analise_iniciada', 'cartao_gerado']);
  });

  it('marca e desmarca ações, mascara a nota e recusa ação fora do plano', async () => {
    const protocolo = await criar();
    await processarTudo();
    const marcar = (id: string, corpo: object) => request(app).put(`/api/v1/casos/${protocolo}/acoes/${id}`).send(corpo);

    const feita = await marcar('PIX-C03', { feita: true, nota: 'protocolo do banco 555, contato (11) 98765-4321' });
    expect(feita.status).toBe(200);
    expect(feita.body.acao).toMatchObject({ catalogo_id: 'PIX-C03', feita: true, nota: 'protocolo do banco 555, contato [TELEFONE]' });
    expect(feita.body.progresso).toEqual({ feitas: 1, total: 10 });

    expect((await marcar('PIX-C01', { feita: true })).body.progresso).toEqual({ feitas: 2, total: 10 });
    const desfeita = await marcar('PIX-C01', { feita: false });
    expect(desfeita.body.acao).toMatchObject({ feita: false, feita_em: null });
    expect((await marcar('PIX-C03', { feita: true })).body.acao.nota).toBe('protocolo do banco 555, contato [TELEFONE]');

    expect((await marcar('PIX-C05', { feita: true })).status).toBe(404);
    expect((await marcar('PIX-C03', { feita: 'sim' })).status).toBe(400);
    expect((await marcar('PIX-C03', { feita: true, nota: 'x'.repeat(281) })).status).toBe(400);

    const andamento = await request(app).get(`/api/v1/casos/${protocolo}/andamento`);
    expect(andamento.body.linha_do_tempo.slice(-3).map((e: { evento: string }) => e.evento)).toEqual(['acao_feita', 'acao_desfeita', 'acao_feita']);
    expect(andamento.body.proximo_prazo).toMatchObject({ horizonte: 'contingencia', pendentes: 2 });
    const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
    expect(cartao.body.plano[0].acoes[0]).toMatchObject({ catalogo_id: 'PIX-C03', feita: true });
    expect(validar(cartao.body)).toBe(true);
  });

  it('pipeline do Jaime gravada: usa o /v1/recomendar, filtra pelas respostas e não manda o protocolo', async () => {
    modo = 'gravada';
    const protocolo = await criar();
    await processarTudo();
    expect(chamadas.analisar[0]).toMatchObject({ contrato: '0.1', contexto: { meio_pagamento: 'boleto' } });
    expect(chamadas.analisar[0]?.protocolo).not.toBe(protocolo);
    expect(chamadas.recomendar[0]?.score).toEqual({ valor: 61, faixa: 'alto' });
    const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
    const ids = cartao.body.plano.flatMap((h: { acoes: { catalogo_id: string }[] }) => h.acoes.map((a) => a.catalogo_id));
    expect(ids).not.toContain('PIX-C05');
    expect(ids).not.toContain('PIX-I07');
    expect(cartao.body.modelo).toEqual({ nome: 'classificador-regras', versao: 'contrato 0.1', modo: 'regras' });
  });

  it('falha no /v1/recomendar não derruba o caso: o back monta o plano', async () => {
    modo = 'recomendar_fora_do_ar';
    const protocolo = await criar();
    await processarTudo();
    const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
    expect(cartao.body).toMatchObject({ estado: 'classificado', faca_agora: { catalogo_id: 'PIX-C03' } });
  });

  it('pipeline fora do ar: 3 tentativas e depois cartão inconclusivo por indisponibilidade', async () => {
    modo = 'fora_do_ar';
    const protocolo = await criar();
    expect(await fila.processarProximo()).toBe(true);
    expect((await request(app).get(`/api/v1/casos/${protocolo}/andamento`)).body.estado).toBe('analisando');
    await processarTudo();
    expect(chamadas.analisar).toHaveLength(3);
    expect(new Set(chamadas.analisar.map((c) => c.protocolo)).size).toBe(1);
    const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
    expect(validar(cartao.body), JSON.stringify(validar.errors)).toBe(true);
    expect(cartao.body).toMatchObject({ estado: 'inconclusivo', abstencao: { motivo: 'analise_indisponivel' }, modelo: null });
  });

  it('dois trabalhadores não pegam o mesmo caso', async () => {
    await criar();
    await criar();
    const outra = new Fila(
      {
        casos: new RepositorioCasos(pool),
        avaliacoes: new RepositorioAvaliacoes(pool),
        montador: new MontadorDeCartao(carregado),
        assess: new CalculadoraAssess(carregado.conteudo),
        pipeline,
        log: silencioso,
      },
      { tentativas: 3, esperasMs: [0], intervaloMs: 10, reservaMs: 60_000 },
    );
    await Promise.all([processarTudo(), (async () => { while (await outra.processarProximo()); })()]);
    expect(chamadas.analisar).toHaveLength(2);
    expect(new Set(chamadas.analisar.map((c) => c.protocolo)).size).toBe(2);
  });

  it('a fila em segundo plano processa o caso assim que é avisada', async () => {
    fila.iniciar();
    try {
      const protocolo = await criar();
      fila.avisar();
      for (let i = 0; i < 100; i++) {
        if ((await request(app).get(`/api/v1/casos/${protocolo}/andamento`)).body.estado === 'concluido') break;
        await new Promise((ok) => setTimeout(ok, 20));
      }
      expect((await request(app).get(`/api/v1/casos/${protocolo}/andamento`)).body.estado).toBe('concluido');
    } finally {
      await fila.parar();
    }
  });

  it.each([
    ['sem consentimento', { consentimento: { aceito: false, versao_texto: '1.0.0' } }],
    ['relato vazio', { relato: '' }],
    ['relato só com números', { relato: '123 456' }],
    ['relato longo demais', { relato: 'a'.repeat(4001) }],
    ['resposta fora da lista', { respostas: { meio_pagamento: 'dinheiro' } }],
    ['campo desconhecido', { score: 10 }],
    ['código de avaliação malformado', { avaliacao: 'AVA-1' }],
  ])('POST /casos recusa %s', async (_nome, extra) => {
    const res = await request(app).post('/api/v1/casos').send(novoCaso(extra));
    expect(res.status).toBe(400);
    expect(res.body.erro.codigo).toBe('entrada_invalida');
  });

  it.each(['DCM-2026-000123', 'DCM-2026-AAAA-BBBB', 'qualquer'])('protocolo %s responde 404 sem dizer o motivo', async (protocolo) => {
    const res = await request(app).get(`/api/v1/casos/${protocolo}/andamento`);
    expect(res.status).toBe(404);
    expect(res.body.erro.mensagem).toBe('Protocolo não encontrado.');
  });

  describe('Assess', () => {
    const triagem = (nivel: number | 'nao_sei') =>
      Object.fromEntries(carregado.conteudo.questionario.camadas[0]!.perguntas.map((id) => [id, nivel]));
    const aprofundamento = (nivel: number) =>
      Object.fromEntries(carregado.conteudo.questionario.camadas[1]!.perguntas.map((id) => [id, nivel]));

    it('questionário para a tela não expõe famílias nem ações', async () => {
      const res = await request(app).get('/api/v1/assess/questionario');
      expect(res.status).toBe(200);
      expect(res.body.perguntas).toHaveLength(carregado.conteudo.questionario.perguntas.length);
      expect(Object.keys(res.body.perguntas[0]).sort()).toEqual(
        ['admite_nao_se_aplica', 'camada', 'critica', 'funcao', 'id', 'lacuna', 'ordem', 'peso', 'referencias', 'texto'],
      );
      expect(res.body.escala_resposta.niveis).toHaveLength(5);
    });

    it('cria, bloqueia a camada 2 com triagem fraca e consulta pelo código', async () => {
      const criado = await request(app).post('/api/v1/assess').send({ perfil: 'empresa', camada: 1, respostas: triagem(1) });
      expect(criado.status).toBe(201);
      expect(criado.body.codigo).toMatch(/^AVA-\d{4}-/);
      expect(criado.body.camadas).toEqual({ apresentadas: [1], camada_2_liberada: false });
      const bloqueado = await request(app).patch(`/api/v1/assess/${criado.body.codigo}`).send({ camada: 2, respostas: aprofundamento(4) });
      expect(bloqueado.status).toBe(409);
      expect(bloqueado.body.erro.codigo).toBe('camada_bloqueada');
      const consulta = await request(app).get(`/api/v1/assess/${criado.body.codigo.toLowerCase()}`);
      expect(consulta.body).toEqual(criado.body);
    });

    it('camada 2 liberada recalcula com as 25 perguntas, e o caso usa o M da família', async () => {
      const criado = await request(app).post('/api/v1/assess').send({ perfil: 'empresa', camada: 1, respostas: { ...triagem(4), Q23: 'nao_sei' } });
      expect(criado.body.camadas.camada_2_liberada).toBe(true);
      const completo = await request(app).patch(`/api/v1/assess/${criado.body.codigo}`).send({ camada: 2, respostas: aprofundamento(4) });
      expect(completo.status).toBe(200);
      expect(completo.body).toMatchObject({ camadas: { apresentadas: [1, 2] }, respondidas: 25, motivo: 'calculado', lacunas_criticas: ['Q23'] });

      const protocolo = await criar({ avaliacao: criado.body.codigo });
      await processarTudo();
      const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
      expect(cartao.body.score.M).toBe(completo.body.M_por_familia.F1);
      expect(cartao.body.score.M_origem).toMatchObject({ motivo: 'calculado', avaliacao: criado.body.codigo });
    });

    it('código de avaliação inexistente no caso vale como sem formulário', async () => {
      const protocolo = await criar({ avaliacao: 'AVA-2026-ZZZZ-ZZZZ' });
      await processarTudo();
      const cartao = await request(app).get(`/api/v1/casos/${protocolo}/cartao`);
      expect(cartao.body.score.M_origem).toEqual({ motivo: 'sem_formulario', avaliacao: null, piso_aplicado_por: [] });
    });

    it.each([
      ['nível fora da escala', { perfil: 'empresa', respostas: { Q01: 5 } }],
      ['pergunta da camada 2 na triagem', { perfil: 'empresa', respostas: { Q02: 4 } }],
      ['pergunta inexistente', { perfil: 'empresa', respostas: { Q99: 4 } }],
      ['"não se aplica" onde não cabe', { perfil: 'empresa', respostas: { Q01: 'nao_se_aplica' } }],
    ])('recusa %s', async (_nome, corpo) => {
      const res = await request(app).post('/api/v1/assess').send(corpo);
      expect(res.status).toBe(400);
    });
  });

  it('limite de uso por IP devolve 429', async () => {
    const limitado = criarApp({ pool, conteudo: carregado, origemFront: null, pipeline, limites: limites(1, 1, 1000) });
    expect((await request(limitado).post('/api/v1/casos').send(novoCaso())).status).toBe(202);
    const segundo = await request(limitado).post('/api/v1/casos').send(novoCaso());
    expect(segundo.status).toBe(429);
    expect(segundo.body.erro.codigo).toBe('limite_excedido');
    expect(segundo.headers['retry-after']).toBeDefined();
    await processarTudo();
  });
});
