// Modo demonstração: imita a API do back (docs/api.md) dentro do navegador, sem rede.
// O cartão sai dos exemplos de docs/exemplos/ (R03 classificado e R28 inconclusivo), com datas
// e protocolo trocados. O Assess é calculado aqui só para a demonstração; a regra oficial do M
// é a do back (conteudo/score/regra-score.json). Nada disso substitui a análise real.
import cartaoR03 from '../../../docs/exemplos/cartao-R03.json';
import cartaoR28 from '../../../docs/exemplos/cartao-R28-inconclusivo.json';
import andamentoR03 from '../../../docs/exemplos/andamento-R03.json';
import questionarioJson from '../../../conteudo/assess/questionario.json';
import catalogoJson from '../../../conteudo/playbooks/catalogo.json';
import { ErroDaApi, type Api } from './cliente';
import type {
  Andamento,
  Cartao,
  EventoTempo,
  NovoCaso,
  Questionario,
  RespostaAssess,
  ResultadoAssess,
} from './tipos';

const CHAVE_CASOS = 'dc-demo-casos';
const CHAVE_ASSESS = 'dc-demo-assess';
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // base32 de Crockford
const PROTOCOLO_EXEMPLO = cartaoR03.protocolo;

interface CasoDemo {
  protocolo: string;
  modelo: 'R03' | 'R28';
  criado_em: string;
  relato: string;
  perfil: NovoCaso['perfil'];
  tipo_relato: NovoCaso['tipo_relato'];
  respostas: NovoCaso['respostas'];
  marcacoes: Record<string, { feita: boolean; em: string; nota: string | null }>;
  eventos: EventoTempo[];
}

// ---------- armazenamento ----------

function ler<T>(chave: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? '{}') as Record<string, T>;
  } catch {
    return {};
  }
}

function gravar<T>(chave: string, dados: Record<string, T>): void {
  try {
    localStorage.setItem(chave, JSON.stringify(dados));
  } catch {
    /* modo privado: a demonstração continua só nesta aba */
  }
}

const memoria: Record<string, CasoDemo> = {};

function casos(): Record<string, CasoDemo> {
  return { ...ler<CasoDemo>(CHAVE_CASOS), ...memoria };
}

function salvarCaso(caso: CasoDemo): void {
  memoria[caso.protocolo] = caso;
  gravar(CHAVE_CASOS, { ...ler<CasoDemo>(CHAVE_CASOS), [caso.protocolo]: caso });
}

// ---------- utilidades ----------

function aleatorio(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ALFABETO[b % 32]).join('');
}

function normalizarProtocolo(entrada: string, prefixo: 'DCM' | 'AVA'): string | null {
  const limpo = entrada.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const m = new RegExp(`^${prefixo}(\\d{4})([${ALFABETO}]{8})$`).exec(limpo);
  if (!m) return null;
  return `${prefixo}-${m[1]}-${m[2].slice(0, 4)}-${m[2].slice(4)}`;
}

/** ISO 8601 no fuso de Brasília (-03:00, sem horário de verão). */
function isoBrasilia(ms: number): string {
  const d = new Date(ms - 3 * 3600_000);
  return `${d.toISOString().slice(0, 19)}-03:00`;
}

function desloca(iso: string | null, deltaMs: number): string | null {
  return iso === null ? null : isoBrasilia(Date.parse(iso) + deltaMs);
}

function espera(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function naoEncontrado(): never {
  throw new ErroDaApi(404, 'nao_encontrado', 'Protocolo não encontrado.');
}

function clonar<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor)) as T;
}

/** Máscara simples de números longos, e-mails e telefones (o back faz a versão completa). */
function mascarar(texto: string): string {
  return texto
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]')
    .replace(/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[TELEFONE]');
}

// ---------- casos ----------

const SEGUNDOS_NA_FILA = 2;
const SEGUNDOS_ANALISANDO = 6;

