// Rotas no navegador (History API) e moldura comum: barra lateral com os módulos e área de trabalho
// ao lado, como em design/prototipo/prototipo-v1.html.
import { modoDemonstracao } from './api/cliente';
import { aoMudarContagem, carregarCasos } from './casos';
import { paginaAcompanhamento } from './paginas/acompanhamento';
import { paginaAssess } from './paginas/assess';
import { paginaGuia } from './paginas/guia';
import { paginaIncidente } from './paginas/incidente';
import { paginaIncidentes } from './paginas/incidentes';
import { paginaMaturidade } from './paginas/maturidade';
import { paginaNaoEncontrada } from './paginas/nao-encontrada';
import { paginaPainel } from './paginas/painel';
import { paginaRelatar } from './paginas/relatar';

/** Uma página desenha em `main` e devolve uma função de limpeza (timers, ouvintes). */
export type Pagina = (main: HTMLElement, params: Record<string, string>) => void | (() => void);

type Secao = 'painel' | 'diagnostico' | 'maturidade' | 'plano' | 'relatar' | 'incidentes';

interface Rota {
  padrao: RegExp;
  nomes: string[];
  pagina: Pagina;
  secao: Secao | null;
}

const redirecionar =
  (destino: (p: Record<string, string>) => string): Pagina =>
  (_m, p) => {
    queueMicrotask(() => navegar(destino(p), true));
  };
const cod = (p: Record<string, string>) => (p.codigo ? `/${encodeURIComponent(p.codigo)}` : '');

const ROTAS: Rota[] = [
  { padrao: /^\/$/, nomes: [], pagina: paginaPainel, secao: 'painel' },
  { padrao: /^\/relatar$/, nomes: [], pagina: paginaRelatar, secao: 'relatar' },
  { padrao: /^\/incidentes$/, nomes: [], pagina: paginaIncidentes, secao: 'incidentes' },
  { padrao: /^\/caso\/([^/]+)$/, nomes: ['protocolo'], pagina: paginaIncidente, secao: 'incidentes' },
  { padrao: /^\/acompanhar\/([^/]+)$/, nomes: ['protocolo'], pagina: paginaAcompanhamento, secao: 'incidentes' },
  { padrao: /^\/assess$/, nomes: [], pagina: paginaAssess, secao: 'diagnostico' },
  { padrao: /^\/assess\/maturidade(?:\/([^/]+))?$/, nomes: ['codigo'], pagina: paginaMaturidade, secao: 'maturidade' },
  { padrao: /^\/guide(?:\/([^/]+))?$/, nomes: ['codigo'], pagina: paginaGuia, secao: 'plano' },
  // Endereços antigos
  { padrao: /^\/acompanhar$/, nomes: [], pagina: redirecionar(() => '/incidentes'), secao: 'incidentes' },
  { padrao: /^\/maturidade$/, nomes: [], pagina: redirecionar(() => '/assess'), secao: 'diagnostico' },
  { padrao: /^\/maturidade\/([^/]+)$/, nomes: ['codigo'], pagina: redirecionar((p) => `/assess/maturidade${cod(p)}`), secao: 'maturidade' },
  { padrao: /^\/guia(?:\/([^/]+))?$/, nomes: ['codigo'], pagina: redirecionar((p) => `/guide${cod(p)}`), secao: 'plano' },
];

const NAV: [string, [Secao, string, string][]][] = [
  ['Visão geral', [['painel', '/', 'Painel']]],
  [
    'Assess',
    [
      ['diagnostico', '/assess', 'Diagnóstico'],
      ['maturidade', '/assess/maturidade', 'Maturidade'],
    ],
  ],
  ['Guide', [['plano', '/guide', 'Plano de ação']]],
  [
    'Chat',
    [
      ['relatar', '/relatar', 'Relatar incidente'],
      ['incidentes', '/incidentes', 'Incidentes'],
    ],
  ],
];

const SIMBOLO = `<svg class="dc-marca__simbolo" viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.75" y="1.75" width="6.5" height="6.5"/><rect x="10.75" y="1.75" width="6.5" height="6.5"/><rect x="19.75" y="1.75" width="6.5" height="6.5"/><rect x="1.75" y="10.75" width="6.5" height="6.5"/><rect x="10.75" y="10.75" width="6.5" height="6.5"/><rect x="1.75" y="19.75" width="6.5" height="6.5"/><rect x="10.75" y="19.75" width="6.5" height="6.5"/><rect x="19.75" y="19.75" width="6.5" height="6.5"/></g><rect x="19" y="10" width="8" height="8" style="fill:var(--cor-acento)"/></svg>`;

