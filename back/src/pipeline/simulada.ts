import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mascarar } from '../casos/mascarar.js';
import {
  VERSAO_CONTRATO_PIPELINE,
  type ClassificacaoPipeline,
  type CondicaoAbstencao,
  type EntradaAnalisar,
  type Estagio,
  type Familia,
  type SaidaAnalisar,
} from './contrato.js';
import type { Pipeline } from './tipos.js';

interface RelatoOuro {
  relato: string;
  rotulos: {
    estado: 'classificado' | 'inconclusivo';
    deteccao: 'acima_do_limiar' | 'abaixo_do_limiar';
    familia: Familia | null;
    tipo: string | null;
    estagio: Estagio | null;
    dimensoes_impacto: string[];
    fatores: ClassificacaoPipeline['fatores'];
    condicoes_piso: string[];
    condicoes_abstencao?: CondicaoAbstencao[];
    hipoteses?: string[];
    pergunta_esclarecimento?: string;
  };
}

interface Regra {
  padrao: RegExp;
  sinal: string;
  familia: Familia;
  estagio: Estagio;
  tipo: string;
  dimensoes: string[];
  fatores: { I: number; D: number; A: number; U: number };
  pisos: string[];
}

const REGRAS: Regra[] = [
  {
    padrao: /resgate|criptografad|cifrad|sequestr\w* (os|dos) (arquivos|dados)/,
    sinal: 'arquivos cifrados ou pedido de resgate',
    familia: 'F2', estagio: 'E4', tipo: 'Ransomware',
    dimensoes: ['disponibilidade'], fatores: { I: 4, D: 2, A: 3, U: 4 }, pisos: ['ransomware_ativo'],
  },
  {
    padrao: /vazou|vazaram|vazamento|dados .{0,40}expost/,
    sinal: 'dados expostos a quem não devia',
    familia: 'F4', estagio: 'E4', tipo: 'Vazamento de dados',
    dimensoes: ['confidencialidade', 'dados_pessoais'], fatores: { I: 3, D: 3, A: 2, U: 3 }, pisos: [],
  },
  {
    padrao: /\b(paguei|pagou|pagamos|transferi|fiz o pagamento|fiz (o |um )?pix)\b/,
    sinal: 'pagamento feito',
    familia: 'F1', estagio: 'E4', tipo: 'Golpe de pagamento',
    dimensoes: ['financeiro'], fatores: { I: 3, D: 1, A: 2, U: 4 }, pisos: ['perda_financeira_em_andamento'],
  },
  {
    padrao: /(invadiram|hackearam|clonaram|perdi o acesso)/,
    sinal: 'acesso de terceiro à conta',
    familia: 'F3', estagio: 'E3', tipo: 'Conta invadida',
    dimensoes: ['confidencialidade'], fatores: { I: 3, D: 1, A: 2, U: 3 }, pisos: [],
  },
  {
    padrao: /\b(digitei|informei|passei|instalei)\b.{0,40}(senha|codigo|aplicativo|app|programa)/,
    sinal: 'senha, código ou instalação a pedido de terceiro',
    familia: 'F1', estagio: 'E3', tipo: 'Phishing com senha informada',
    dimensoes: ['confidencialidade'], fatores: { I: 2, D: 1, A: 1, U: 3 }, pisos: [],
  },
  {
    padrao: /\b(cliquei|abri o (link|anexo)|baixei)\b/,
    sinal: 'clique ou download',
    familia: 'F1', estagio: 'E2', tipo: 'Phishing',
    dimensoes: ['confidencialidade'], fatores: { I: 2, D: 0, A: 1, U: 2 }, pisos: [],
  },
];

const PERGUNTA_PADRAO = 'O que aconteceu depois: alguém clicou, informou senha ou código, instalou algo ou fez um pagamento?';

const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

