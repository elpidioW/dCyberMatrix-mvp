// Cliente da API do back (docs/api.md). Sem VITE_API_URL, usa o modo demonstração,
// que responde com os exemplos de docs/exemplos/ e não envia nada para fora do navegador.
import type {
  AcaoMarcada,
  Andamento,
  Cartao,
  CasoCriado,
  ErroApi,
  NovoCaso,
  Questionario,
  RespostaAssess,
  ResultadoAssess,
} from './tipos';

export interface Api {
  demonstracao: boolean;
  criarCaso(caso: NovoCaso): Promise<CasoCriado>;
  andamento(protocolo: string): Promise<Andamento>;
  cartao(protocolo: string): Promise<Cartao>;
  marcarAcao(protocolo: string, catalogoId: string, feita: boolean, nota?: string): Promise<AcaoMarcada>;
  questionario(): Promise<Questionario>;
  criarAssess(perfil: 'empresa', respostas: Record<string, RespostaAssess>): Promise<ResultadoAssess>;
  completarAssess(codigo: string, respostas: Record<string, RespostaAssess>): Promise<ResultadoAssess>;
  assess(codigo: string): Promise<ResultadoAssess>;
}

export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDaApi';
  }
}

const MENSAGEM_REDE = 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';

function criarApiHttp(base: string): Api {
  async function pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    let resposta: Response;
    try {
      resposta = await fetch(`${base}/api/v1${caminho}`, {
        method: metodo,
        headers: corpo === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch {
      throw new ErroDaApi(0, 'rede', MENSAGEM_REDE);
    }
    const texto = await resposta.text();
    const dados = texto ? (JSON.parse(texto) as unknown) : null;
    if (!resposta.ok) {
      const erro = (dados as ErroApi | null)?.erro;
      throw new ErroDaApi(resposta.status, erro?.codigo ?? 'erro_interno', erro?.mensagem ?? 'Algo deu errado. Tente de novo em instantes.');
    }
    return dados as T;
  }

  const p = (protocolo: string) => encodeURIComponent(protocolo);
  return {
    demonstracao: false,
    criarCaso: (caso) => pedir('POST', '/casos', caso),
    andamento: (protocolo) => pedir('GET', `/casos/${p(protocolo)}/andamento`),
    cartao: (protocolo) => pedir('GET', `/casos/${p(protocolo)}/cartao`),
    marcarAcao: (protocolo, id, feita, nota) =>
      pedir('PUT', `/casos/${p(protocolo)}/acoes/${encodeURIComponent(id)}`, nota === undefined ? { feita } : { feita, nota }),
    questionario: () => pedir('GET', '/assess/questionario'),
    criarAssess: (perfil, respostas) => pedir('POST', '/assess', { perfil, camada: 1, respostas }),
    completarAssess: (codigo, respostas) => pedir('PATCH', `/assess/${encodeURIComponent(codigo)}`, { camada: 2, respostas }),
    assess: (codigo) => pedir('GET', `/assess/${encodeURIComponent(codigo)}`),
  };
}

const base = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

let instancia: Promise<Api> | null = null;

export function api(): Promise<Api> {
  instancia ??= base ? Promise.resolve(criarApiHttp(base)) : import('./demonstracao').then((m) => m.criarApiDemonstracao());
  return instancia;
}

export const modoDemonstracao = !base;

/** Protocolo do caso de exemplo (docs/exemplos/cartao-R03.json), aberto só no modo demonstração. */
export const PROTOCOLO_EXEMPLO = 'DCM-2026-7K3Q-9XHM';
