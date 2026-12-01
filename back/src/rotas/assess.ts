import { Router } from 'express';
import type { Avaliacao, CalculadoraAssess } from '../assess/resultado.js';
import { gerarCodigo, normalizarCodigo } from '../casos/codigo.js';
import type { RepositorioAvaliacoes } from '../casos/repositorio.js';
import type { Conteudo, RespostaAssess } from '../conteudo/tipos.js';
import { ErroHttp } from '../erros.js';
import { limitarPorIp, type Limite } from '../limite.js';
import { EntradaInvalida } from '../regras/decimal.js';
import { ESQUEMA_ATUALIZAR_ASSESS, ESQUEMA_NOVO_ASSESS, validador } from '../validacao.js';

type Respostas = Record<string, RespostaAssess>;

const validarNovo = validador<{ perfil: Avaliacao['perfil']; respostas: Respostas }>(ESQUEMA_NOVO_ASSESS);
const validarAtualizacao = validador<{ camada: 1 | 2; respostas: Respostas }>(ESQUEMA_ATUALIZAR_ASSESS);

export interface LimitesAssess {
  criar: Limite;
  consultar: Limite;
}

export function rotasAssess(
  conteudo: Conteudo,
  calculadora: CalculadoraAssess,
  avaliacoes: RepositorioAvaliacoes,
  limites: LimitesAssess,
): Router {
  const questionario = questionarioParaTela(conteudo);
  const consultar = limitarPorIp('consultar', limites.consultar);

  function conferir(camadas: number[], respostas: Respostas): void {
    const agora = new Date();
    try {
      calculadora.calcular({ codigo: '', perfil: 'empresa', camadas, respostas, versao_questionario: '', criado_em: agora, atualizado_em: agora });
    } catch (erro) {
      if (erro instanceof EntradaInvalida) throw new ErroHttp(400, 'entrada_invalida', erro.message);
      throw erro;
    }
  }

  async function avaliacaoDo(codigo: unknown): Promise<Avaliacao> {
    const normalizado = typeof codigo === 'string' ? normalizarCodigo(codigo, 'AVA') : null;
    const avaliacao = normalizado && (await avaliacoes.porCodigo(normalizado));
    if (!avaliacao) throw new ErroHttp(404, 'nao_encontrado', 'Avaliação não encontrada.');
    return avaliacao;
  }

  return Router()
    .get('/assess/questionario', consultar, (_req, res) => {
      res.json(questionario);
    })
    .post('/assess', limitarPorIp('criar_assess', limites.criar), async (req, res) => {
      const corpo = validarNovo(req.body);
      conferir([1], corpo.respostas);
      const avaliacao = await avaliacoes.criar(
        { perfil: corpo.perfil, camadas: [1], respostas: corpo.respostas, versao_questionario: conteudo.questionario.versao },
        () => gerarCodigo('AVA'),
      );
      res.status(201).json(calculadora.calcular(avaliacao));
    })
    .patch('/assess/:codigo', consultar, async (req, res) => {
      const corpo = validarAtualizacao(req.body);
      const atual = await avaliacaoDo(req.params.codigo);
      if (corpo.camada === 2 && !calculadora.camada2Liberada(atual)) {
        throw new ErroHttp(409, 'camada_bloqueada', 'A triagem não liberou a camada 2.');
      }
      const camadas = [...new Set([...atual.camadas, corpo.camada])].sort();
      const respostas = { ...atual.respostas, ...corpo.respostas };
      conferir(camadas, respostas);
      res.json(calculadora.calcular(await avaliacoes.atualizar(atual.codigo, camadas, respostas, conteudo.questionario.versao)));
    })
    .get('/assess/:codigo', consultar, async (req, res) => {
      res.json(calculadora.calcular(await avaliacaoDo(req.params.codigo)));
    });
}

function questionarioParaTela({ questionario }: Conteudo) {
  return {
    versao: questionario.versao,
    escala_resposta: questionario.escala_resposta,
    camadas: questionario.camadas.map(({ id, nome, tempo_estimado_min, perguntas, regra }) => ({ id, nome, tempo_estimado_min, perguntas, regra })),
    funcoes: questionario.funcoes,
    perguntas: questionario.perguntas.map((q) => ({
      id: q.id,
      ordem: q.ordem,
      camada: q.camada,
      texto: q.texto,
      funcao: q.funcao,
      peso: q.peso,
      critica: q.critica,
      admite_nao_se_aplica: q.admite_nao_se_aplica ?? false,
      lacuna: q.lacuna,
      referencias: q.referencias ?? {},
    })),
  };
}
