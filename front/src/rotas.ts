// Rotas no navegador (History API) e moldura comum das páginas.
import { modoDemonstracao } from './api/cliente';
import { paginaAcompanhamento } from './paginas/acompanhamento';
import { paginaAssess } from './paginas/assess';
import { paginaChat } from './paginas/chat';
import { paginaGuia } from './paginas/guia';
import { paginaIncidente } from './paginas/incidente';
import { paginaNaoEncontrada } from './paginas/nao-encontrada';

/** Uma página desenha em `main` e devolve uma função de limpeza (timers, ouvintes). */
export type Pagina = (main: HTMLElement, params: Record<string, string>) => void | (() => void);

interface Rota {
  padrao: RegExp;
  nomes: string[];
  pagina: Pagina;
  secao: 'relatar' | 'acompanhar' | 'assess' | 'guia' | null;
}

const ROTAS: Rota[] = [
  { padrao: /^\/$/, nomes: [], pagina: paginaChat, secao: 'relatar' },
  { padrao: /^\/caso\/([^/]+)$/, nomes: ['protocolo'], pagina: paginaIncidente, secao: 'acompanhar' },
  { padrao: /^\/acompanhar(?:\/([^/]+))?$/, nomes: ['protocolo'], pagina: paginaAcompanhamento, secao: 'acompanhar' },
  { padrao: /^\/assess$/, nomes: [], pagina: paginaAssess, secao: 'assess' },
  // Endereços antigos: /maturidade virou /assess e o resultado fica no Guide (/guide; /guia também redireciona).
  { padrao: /^\/maturidade$/, nomes: [], pagina: () => queueMicrotask(() => navegar(`/assess${location.search}`, true)), secao: 'assess' },
  { padrao: /^\/maturidade\/([^/]+)$/, nomes: ['codigo'], pagina: (_m, p) => queueMicrotask(() => navegar(`/guide/${encodeURIComponent(p.codigo)}`, true)), secao: 'guia' },
  { padrao: /^\/guia(?:\/([^/]+))?$/, nomes: ['codigo'], pagina: (_m, p) => queueMicrotask(() => navegar(p.codigo ? `/guide/${encodeURIComponent(p.codigo)}` : '/guide', true)), secao: 'guia' },
  { padrao: /^\/guide(?:\/([^/]+))?$/, nomes: ['codigo'], pagina: paginaGuia, secao: 'guia' },
];

const SIMBOLO = `<svg class="dc-marca__simbolo" viewBox="0 0 28 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.75" y="1.75" width="6.5" height="6.5"/><rect x="10.75" y="1.75" width="6.5" height="6.5"/><rect x="19.75" y="1.75" width="6.5" height="6.5"/><rect x="1.75" y="10.75" width="6.5" height="6.5"/><rect x="10.75" y="10.75" width="6.5" height="6.5"/><rect x="1.75" y="19.75" width="6.5" height="6.5"/><rect x="10.75" y="19.75" width="6.5" height="6.5"/><rect x="19.75" y="19.75" width="6.5" height="6.5"/></g><rect x="19" y="10" width="8" height="8" style="fill:var(--cor-acento)"/></svg>`;

function moldura(app: HTMLElement): HTMLElement {
  app.innerHTML = `
${modoDemonstracao ? '<div class="dc-faixa-exemplo"><div class="dc-pagina">Modo demonstração: as respostas vêm de casos de exemplo e nada sai do seu navegador.</div></div>' : ''}
<header class="dc-cabecalho">
  <div class="dc-pagina">
    <a class="dc-marca" href="/">
      ${SIMBOLO}
      <span class="dc-marca__nome">dCyberMatrix</span>
      <span class="dc-marca__servico">Inteligência em Assistência e Recomendação em Cibersegurança</span>
    </a>
    <nav class="nav" aria-label="Principal">
      <a href="/" data-secao="relatar">Chat</a>
      <a href="/acompanhar" data-secao="acompanhar">Acompanhar</a>
      <a href="/assess" data-secao="assess">Assess</a>
      <a href="/guide" data-secao="guia">Guide</a>
    </nav>
    <button class="dc-tema" type="button" data-alternar-tema aria-pressed="false">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5a6.5 6.5 0 0 1 0 13z" fill="currentColor"/></svg>
      Tema escuro
    </button>
  </div>
</header>
<main id="conteudo" class="dc-pagina" tabindex="-1"></main>
<footer class="dc-rodape"><div class="dc-pagina"><span>dCyberMatrix · PIEMP (CNPq/Sebrae/UFG) · MVP</span><span>A análise é automática e pode errar. Não substitui o banco, a polícia nem um advogado.</span></div></footer>`;
  return app.querySelector('main')!;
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
  document.querySelectorAll('[data-alternar-tema]').forEach((b) => b.setAttribute('aria-pressed', String(tema === 'escuro')));
}

// ---------- navegação ----------

let limpar: (() => void) | void;
let main: HTMLElement;

export function navegar(caminho: string, substituir = false): void {
  if (substituir) history.replaceState(null, '', caminho);
  else history.pushState(null, '', caminho);
  desenhar(true);
}

function desenhar(focar: boolean): void {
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
  document.querySelectorAll<HTMLAnchorElement>('.nav a').forEach((a) => {
    if (a.dataset.secao === rota?.secao) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  // Elemento novo a cada página: os ouvintes da página anterior saem junto com o elemento antigo.
  const novo = main.cloneNode(false) as HTMLElement;
  main.replaceWith(novo);
  main = novo;
  limpar = (rota?.pagina ?? paginaNaoEncontrada)(main, params);
  if (focar) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

export function iniciarRotas(app: HTMLElement): void {
  main = moldura(app);
  aplicarTema(temaAtual(), false);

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

  addEventListener('popstate', () => desenhar(true));
  desenhar(false);
}
