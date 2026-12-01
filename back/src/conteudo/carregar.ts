import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ARQUIVOS, type Conteudo } from './tipos.js';
import { verificarConteudo } from './verificar.js';

export interface ArquivoCarregado {
  arquivo: string;
  versao: string;
  sha256: string;
}

export interface ConteudoCarregado {
  conteudo: Conteudo;
  arquivos: Record<keyof Conteudo, ArquivoCarregado>;
  avisos: string[];
}

export class ConteudoInvalido extends Error {
  override name = 'ConteudoInvalido';

  constructor(readonly problemas: string[]) {
    super(`conteúdo inválido:\n- ${problemas.join('\n- ')}`);
  }
}

interface ContextoReviver {
  source?: string;
}

export function lerJsonSemPontoFlutuante(texto: string, origem: string): unknown {
  const literaisDecimais: string[] = [];
  const documento: unknown = JSON.parse(texto, function (this: unknown, chave: string, valor: unknown, contexto?: ContextoReviver) {
    if (typeof valor === 'number') {
      const literal = contexto?.source ?? String(valor);
      if (/[.eE]/.test(literal)) literaisDecimais.push(`${chave || '(raiz)'} = ${literal}`);
    }
    return valor;
  } as (chave: string, valor: unknown) => unknown);
  if (literaisDecimais.length > 0) {
    throw new ConteudoInvalido(literaisDecimais.map((l) => `${origem}: número decimal deve ser texto (${l})`));
  }
  return documento;
}

export async function carregarConteudo(diretorio: string): Promise<ConteudoCarregado> {
  const problemas: string[] = [];
  const documentos: Partial<Record<keyof Conteudo, unknown>> = {};
  const arquivos: Partial<Record<keyof Conteudo, ArquivoCarregado>> = {};

  for (const [chave, arquivo] of Object.entries(ARQUIVOS) as [keyof Conteudo, string][]) {
    let texto: string;
    try {
      texto = await readFile(join(diretorio, arquivo), 'utf8');
    } catch {
      problemas.push(`${arquivo}: não foi possível ler o arquivo em ${diretorio}`);
      continue;
    }
    try {
      const documento = lerJsonSemPontoFlutuante(texto, arquivo);
      const versao = (documento as { versao?: unknown }).versao;
      if (typeof versao !== 'string' || versao === '') {
        problemas.push(`${arquivo}: campo "versao" ausente`);
        continue;
      }
      documentos[chave] = documento;
      arquivos[chave] = { arquivo, versao, sha256: createHash('sha256').update(texto).digest('hex') };
    } catch (erro) {
      if (erro instanceof ConteudoInvalido) problemas.push(...erro.problemas);
      else problemas.push(`${arquivo}: JSON inválido (${(erro as Error).message})`);
    }
  }
  if (problemas.length > 0) throw new ConteudoInvalido(problemas);

  const conteudo = documentos as Conteudo;
  const resultado = verificarConteudo(conteudo);
  if (resultado.problemas.length > 0) throw new ConteudoInvalido(resultado.problemas);

  return { conteudo, arquivos: arquivos as Record<keyof Conteudo, ArquivoCarregado>, avisos: resultado.avisos };
}

export function versoesConteudo({ arquivos }: ConteudoCarregado) {
  return {
    taxonomia: arquivos.taxonomia.versao,
    regra_score: arquivos.regraScore.versao,
    catalogo: arquivos.catalogo.versao,
    normas: arquivos.normas.versao,
    questionario: arquivos.questionario.versao,
    limites: arquivos.limites.versao,
  };
}