function moldura(app: HTMLElement): HTMLElement {
  const nav = NAV.map(
    ([grupo, itens]) =>
      `<div class="navgrupo"><span>${grupo}</span>${itens
        .map(([secao, href, rotulo]) => `<a class="nav-item" href="${href}" data-secao="${secao}">${rotulo}${secao === 'incidentes' ? '<i data-contagem></i>' : ''}</a>`)
        .join('')}</div>`,
  ).join('');
  app.innerHTML = `
<div class="app">
  <aside class="side" aria-label="Módulos">
    <a class="dc-marca" href="/">${SIMBOLO}<span class="dc-marca__nome">dCyberMatrix</span></a>
    <p class="side__servico">Inteligência em Assistência e Recomendação em Cibersegurança</p>
    <nav aria-label="Principal" style="display: contents">${nav}</nav>
    <div class="side__rodape">
      ${modoDemonstracao ? '<p class="demo">Modo demonstração: respostas de casos de exemplo; nada sai do navegador.</p>' : ''}
      <button class="dc-tema" type="button" data-alternar-tema aria-pressed="false">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5a6.5 6.5 0 0 1 0 13z" fill="currentColor"/></svg>
        <span>Tema escuro</span>
      </button>
      <p class="side__aviso">A análise é automática e pode errar. Não substitui o banco, a polícia nem um advogado.</p>
    </div>
  </aside>
  <main class="area" id="conteudo" tabindex="-1"><div class="wrap"></div></main>
</div>`;
  return app.querySelector<HTMLElement>('.wrap')!;
}

// ---------- tema (mesma regra de design/tema.js) ----------

function temaAtual(): string {
  return document.documentElement.getAttribute('data-tema') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro');
}

function aplicarTema(tema: string, salvar: boolean): void {
  document.documentElement.setAttribute('data-tema', tema);
  if (salvar) {
    try {
      localStorage.setItem('dc-tema', tema);
    } catch {
      /* modo privado */
    }
  }
  document.querySelectorAll('[data-alternar-tema]').forEach((b) => {
    b.setAttribute('aria-pressed', 'false');
    const r = b.querySelector('span');
    if (r) r.textContent = tema === 'escuro' ? 'Tema claro' : 'Tema escuro';
  });
}

// ---------- navegação ----------

let limpar: (() => void) | void;
let main: HTMLElement;
let ultimoCaminho = '';

export function navegar(caminho: string, substituir = false): void {
  if (substituir) history.replaceState(null, '', caminho);
  else history.pushState(null, '', caminho);
  desenhar(true);
}

function desenhar(focar: boolean): void {
  ultimoCaminho = location.pathname + location.search;
  if (typeof limpar === 'function') limpar();
  const caminho = location.pathname.replace(/\/+$/, '') || '/';
  let rota: Rota | undefined;
  let params: Record<string, string> = {};
  for (const r of ROTAS) {
    const m = r.padrao.exec(caminho);
    if (m) {
      rota = r;
      params = Object.fromEntries(r.nomes.map((n, i) => [n, m[i + 1] ? decodeURIComponent(m[i + 1]) : '']).filter(([, v]) => v));
      break;
    }
  }
  document.querySelectorAll<HTMLAnchorElement>('.nav-item').forEach((a) => {
    if (a.dataset.secao === rota?.secao) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  // Elemento novo a cada página: os ouvintes da página anterior saem junto com o elemento antigo.
  const novo = main.cloneNode(false) as HTMLElement;
  main.replaceWith(novo);
  main = novo;
  limpar = (rota?.pagina ?? paginaNaoEncontrada)(main, params);
  if (focar) {
    const area = document.getElementById('conteudo')!;
    area.scrollTop = 0;
    (main.querySelector<HTMLElement>('h1') ?? area).focus({ preventScroll: true });
  }
}

export function iniciarRotas(app: HTMLElement): void {
  main = moldura(app);
  aplicarTema(temaAtual(), false);
  aoMudarContagem((n) => {
    const i = document.querySelector('[data-contagem]');
    if (i) {
      i.textContent = n ? String(n) : '';
      i.setAttribute('aria-label', n ? `${n} em andamento` : '');
    }
  });

  document.addEventListener('click', (ev) => {
    const alvo = ev.target as Element;
    if (alvo.closest('[data-alternar-tema]')) {
      aplicarTema(temaAtual() === 'escuro' ? 'claro' : 'escuro', true);
      return;
    }
    const link = alvo.closest('a');
    if (!link || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const href = link.getAttribute('href');
    if (!href || !href.startsWith('/') || link.target || link.hasAttribute('download')) return;
    ev.preventDefault();
    if (href === location.pathname + location.search) {
      desenhar(true);
      return;
    }
    navegar(href);
  });

  // Âncoras dentro da página (#por-que) também disparam popstate: só redesenha se o caminho mudou.
  addEventListener('popstate', () => {
    if (location.pathname + location.search !== ultimoCaminho) desenhar(true);
  });
  desenhar(false);
  // Contagem de incidentes em andamento na barra lateral (as páginas que listam casos atualizam de novo).
  carregarCasos().catch(() => undefined);
}
