import { emTransacao, type Cliente, type Pool } from '../banco/pool.js';
import type { ConteudoCarregado } from './carregar.js';
import type { Conteudo } from './tipos.js';

const TRAVA_SEMEADURA = 7_310_002;

export interface ResultadoSemeadura {
  alterados: string[];
  linhas: Record<'familia' | 'norma' | 'playbook' | 'acao' | 'pergunta', number>;
}

export async function semear(pool: Pool, carregado: ConteudoCarregado): Promise<ResultadoSemeadura> {
  const { conteudo, arquivos } = carregado;
  return emTransacao(pool, async (cliente) => {
    await cliente.query('SELECT pg_advisory_xact_lock($1)', [TRAVA_SEMEADURA]);
    const { rows } = await cliente.query<{ arquivo: string; sha256: string }>('SELECT arquivo, sha256 FROM conteudo_arquivo');
    const gravados = new Map(rows.map((r) => [r.arquivo, r.sha256]));
    const alterados = Object.values(arquivos)
      .filter((a) => gravados.get(a.arquivo) !== a.sha256)
      .map((a) => a.arquivo);

    if (alterados.length > 0) {
      for (const [chave, arquivo] of Object.entries(arquivos) as [keyof Conteudo, (typeof arquivos)[keyof Conteudo]][]) {
        await cliente.query(
          `INSERT INTO conteudo_arquivo (arquivo, versao, sha256, documento) VALUES ($1, $2, $3, $4)
           ON CONFLICT (arquivo) DO UPDATE
             SET versao = EXCLUDED.versao, sha256 = EXCLUDED.sha256, documento = EXCLUDED.documento, carregado_em = now()
           WHERE conteudo_arquivo.sha256 <> EXCLUDED.sha256`,
          [arquivo.arquivo, arquivo.versao, arquivo.sha256, JSON.stringify(conteudo[chave])],
        );
      }
      await sincronizarTabelas(cliente, conteudo);
    }

    return { alterados, linhas: await contarLinhas(cliente) };
  });
}

async function sincronizarTabelas(cliente: Cliente, { taxonomia, normas, catalogo, questionario }: Conteudo): Promise<void> {
  await sincronizar(cliente, 'familia', 'codigo', ['nome', 'normas', 'playbooks', 'documento'],
    taxonomia.familias.map((f) => [f.codigo, f.nome, f.normas, f.playbooks ?? [], f]));

  await sincronizar(cliente, 'norma', 'id', ['nome', 'nos_referenciais', 'verificar', 'registro_id', 'versao', 'documento'],
    normas.normas.map((n) => [n.id, n.nome, n.nos_referenciais, n.verificar, n.registro_id, n.versao, n]));

  await sincronizar(cliente, 'playbook', 'id', ['nome', 'versao', 'documento'],
    catalogo.playbooks.map((p) => [p.id, p.nome, p.versao, p]));

  await sincronizar(cliente, 'acao', 'catalogo_id', ['tipo', 'horizonte', 'texto', 'verificar', 'meios_pagamento', 'versao', 'documento'],
    catalogo.acoes.map((a) => [a.catalogo_id, a.tipo, a.horizonte ?? null, a.texto, a.verificar ?? false, a.meios_pagamento ?? null, a.versao, a]));

  await sincronizar(cliente, 'pergunta', 'id', ['ordem', 'camada', 'funcao', 'peso', 'critica', 'familias', 'versao', 'documento'],
    questionario.perguntas.map((q) => [q.id, q.ordem, q.camada, q.funcao, q.peso, q.critica, q.familias, q.versao, q]));
}

async function sincronizar(
  cliente: Cliente,
  tabela: string,
  chave: string,
  colunas: string[],
  linhas: unknown[][],
): Promise<void> {
  const todas = [chave, ...colunas];
  const parametros = todas.map((_, i) => `$${i + 1}`).join(', ');
  const atualizacao = colunas.map((c) => `${c} = EXCLUDED.${c}`).join(', ');
  const sql = `INSERT INTO ${tabela} (${todas.join(', ')}) VALUES (${parametros})
               ON CONFLICT (${chave}) DO UPDATE SET ${atualizacao}`;
  const ids: unknown[] = [];
  for (const linha of linhas) {
    const valores = linha.map((v, i) => (todas[i] === 'documento' ? JSON.stringify(v) : v));
    await cliente.query(sql, valores);
    ids.push(linha[0]);
  }
  await cliente.query(`DELETE FROM ${tabela} WHERE NOT (${chave} = ANY($1))`, [ids]);
}

async function contarLinhas(cliente: Cliente): Promise<ResultadoSemeadura['linhas']> {
  const { rows } = await cliente.query<ResultadoSemeadura['linhas']>(`
    SELECT (SELECT count(*) FROM familia)::int  AS familia,
           (SELECT count(*) FROM norma)::int    AS norma,
           (SELECT count(*) FROM playbook)::int AS playbook,
           (SELECT count(*) FROM acao)::int     AS acao,
           (SELECT count(*) FROM pergunta)::int AS pergunta`);
  const [linha] = rows;
  if (!linha) throw new Error('contagem vazia');
  return linha;
}