function estadoDoCaso(caso: CasoDemo): Andamento['estado'] {
  const passados = (Date.now() - Date.parse(caso.criado_em)) / 1000;
  if (passados < SEGUNDOS_NA_FILA) return 'na_fila';
  if (passados < SEGUNDOS_NA_FILA + SEGUNDOS_ANALISANDO) return 'analisando';
  return 'concluido';
}

function casoDoProtocolo(entrada: string): CasoDemo {
  const protocolo = normalizarProtocolo(entrada, 'DCM') ?? naoEncontrado();
  const caso = casos()[protocolo];
  if (caso) return caso;
  if (protocolo !== PROTOCOLO_EXEMPLO) naoEncontrado();
  // O protocolo dos exemplos abre o caso R03 já com 4 ações feitas, como em andamento-R03.json.
  const marcacoes: CasoDemo['marcacoes'] = {};
  for (const h of andamentoR03.plano) for (const a of h.acoes) if (a.feita && a.feita_em) marcacoes[a.catalogo_id] = { feita: true, em: a.feita_em, nota: a.nota };
  const exemplo: CasoDemo = {
    protocolo,
    modelo: 'R03',
    criado_em: cartaoR03.criado_em,
    relato: cartaoR03.relato_mascarado,
    perfil: 'empresa',
    tipo_relato: 'pagamento',
    respostas: cartaoR03.respostas as NovoCaso['respostas'],
    marcacoes,
    eventos: andamentoR03.linha_do_tempo.filter((e) => e.evento === 'acao_feita'),
  };
  salvarCaso(exemplo);
  return exemplo;
}

function montarCartao(caso: CasoDemo): Cartao {
  const base = clonar((caso.modelo === 'R03' ? cartaoR03 : cartaoR28) as unknown as Cartao);
  const delta = Date.parse(caso.criado_em) - Date.parse(base.criado_em);
  base.protocolo = caso.protocolo;
  base.criado_em = caso.criado_em;
  base.concluido_em = desloca(base.concluido_em, delta) ?? base.concluido_em;
  base.perfil = caso.perfil;
  base.tipo_relato = caso.tipo_relato;
  base.respostas = caso.respostas;
  base.relato_mascarado = mascarar(caso.relato);
  if (base.faca_agora) base.faca_agora.prazo_ate = desloca(base.faca_agora.prazo_ate, delta);
  let feitas = 0;
  let total = 0;
  for (const h of base.plano) {
    h.prazo_ate = desloca(h.prazo_ate, delta);
    for (const a of h.acoes) {
      const m = caso.marcacoes[a.catalogo_id];
      a.feita = m?.feita ?? false;
      a.feita_em = m?.feita ? m.em : null;
      a.nota = m?.nota ?? null;
      total += 1;
      if (a.feita) feitas += 1;
    }
  }
  base.progresso = { feitas, total };
  return base;
}

