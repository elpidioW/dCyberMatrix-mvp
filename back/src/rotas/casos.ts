import { Router } from 'express';
import type { RespostasChat } from '../cartao/plano.js';
import type { Perfil } from '../cartao/tipos.js';
import { gerarCodigo, normalizarCodigo } from '../casos/codigo.js';
import { mascarar } from '../casos/mascarar.js';
import type { Caso, RepositorioCasos } from '../casos/repositorio.js';
import { andamentoDoCaso, cartaoDoCaso } from '../casos/visao.js';
import { isoBrasilia } from '../datas.js';
import { ErroHttp } from '../erros.js';
import { limitarPorIp, type Limite } from '../limite.js';
import { ESQUEMA_MARCAR_ACAO, ESQUEMA_NOVO_CASO, validador } from '../validacao.js';

interface CorpoNovoCaso {
  consentimento: { aceito: true; versao_texto: string };
  perfil: Perfil;
  tipo_relato: string;
  relato: string;
  respostas: RespostasChat;
  avaliacao?: string | null;
}

export interface LimitesCasos {
  criar: Limite;
  consultar: Limite;
}

const validarNovoCaso = validador<CorpoNovoCaso>(ESQUEMA_NOVO_CASO);
const validarMarcacao = validador<{ feita: boolean; nota?: string | null }>(ESQUEMA_MARCAR_ACAO);

const naoEncontrado = () => new ErroHttp(404, 'nao_encontrado', 'Protocolo não encontrado.');

export function rotasCasos(casos: RepositorioCasos, aoCriar: () => void, limites: LimitesCasos): Router {
  const consultar = limitarPorIp('consultar', limites.consultar);

  async function casoDo(protocolo: unknown): Promise<Caso> {
    const normalizado = typeof protocolo === 'string' ? normalizarCodigo(protocolo, 'DCM') : null;
    const caso = normalizado && (await casos.porProtocolo(normalizado));
    if (!caso) throw naoEncontrado();
    return caso;
  }

  return Router()
    .post('/casos', limitarPorIp('criar_caso', limites.criar), async (req, res) => {
      const corpo = validarNovoCaso(req.body);
      const avaliacao = corpo.perfil === 'empresa' && corpo.avaliacao ? normalizarCodigo(corpo.avaliacao, 'AVA') : null;
      if (corpo.perfil === 'empresa' && corpo.avaliacao && !avaliacao) {
        throw new ErroHttp(400, 'entrada_invalida', 'Código de avaliação em formato inválido.', [{ campo: '/avaliacao', problema: 'pattern' }]);
      }
      const caso = await casos.criar(
        {
          perfil: corpo.perfil,
          tipo_relato: corpo.tipo_relato,
          relato_mascarado: mascarar(corpo.relato).texto,
          respostas: corpo.respostas,
          consentimento_versao: corpo.consentimento.versao_texto,
          avaliacao_codigo: avaliacao,
        },
        () => gerarCodigo('DCM'),
      );
      aoCriar();
      res.status(202).json({ protocolo: caso.protocolo, estado: caso.estado, criado_em: isoBrasilia(caso.criado_em) });
    })
    .get('/casos/:protocolo/andamento', consultar, async (req, res) => {
      const caso = await casoDo(req.params.protocolo);
      const [acoes, eventos, posicao] = await Promise.all([
        casos.acoes(caso.id),
        casos.eventos(caso.id),
        caso.estado === 'na_fila' ? casos.posicaoNaFila(caso) : Promise.resolve(null),
      ]);
      res.json(andamentoDoCaso(caso, acoes, eventos, posicao));
    })
    .get('/casos/:protocolo/cartao', consultar, async (req, res) => {
      const caso = await casoDo(req.params.protocolo);
      if (caso.estado !== 'concluido' || !caso.cartao) throw new ErroHttp(409, 'em_analise', 'A análise ainda não terminou.');
      res.json(cartaoDoCaso({ ...caso, cartao: caso.cartao }, await casos.acoes(caso.id)));
    })
    .put('/casos/:protocolo/acoes/:catalogoId', consultar, async (req, res) => {
      const corpo = validarMarcacao(req.body);
      const caso = await casoDo(req.params.protocolo);
      const nota = corpo.nota === undefined ? undefined : corpo.nota === null ? null : mascarar(corpo.nota).texto.trim() || null;
      const catalogoId = String(req.params.catalogoId ?? '');
      const acao = await casos.marcarAcao(caso.id, catalogoId, corpo.feita, nota);
      if (!acao) throw new ErroHttp(404, 'nao_encontrado', 'Ação não encontrada neste caso.');
      const acoes = await casos.acoes(caso.id);
      const texto = caso.cartao?.plano.flatMap((h) => h.acoes).find((a) => a.catalogo_id === acao.catalogo_id)?.texto ?? '';
      res.json({
        acao: {
          catalogo_id: acao.catalogo_id,
          texto,
          feita: acao.feita,
          feita_em: acao.feita_em ? isoBrasilia(acao.feita_em) : null,
          nota: acao.nota,
        },
        progresso: { feitas: [...acoes.values()].filter((a) => a.feita).length, total: acoes.size },
      });
    });
}
