import { randomUUID } from 'node:crypto';
import { emTransacao, type Pool } from '../banco/pool.js';
import type { Avaliacao } from '../assess/resultado.js';
import type { RespostasChat } from '../cartao/plano.js';
import type { Cartao, Perfil } from '../cartao/tipos.js';
import type { RespostaAssess } from '../conteudo/tipos.js';

export type EstadoCaso = 'na_fila' | 'analisando' | 'concluido';

export interface Caso {
  id: string;
  protocolo: string;
  perfil: Perfil;
  tipo_relato: string;
  relato_mascarado: string;
  respostas: RespostasChat;
  avaliacao_codigo: string | null;
  estado: EstadoCaso;
  tentativas: number;
  criado_em: Date;
  atualizado_em: Date;
  iniciado_em: Date | null;
  concluido_em: Date | null;
  cartao: Cartao | null;
}

export interface AcaoDoCaso {
  catalogo_id: string;
  horizonte: string;
  feita: boolean;
  feita_em: Date | null;
  nota: string | null;
}

export interface Evento {
  evento: string;
  em: Date;
  catalogo_id: string | null;
}

export interface NovoCaso {
  protocolo: string;
  perfil: Perfil;
  tipo_relato: string;
  relato_mascarado: string;
  respostas: RespostasChat;
  consentimento_versao: string;
  avaliacao_codigo: string | null;
}

const COLUNAS_CASO = `id, protocolo, perfil, tipo_relato, relato_mascarado, respostas, avaliacao_codigo, estado, tentativas,
  criado_em, atualizado_em, iniciado_em, concluido_em, cartao`;

const VIOLACAO_UNICA = '23505';

export class RepositorioCasos {
  constructor(private readonly pool: Pool) {}

  async criar(novo: Omit<NovoCaso, 'protocolo'>, gerarProtocolo: () => string): Promise<Caso> {
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await emTransacao(this.pool, async (cliente) => {
          const { rows } = await cliente.query<Caso>(
            `INSERT INTO caso (id, protocolo, perfil, tipo_relato, relato_mascarado, respostas, consentimento_versao, avaliacao_codigo)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUNAS_CASO}`,
            [randomUUID(), gerarProtocolo(), novo.perfil, novo.tipo_relato, novo.relato_mascarado, novo.respostas,
              novo.consentimento_versao, novo.avaliacao_codigo],
          );
          const caso = rows[0]!;
          await cliente.query(`INSERT INTO caso_evento (caso_id, evento, em) VALUES ($1, 'relato_recebido', $2)`, [caso.id, caso.criado_em]);
          return caso;
        });
      } catch (erro) {
        if ((erro as { code?: string }).code !== VIOLACAO_UNICA || tentativa >= 3) throw erro;
      }
    }
  }

  async porProtocolo(protocolo: string): Promise<Caso | null> {
    const { rows } = await this.pool.query<Caso>(`SELECT ${COLUNAS_CASO} FROM caso WHERE protocolo = $1`, [protocolo]);
    return rows[0] ?? null;
  }

  async posicaoNaFila(caso: Caso): Promise<number> {
    const { rows } = await this.pool.query<{ posicao: number }>(
      `SELECT count(*)::int + 1 AS posicao FROM caso WHERE estado = 'na_fila' AND criado_em < $1`,
      [caso.criado_em],
    );
    return rows[0]?.posicao ?? 1;
  }

  async acoes(casoId: string): Promise<Map<string, AcaoDoCaso>> {
    const { rows } = await this.pool.query<AcaoDoCaso>(
      'SELECT catalogo_id, horizonte, feita, feita_em, nota FROM caso_acao WHERE caso_id = $1',
      [casoId],
    );
    return new Map(rows.map((r) => [r.catalogo_id, r]));
  }

  async eventos(casoId: string): Promise<Evento[]> {
    const { rows } = await this.pool.query<Evento>(
      'SELECT evento, em, catalogo_id FROM caso_evento WHERE caso_id = $1 ORDER BY em, id',
      [casoId],
    );
    return rows;
  }

  async marcarAcao(casoId: string, catalogoId: string, feita: boolean, nota: string | null | undefined): Promise<AcaoDoCaso | null> {
    return emTransacao(this.pool, async (cliente) => {
      const { rows } = await cliente.query<AcaoDoCaso>(
        `UPDATE caso_acao
            SET feita = $3,
                feita_em = CASE WHEN $3 THEN COALESCE(CASE WHEN feita THEN feita_em END, now()) END,
                nota = CASE WHEN $4 THEN $5 ELSE nota END
          WHERE caso_id = $1 AND catalogo_id = $2
          RETURNING catalogo_id, horizonte, feita, feita_em, nota`,
        [casoId, catalogoId, feita, nota !== undefined, nota ?? null],
      );
      const acao = rows[0];
      if (!acao) return null;
      await cliente.query('INSERT INTO caso_evento (caso_id, evento, catalogo_id) VALUES ($1, $2, $3)', [
        casoId, feita ? 'acao_feita' : 'acao_desfeita', catalogoId,
      ]);
      await cliente.query('UPDATE caso SET atualizado_em = now() WHERE id = $1', [casoId]);
      return acao;
    });
  }

  async pegarProximo(duracaoReservaMs: number): Promise<Caso | null> {
    return emTransacao(this.pool, async (cliente) => {
      const { rows } = await cliente.query<Caso>(
        `UPDATE caso SET estado = 'analisando', tentativas = tentativas + 1, atualizado_em = now(),
                iniciado_em = COALESCE(iniciado_em, now()),
                proxima_tentativa_em = now() + make_interval(secs => $1::double precision / 1000)
          WHERE id = (SELECT id FROM caso WHERE estado <> 'concluido' AND proxima_tentativa_em <= now()
                       ORDER BY criado_em FOR UPDATE SKIP LOCKED LIMIT 1)
          RETURNING ${COLUNAS_CASO}`,
        [duracaoReservaMs],
      );
      const caso = rows[0];
      if (caso && caso.tentativas === 1) {
        await cliente.query(`INSERT INTO caso_evento (caso_id, evento) VALUES ($1, 'analise_iniciada')`, [caso.id]);
      }
      return caso ?? null;
    });
  }

  async registrarFalha(casoId: string, falha: string, esperaMs: number): Promise<void> {
    await this.pool.query(
      `UPDATE caso SET ultima_falha = $2, atualizado_em = now(),
              proxima_tentativa_em = now() + make_interval(secs => $3::double precision / 1000)
        WHERE id = $1`,
      [casoId, falha.slice(0, 500), esperaMs],
    );
  }

  async concluir(
    casoId: string,
    cartao: Cartao,
    concluidoEm: Date,
    analise: unknown,
  ): Promise<void> {
    await emTransacao(this.pool, async (cliente) => {
      const { rowCount } = await cliente.query(
        `UPDATE caso SET estado = 'concluido', cartao = $2, analise = $3, concluido_em = $4, atualizado_em = $4
          WHERE id = $1 AND estado <> 'concluido'`,
        [casoId, cartao, analise === null ? null : JSON.stringify(analise), concluidoEm],
      );
      if (rowCount === 0) return;
      let ordem = 0;
      for (const horizonte of cartao.plano) {
        for (const acao of horizonte.acoes) {
          await cliente.query(
            'INSERT INTO caso_acao (caso_id, catalogo_id, horizonte, ordem) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
            [casoId, acao.catalogo_id, horizonte.horizonte, ordem++],
          );
        }
      }
      await cliente.query(`INSERT INTO caso_evento (caso_id, evento, em) VALUES ($1, 'cartao_gerado', $2)`, [casoId, concluidoEm]);
    });
  }
}