function montarAndamento(caso: CasoDemo): Andamento {
  const estado = estadoDoCaso(caso);
  const criado = Date.parse(caso.criado_em);
  const linha: EventoTempo[] = [{ evento: 'relato_recebido', em: caso.criado_em }];
  if (estado !== 'na_fila') linha.push({ evento: 'analise_iniciada', em: isoBrasilia(criado + SEGUNDOS_NA_FILA * 1000) });
  if (estado !== 'concluido') {
    return {
      protocolo: caso.protocolo,
      estado,
      criado_em: caso.criado_em,
      atualizado_em: isoBrasilia(Date.now()),
      posicao_fila: estado === 'na_fila' ? 1 : null,
      resumo: null,
      proximo_prazo: null,
      progresso: { feitas: 0, total: 0 },
      linha_do_tempo: linha,
      plano: [],
    };
  }
  const cartao = montarCartao(caso);
  linha.push({ evento: 'cartao_gerado', em: cartao.concluido_em });
  linha.push(...caso.eventos);
  const acoes = cartao.plano.flatMap((h) => h.acoes);
  const faca = cartao.faca_agora ? acoes.find((a) => a.catalogo_id === cartao.faca_agora?.catalogo_id) : undefined;
  const pendente = cartao.plano.find((h) => h.prazo_ate && h.acoes.some((a) => !a.feita));
  return {
    protocolo: caso.protocolo,
    estado,
    criado_em: caso.criado_em,
    atualizado_em: linha[linha.length - 1].em,
    posicao_fila: null,
    resumo: {
      titulo: cartao.titulo,
      estado_cartao: cartao.estado,
      score: cartao.score?.valor ?? null,
      faixa: cartao.score?.faixa.id ?? null,
      faca_agora: faca && cartao.faca_agora ? { catalogo_id: faca.catalogo_id, texto: faca.texto, prazo_ate: cartao.faca_agora.prazo_ate } : null,
    },
    proximo_prazo: pendente?.prazo_ate
      ? { horizonte: pendente.horizonte, prazo_ate: pendente.prazo_ate, pendentes: pendente.acoes.filter((a) => !a.feita).length }
      : null,
    progresso: cartao.progresso,
    linha_do_tempo: linha,
    plano: cartao.plano.map((h) => ({
      horizonte: h.horizonte,
      nome: h.nome,
      prazo_ate: h.prazo_ate,
      feitas: h.acoes.filter((a) => a.feita).length,
      total: h.acoes.length,
      acoes: h.acoes.map(({ catalogo_id, texto, feita, feita_em, nota }) => ({ catalogo_id, texto, feita, feita_em, nota })),
    })),
  };
}

// ---------- Assess ----------

type PerguntaCompleta = Questionario['perguntas'][number] & { familias: string[]; acoes: string[] };
const questionario = questionarioJson as unknown as Omit<Questionario, 'perguntas'> & { perguntas: PerguntaCompleta[] };
const catalogo = catalogoJson as unknown as {
  acoes: { catalogo_id: string; texto: string; porque?: string | null; esforco?: string; prazo_dias?: number }[];
};

const FAMILIAS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'];

function nivelMaturidade(percentual: number): string {
  if (percentual >= 70) return 'Gerenciado';
  if (percentual >= 40) return 'Básico';
  return 'Inicial';
}

function nota(r: RespostaAssess): number | null {
  if (r === 'nao_se_aplica') return null;
  if (r === 'nao_sei') return 0;
  return r / 4;
}

/** Aritmética em centésimos para não depender de ponto flutuante no arredondamento do M. */
function calcularM(m: number): string {
  const cent = Math.round((1.15 - 0.25 * m) * 1000) / 10; // em centésimos, com 1 casa
  const arred = Math.floor(cent + 0.5); // meio para cima
  const limitado = Math.min(115, Math.max(90, arred));
  return (limitado / 100).toFixed(2);
}

