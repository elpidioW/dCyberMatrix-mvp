// Incidentes deste aparelho. O back não lista casos (o acesso é por protocolo), então o histórico
// é feito dos protocolos lembrados no localStorage, cada um consultado em GET /casos/{p}/andamento.
import { api, ErroDaApi } from './api/cliente';
import type { Andamento } from './api/tipos';
import { esquecerProtocolo, protocolosLembrados } from './util';

export interface CasoLocal {
  protocolo: string;
  andamento: Andamento | null; // null: não foi possível consultar agora
}

/** Em andamento: análise ainda rodando ou ações pendentes. */
export function emAndamento(a: Andamento | null): boolean {
  if (!a) return false;
  if (a.estado !== 'concluido') return true;
  return a.progresso.total > 0 && a.progresso.feitas < a.progresso.total;
}

export async function carregarCasos(): Promise<CasoLocal[]> {
  const cliente = await api();
  const lista = await Promise.all(
    protocolosLembrados().map(async (protocolo): Promise<CasoLocal | null> => {
      try {
        return { protocolo, andamento: await cliente.andamento(protocolo) };
      } catch (e) {
        // Protocolo que o back não conhece mais (ou da demonstração apagada) sai da lista.
        if (e instanceof ErroDaApi && e.codigo === 'nao_encontrado') {
          esquecerProtocolo(protocolo);
          return null;
        }
        return { protocolo, andamento: null };
      }
    }),
  );
  const casos = lista.filter((c): c is CasoLocal => c !== null);
  avisarContagem(casos.filter((c) => emAndamento(c.andamento)).length);
  return casos;
}

// A barra lateral mostra quantos incidentes estão em andamento.
type Ouvinte = (n: number) => void;
let ouvinte: Ouvinte | null = null;
export function aoMudarContagem(fn: Ouvinte): void {
  ouvinte = fn;
}
function avisarContagem(n: number): void {
  ouvinte?.(n);
}