export class RepositorioAvaliacoes {
  constructor(private readonly pool: Pool) {}

  async criar(dados: Omit<Avaliacao, 'codigo' | 'criado_em' | 'atualizado_em'>, gerarCodigo: () => string): Promise<Avaliacao> {
    for (let tentativa = 0; ; tentativa++) {
      try {
        const { rows } = await this.pool.query<Avaliacao>(
          `INSERT INTO avaliacao (codigo, perfil, camadas, respostas, versao_questionario) VALUES ($1, $2, $3, $4, $5)
           RETURNING codigo, perfil, camadas, respostas, versao_questionario, criado_em, atualizado_em`,
          [gerarCodigo(), dados.perfil, dados.camadas, dados.respostas, dados.versao_questionario],
        );
        return rows[0]!;
      } catch (erro) {
        if ((erro as { code?: string }).code !== VIOLACAO_UNICA || tentativa >= 3) throw erro;
      }
    }
  }

  async porCodigo(codigo: string): Promise<Avaliacao | null> {
    const { rows } = await this.pool.query<Avaliacao>(
      'SELECT codigo, perfil, camadas, respostas, versao_questionario, criado_em, atualizado_em FROM avaliacao WHERE codigo = $1',
      [codigo],
    );
    return rows[0] ?? null;
  }

  async atualizar(codigo: string, camadas: number[], respostas: Record<string, RespostaAssess>, versao: string): Promise<Avaliacao> {
    const { rows } = await this.pool.query<Avaliacao>(
      `UPDATE avaliacao SET camadas = $2, respostas = $3, versao_questionario = $4, atualizado_em = now() WHERE codigo = $1
       RETURNING codigo, perfil, camadas, respostas, versao_questionario, criado_em, atualizado_em`,
      [codigo, camadas, respostas, versao],
    );
    return rows[0]!;
  }
}