export async function criarPipelineSimulada(conteudoDir: string): Promise<Pipeline> {
  const ouro = JSON.parse(await readFile(join(conteudoDir, 'conjunto-ouro/relatos.json'), 'utf8')) as { relatos: RelatoOuro[] };
  const porTexto = new Map(ouro.relatos.map((r) => [normalizar(mascarar(r.relato).texto), r]));

  return {
    simulada: true,
    saude: async () => 'simulada',
    recomendar: null,
    async analisar(entrada: EntradaAnalisar): Promise<SaidaAnalisar> {
      const { texto, tipos } = mascarar(entrada.relato);
      const rotulado = porTexto.get(normalizar(texto));
      const leitura = rotulado ? doConjuntoOuro(rotulado) : porRegras(texto, entrada.respostas_triagem.map((r) => r.resposta));
      return {
        contrato: VERSAO_CONTRATO_PIPELINE,
        protocolo: entrada.protocolo,
        relato_mascarado: texto,
        mascaramento: { aplicado: true, tipos },
        ...leitura,
        perguntas: [],
        meta: { motor: 'regras', modelo: null, taxonomia: '1.0.0', tempo_ms: 0, avisos: [] },
      };
    },
  };
}

type Leitura = Pick<SaidaAnalisar, 'deteccao' | 'classificacao'>;

function doConjuntoOuro({ relato, rotulos }: RelatoOuro): Leitura {
  const acima = rotulos.deteccao === 'acima_do_limiar';
  const inconclusivo = rotulos.estado === 'inconclusivo';
  const hipoteses = (rotulos.hipoteses ?? [])
    .map((h) => /^F\d/.exec(h)?.[0] as Familia | undefined)
    .filter((f): f is Familia => f !== undefined);
  return {
    deteccao: {
      resultado: inconclusivo ? 'inconclusivo' : rotulos.familia === 'F0' ? 'sem_ameaca' : 'ameaca',
      incidente_confirmado: inconclusivo ? null : rotulos.estagio === 'E3' || rotulos.estagio === 'E4',
      confianca: acima ? '0.85' : '0.40',
      origem_da_confianca: 'pipeline simulada (rótulo do conjunto-ouro)',
      sinais: inconclusivo || rotulos.familia === 'F0' ? [] : [{ sinal: rotulos.tipo ?? 'relato rotulado', trecho: relato.slice(0, 120), fonte: 'regra' }],
    },
    classificacao: {
      estado: rotulos.estado,
      familia: inconclusivo ? null : rotulos.familia,
      tipo: inconclusivo ? null : rotulos.tipo,
      estagio: inconclusivo ? null : rotulos.estagio,
      dimensoes_impacto: rotulos.dimensoes_impacto,
      fatores: inconclusivo ? null : rotulos.fatores,
      condicoes_piso: inconclusivo ? [] : rotulos.condicoes_piso,
      tipos_identificados: [],
      abstencao: inconclusivo
        ? {
            condicoes: rotulos.condicoes_abstencao ?? ['A3'],
            hipoteses,
            pergunta_esclarecimento: rotulos.pergunta_esclarecimento ?? PERGUNTA_PADRAO,
          }
        : null,
    },
  };
}

function porRegras(relato: string, respostas: string[]): Leitura {
  const texto = normalizar([relato, ...respostas].join('. '));
  const regra = REGRAS.find((r) => r.padrao.test(texto));
  if (!regra) {
    return {
      deteccao: { resultado: 'inconclusivo', incidente_confirmado: null, confianca: '0.45', origem_da_confianca: 'pipeline simulada', sinais: [] },
      classificacao: {
        estado: 'inconclusivo', familia: null, tipo: null, estagio: null, dimensoes_impacto: [], fatores: null,
        condicoes_piso: [], tipos_identificados: [],
        abstencao: { condicoes: ['A3'], hipoteses: ['F1', 'F0'], pergunta_esclarecimento: PERGUNTA_PADRAO },
      },
    };
  }
  const trecho = regra.padrao.exec(texto)?.[0] ?? '';
  const E = Number(regra.estagio.slice(1));
  return {
    deteccao: {
      resultado: 'ameaca',
      incidente_confirmado: E >= 3,
      confianca: '0.70',
      origem_da_confianca: 'pipeline simulada',
      sinais: [{ sinal: regra.sinal, trecho, fonte: 'regra' }],
    },
    classificacao: {
      estado: 'classificado', familia: regra.familia, tipo: regra.tipo, estagio: regra.estagio,
      dimensoes_impacto: regra.dimensoes, fatores: { ...regra.fatores, E }, condicoes_piso: regra.pisos,
      tipos_identificados: [], abstencao: null,
    },
  };
}