function calcularAssess(
  codigo: string,
  respostas: Record<string, RespostaAssess>,
  camadas: number[],
  criadoEm: string,
): ResultadoAssess {
  const apresentadas = questionario.perguntas.filter((p) => camadas.includes(p.camada));
  const respondidas = apresentadas.filter((p) => respostas[p.id] !== undefined);
  const contadas = respondidas.filter((p) => respostas[p.id] !== 'nao_se_aplica');
  const aplicaveis = apresentadas.filter((p) => respostas[p.id] !== 'nao_se_aplica').length;
  const somaPeso = contadas.reduce((s, p) => s + p.peso, 0);
  const m = somaPeso ? contadas.reduce((s, p) => s + p.peso * (nota(respostas[p.id]) ?? 0), 0) / somaPeso : 0;
  const cobertura = aplicaveis ? contadas.length / aplicaveis : 0;

  const niveis_funcao = questionario.funcoes.map((f) => {
    const ps = contadas.filter((p) => p.funcao === f.id);
    const peso = ps.reduce((s, p) => s + p.peso, 0);
    const percentual = peso ? Math.round((ps.reduce((s, p) => s + p.peso * (nota(respostas[p.id]) ?? 0), 0) / peso) * 100) : 0;
    return { funcao: f.id, nome: f.nome, percentual, nivel: nivelMaturidade(percentual) };
  });

  const rotulo = (r: RespostaAssess) =>
    r === 'nao_sei' ? 'Não sei' : r === 'nao_se_aplica' ? 'Não se aplica' : questionario.escala_resposta.niveis[r].rotulo;
  const ehCritica = (p: (typeof contadas)[number]) => {
    const r = respostas[p.id];
    return p.critica && (r === 'nao_sei' || r === 0 || r === 1);
  };

  const lacunas = contadas
    .filter((p) => {
      const r = respostas[p.id];
      return r === 'nao_sei' || (typeof r === 'number' && r <= 2);
    })
    .map((p) => ({
      pergunta_id: p.id,
      lacuna_id: p.lacuna.id,
      descricao: p.lacuna.descricao,
      funcao: p.funcao,
      resposta: respostas[p.id],
      resposta_rotulo: rotulo(respostas[p.id]),
      critica: ehCritica(p),
      peso: p.peso,
      acoes: p.acoes,
      _nivel: respostas[p.id] === 'nao_sei' ? -1 : (respostas[p.id] as number),
    }))
    .sort((a, b) => Number(b.critica) - Number(a.critica) || b.peso - a.peso || a._nivel - b._nivel)
    .map(({ _nivel, ...l }) => l);

  const criticas = contadas.filter(ehCritica);
  const M_base = cobertura < 0.8 ? '1.00' : calcularM(m);
  const M_por_familia = Object.fromEntries(
    FAMILIAS.map((f) => {
      if (cobertura < 0.8) return [f, '1.00'];
      const piso = criticas.some((p) => p.familias.includes(f));
      return [f, piso && Number(M_base) < 1.05 ? '1.05' : M_base];
    }),
  );

  const vistos = new Set<string>();
  const guide: ResultadoAssess['guide'] = [];
  for (const l of lacunas) {
    for (const id of l.acoes) {
      const existente = guide.find((g) => g.catalogo_id === id);
      if (existente) {
        existente.lacunas.push(l.lacuna_id);
        continue;
      }
      if (vistos.has(id)) continue;
      vistos.add(id);
      const item = catalogo.acoes.find((a) => a.catalogo_id === id);
      if (!item) continue;
      guide.push({
        ordem: guide.length + 1,
        catalogo_id: id,
        texto: item.texto,
        porque: item.porque ?? null,
        esforco: item.esforco ?? '—',
        prazo_dias: item.prazo_dias ?? 30,
        lacunas: [l.lacuna_id],
        prioridade: l.critica ? 'critica' : 'normal',
      });
    }
  }

  const percentual = Math.round(m * 100);
  const criado = Date.parse(criadoEm);
  return {
    codigo,
    perfil: 'empresa',
    criado_em: criadoEm,
    atualizado_em: isoBrasilia(Date.now()),
    valido_ate: isoBrasilia(criado + 180 * 86400_000).slice(0, 10),
    versao_questionario: questionario.versao,
    camadas: { apresentadas: camadas, camada_2_liberada: camadas.includes(2) || m >= 0.4 },
    aplicaveis,
    respondidas: respondidas.length,
    motivo: cobertura < 0.8 ? 'cobertura_insuficiente' : 'calculado',
    m: m.toFixed(2),
    maturidade_percentual: percentual,
    maturidade_nivel: nivelMaturidade(percentual),
    M_base,
    M_por_familia,
    niveis_funcao,
    lacunas_criticas: criticas.map((p) => p.id),
    lacunas,
    guide,
  };
}

interface AssessDemo {
  codigo: string;
  criado_em: string;
  camadas: number[];
  respostas: Record<string, RespostaAssess>;
}

function avaliacao(entrada: string): AssessDemo {
  const codigo = normalizarProtocolo(entrada, 'AVA') ?? naoEncontrado();
  return ler<AssessDemo>(CHAVE_ASSESS)[codigo] ?? naoEncontrado();
}

function salvarAvaliacao(a: AssessDemo): ResultadoAssess {
  gravar(CHAVE_ASSESS, { ...ler<AssessDemo>(CHAVE_ASSESS), [a.codigo]: a });
  return calcularAssess(a.codigo, a.respostas, a.camadas, a.criado_em);
}

// ---------- API ----------

export function criarApiDemonstracao(): Api {
  return {
    demonstracao: true,

    async criarCaso(novo) {
      await espera(400);
      const ano = new Date().getFullYear();
      const protocolo = `DCM-${ano}-${aleatorio(4)}-${aleatorio(4)}`;
      const pagou = novo.tipo_relato === 'pagamento' && novo.respostas.pagamento_feito === 'sim';
      const caso: CasoDemo = {
        protocolo,
        modelo: pagou ? 'R03' : 'R28',
        criado_em: isoBrasilia(Date.now()),
        relato: novo.relato,
        perfil: novo.perfil,
        tipo_relato: novo.tipo_relato,
        respostas: novo.respostas,
        marcacoes: {},
        eventos: [],
      };
      salvarCaso(caso);
      return { protocolo, estado: 'na_fila', criado_em: caso.criado_em };
    },

    async andamento(protocolo) {
      await espera(150);
      return montarAndamento(casoDoProtocolo(protocolo));
    },

    async cartao(protocolo) {
      await espera(200);
      const caso = casoDoProtocolo(protocolo);
      if (estadoDoCaso(caso) !== 'concluido') throw new ErroDaApi(409, 'em_analise', 'A análise ainda não terminou.');
      return montarCartao(caso);
    },

    async marcarAcao(protocolo, id, feita, nota) {
      await espera(150);
      const caso = casoDoProtocolo(protocolo);
      const cartao = montarCartao(caso);
      const acao = cartao.plano.flatMap((h) => h.acoes).find((a) => a.catalogo_id === id);
      if (!acao) throw new ErroDaApi(404, 'nao_encontrado', 'Ação não encontrada neste caso.');
      const em = isoBrasilia(Date.now());
      caso.marcacoes[id] = { feita, em, nota: nota === undefined ? (caso.marcacoes[id]?.nota ?? null) : mascarar(nota) || null };
      caso.eventos.push({ evento: feita ? 'acao_feita' : 'acao_desfeita', em, catalogo_id: id });
      salvarCaso(caso);
      const atualizado = montarCartao(caso);
      const nova = atualizado.plano.flatMap((h) => h.acoes).find((a) => a.catalogo_id === id)!;
      return {
        acao: { catalogo_id: nova.catalogo_id, texto: nova.texto, feita: nova.feita, feita_em: nova.feita_em, nota: nova.nota },
        progresso: atualizado.progresso,
      };
    },

    async questionario() {
      return clonar(questionario);
    },

    async criarAssess(_perfil, respostas) {
      await espera(300);
      const ano = new Date().getFullYear();
      return salvarAvaliacao({ codigo: `AVA-${ano}-${aleatorio(4)}-${aleatorio(4)}`, criado_em: isoBrasilia(Date.now()), camadas: [1], respostas });
    },

    async completarAssess(codigo, respostas) {
      await espera(300);
      const a = avaliacao(codigo);
      const atual = calcularAssess(a.codigo, a.respostas, a.camadas, a.criado_em);
      if (!atual.camadas.camada_2_liberada) throw new ErroDaApi(409, 'camada_bloqueada', 'A triagem não liberou a camada 2.');
      return salvarAvaliacao({ ...a, camadas: [1, 2], respostas: { ...a.respostas, ...respostas } });
    },

    async assess(codigo) {
      await espera(150);
      const a = avaliacao(codigo);
      return calcularAssess(a.codigo, a.respostas, a.camadas, a.criado_em);
    },
  };
}
