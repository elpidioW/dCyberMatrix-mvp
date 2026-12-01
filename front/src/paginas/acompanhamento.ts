// Acompanhamento por protocolo (design/telas/acompanhamento.html):
// GET /casos/{protocolo}/andamento e PUT /casos/{protocolo}/acoes/{id}.
import { api, ErroDaApi } from '../api/cliente';
import type { Andamento, HorizonteResumo } from '../api/tipos';
import { navegar, type Pagina } from '../rotas';
import { dataHora, diaHora, esc, FAIXAS, HORIZONTES, lembrarProtocolo, protocolosLembrados, restante, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const INTERVALO_MS = 3000;

function formulario(protocolo: string): string {
  const lembrados = protocolosLembrados().filter((p) => p !== protocolo);
  return `
<form class="dc-pilha" role="search" aria-label="Abrir um caso pelo protocolo" style="max-width: 36rem" data-busca>
  <p class="dc-sobretitulo">Acompanhamento</p>
  <h1 class="dc-titulo-pagina">Seu caso, passo a passo</h1>
  <div class="dc-campo">
    <label class="dc-campo__rotulo" for="protocolo">Número do protocolo</label>
    <div class="dc-linha" style="flex-wrap: nowrap; align-items: stretch">
      <input class="dc-entrada dc-entrada--protocolo" id="protocolo" name="protocolo" value="${esc(protocolo)}" placeholder="DCM-2026-XXXX-XXXX" autocomplete="off" spellcheck="false" style="flex: 1; min-width: 0" aria-describedby="protocolo-ajuda">
      <button class="dc-botao" type="submit">Abrir</button>
    </div>
    <p class="dc-campo__ajuda" id="protocolo-ajuda">Está no fim da conversa e no cartão do incidente.</p>
  </div>
  ${
    lembrados.length
      ? `<p class="dc-legenda">Abertos neste aparelho: ${lembrados.map((p) => `<a class="dc-mono" href="/acompanhar/${encodeURIComponent(p)}">${esc(p)}</a>`).join(' · ')}</p>`
      : ''
  }
</form>`;
}

function seloResumo(a: Andamento): string {
  const r = a.resumo!;
  if (r.estado_cartao === 'inconclusivo') return seloInconclusivo();
  if (r.estado_cartao === 'sem_ameaca') return seloSemAmeaca();
  return r.faixa ? selo(r.faixa, `${FAIXAS[r.faixa].nome} · ${r.score}`) : '';
}

function ultimaFeita(h: HorizonteResumo): string | null {
  const datas = h.acoes.map((x) => x.feita_em).filter((x): x is string => !!x).sort();
  return datas[datas.length - 1] ?? null;
}

function linhaDoTempo(a: Andamento): string {
  const itens: string[] = [];
  const evento = (nome: string) => a.linha_do_tempo.find((e) => e.evento === nome)?.em;
  const recebido = evento('relato_recebido') ?? a.criado_em;
  itens.push(`<li data-estado="feito"><div><p>Relato recebido</p><p class="dc-tempo__quando">${esc(diaHora(recebido))}</p></div></li>`);
  const gerado = evento('cartao_gerado');
  if (gerado) itens.push(`<li data-estado="feito"><div><p>Análise concluída e cartão gerado</p><p class="dc-tempo__quando">${esc(diaHora(gerado))}</p></div></li>`);
  let agoraMarcado = false;
  for (const h of a.plano) {
    const curto = `${HORIZONTES[h.horizonte].rotulo.toLowerCase()} ${HORIZONTES[h.horizonte].valor} ${HORIZONTES[h.horizonte].unidade}`;
    if (h.feitas === h.total) {
      const em = ultimaFeita(h);
      itens.push(`<li data-estado="feito"><div><p>Ações ${esc(curto)} feitas</p><p class="dc-tempo__quando">${em ? esc(diaHora(em)) : ''}</p></div></li>`);
    } else if (!agoraMarcado) {
      agoraMarcado = true;
      itens.push(`<li data-estado="agora"><div><p>Ações ${esc(curto)}: ${h.feitas} de ${h.total} ${h.feitas === 1 ? 'feita' : 'feitas'}</p><p class="dc-tempo__quando">agora</p></div></li>`);
    } else {
      itens.push(`<li><div><p>Ações ${esc(curto)}</p><p class="dc-tempo__quando">${h.prazo_ate ? `até ${esc(diaHora(h.prazo_ate))}` : ''}</p></div></li>`);
    }
  }
  return `<ol class="dc-tempo">${itens.join('')}</ol>`;
}

function proximoPrazo(a: Andamento): string {
  if (!a.proximo_prazo) {
    return `<div class="dc-aviso dc-aviso--neutro"><p class="dc-aviso__titulo">Nenhum prazo pendente</p><p>As ações com prazo estão todas marcadas. Veja a prevenção no cartão completo para não repetir.</p></div>`;
  }
  const h = a.plano.find((x) => x.horizonte === a.proximo_prazo!.horizonte);
  const pendentes = h?.acoes.filter((x) => !x.feita) ?? [];
  const r = restante(a.proximo_prazo.prazo_ate);
  const primeira = pendentes[0];
  return `
<div class="dc-aviso dc-aviso--${r.vencido ? 'alto' : 'info'}" style="flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--e-4)">
  <div class="dc-pilha" style="gap: var(--e-1); flex: 1 1 16rem">
    <p class="dc-aviso__titulo">${r.vencido ? 'Prazo vencido' : 'Próximo prazo'}</p>
    <p>${primeira ? `<b>${esc(primeira.texto)}</b>` : ''}${pendentes.length > 1 ? ` E mais ${pendentes.length - 1} ${pendentes.length - 1 === 1 ? 'ação' : 'ações'} neste prazo.` : ''}</p>
    ${r.vencido ? '<p class="dc-legenda" style="color: var(--cor-texto)">Ainda vale fazer: quanto antes, melhor.</p>' : ''}
  </div>
  <div class="dc-prazo">
    <span class="dc-prazo__rotulo">${r.vencido ? 'Venceu há' : 'Faltam'}</span>
    <span class="dc-prazo__valor">${r.html}</span>
    <span class="dc-prazo__quando">até ${esc(diaHora(a.proximo_prazo.prazo_ate))}</span>
  </div>
</div>`;
}

function checklist(a: Andamento): string {
  const atual = a.proximo_prazo?.horizonte;
  const horizontes = a.plano
    .map((h) => {
      const def = HORIZONTES[h.horizonte];
      const quando = `${h.prazo_ate ? `até ${diaHora(h.prazo_ate)} · ` : ''}${h.feitas} de ${h.total}`;
      const acoes = h.acoes
        .map((x) => {
          const id = `acao-${x.catalogo_id}`;
          return `<li class="dc-acao dc-acao--marcavel">
  <label class="dc-marcar"><input type="checkbox" id="${esc(id)}" data-acao="${esc(x.catalogo_id)}"${x.feita ? ' checked' : ''}><span class="dc-acao__corpo"><span class="dc-marcar__texto">${esc(x.texto)}</span><span class="dc-acao__meta">${
    x.nota ? `<span>${esc(x.nota)}</span>` : ''
  }${x.feita && x.feita_em ? `<span>Feita em ${esc(diaHora(x.feita_em))}</span>` : ''}<span class="dc-mono">${esc(x.catalogo_id)}</span></span></span></label>
  <details class="nao-imprimir"><summary class="dc-legenda">${x.nota ? 'Mudar a anotação' : 'Anotar'}<span class="dc-visualmente-oculto"> para ${esc(x.catalogo_id)}</span></summary>
    <form class="nota-acao" data-nota="${esc(x.catalogo_id)}">
      <label class="dc-visualmente-oculto" for="nota-${esc(x.catalogo_id)}">Anotação (até 280 caracteres)</label>
      <input class="dc-entrada" id="nota-${esc(x.catalogo_id)}" maxlength="280" value="${esc(x.nota ?? '')}" placeholder="Ex.: protocolo do banco anotado às 14h18">
      <button class="dc-botao dc-botao--secundario" type="submit">Salvar</button>
    </form>
  </details>
</li>`;
        })
        .join('');
      return `<div class="dc-horizonte"><div class="dc-prazo${h.horizonte === atual ? ' dc-prazo--agora' : ''}"><span class="dc-prazo__rotulo">${def.rotulo}</span><span class="dc-prazo__valor">${def.valor}<small>${def.unidade}</small></span><span class="dc-prazo__quando">${esc(quando)}</span></div><ul class="dc-acoes">${acoes}</ul></div>`;
    })
    .join('');
  return `
<section class="dc-pilha" aria-labelledby="acoes-titulo">
  <div class="dc-linha dc-linha--entre" style="align-items: flex-end">
    <h2 class="dc-titulo-secao" id="acoes-titulo" style="flex: 1 1 20rem">Ações</h2>
    <p class="dc-legenda dc-num" style="padding-bottom: 2px" role="status"><b style="color: var(--cor-texto)">${a.progresso.feitas} de ${a.progresso.total}</b> feitas</p>
  </div>
  <p class="dc-legenda dc-leitura">Marque o que já fez. As marcações ficam guardadas com o protocolo. Anotações passam pela mesma máscara do relato: não escreva senhas.</p>
  <p class="dc-legenda" role="alert" data-erro hidden></p>
  <div class="dc-horizontes">${horizontes}</div>
  <div class="dc-linha">
    <a class="dc-botao dc-botao--secundario" href="/caso/${encodeURIComponent(a.protocolo)}">Ver o cartão completo</a>
    <a class="dc-botao dc-botao--discreto" href="/maturidade">Avaliar a maturidade da empresa para não repetir</a>
  </div>
</section>`;
}

function situacao(a: Andamento): string {
  const r = a.resumo!;
  const tudo = a.progresso.total > 0 && a.progresso.feitas === a.progresso.total;
  return `
<div class="dc-grade dc-grade--lateral">
  <section class="dc-pilha" aria-labelledby="situacao">
    <div class="dc-linha dc-linha--entre">
      <h2 class="dc-titulo-sub" id="situacao">${esc(r.titulo)}</h2>
      ${seloResumo(a)}
    </div>
    <dl class="dc-dados">
      <dt>Protocolo</dt><dd class="dc-mono">${esc(a.protocolo)}</dd>
      <dt>Aberto em</dt><dd class="dc-num">${esc(dataHora(a.criado_em))}</dd>
      <dt>Situação</dt><dd><span class="dc-etiqueta">${tudo ? 'Ações concluídas' : 'Em andamento'}</span></dd>
    </dl>
    ${proximoPrazo(a)}
  </section>
  <section class="dc-pilha" aria-labelledby="linha-titulo">
    <h2 class="dc-sobretitulo" id="linha-titulo">Linha do tempo</h2>
    ${linhaDoTempo(a)}
  </section>
</div>`;
}

export const paginaAcompanhamento: Pagina = (main, { protocolo = '' }) => {
  document.title = 'Acompanhamento · dCyberMatrix';
  let ativo = true;
  let timer: number | undefined;

  main.innerHTML = `<div class="dc-pilha dc-pilha--secoes topo">${formulario(protocolo)}<div data-caso></div></div>`;
  const area = main.querySelector<HTMLElement>('[data-caso]')!;

  async function carregar(focarId?: string): Promise<void> {
    if (!protocolo) return;
    if (!area.innerHTML) area.innerHTML = '<p class="carregando" role="status">Carregando o caso…</p>';
    try {
      const a = await (await api()).andamento(protocolo);
      if (!ativo) return;
      lembrarProtocolo(a.protocolo);
      if (a.estado !== 'concluido' || !a.resumo) {
        area.innerHTML = `<div class="dc-aviso dc-aviso--info" role="status"><p class="dc-aviso__titulo">${a.estado === 'na_fila' ? 'Na fila' : 'Analisando'}</p><p>O cartão fica pronto em até 2 minutos. Esta página se atualiza sozinha.${a.posicao_fila ? ` Posição na fila: ${a.posicao_fila}.` : ''}</p></div>`;
        timer = window.setTimeout(() => void carregar(), INTERVALO_MS);
        return;
      }
      document.title = `Acompanhamento · ${a.protocolo} · dCyberMatrix`;
      area.innerHTML = `<div class="dc-pilha dc-pilha--secoes">${situacao(a)}${checklist(a)}</div>`;
      if (focarId) document.getElementById(focarId)?.focus();
    } catch (e) {
      if (!ativo) return;
      const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
      area.innerHTML = `<div class="dc-aviso dc-aviso--neutro" role="alert"><p class="dc-aviso__titulo">${naoAchou ? 'Protocolo não encontrado' : 'Não foi possível abrir o caso'}</p><p>${
        naoAchou ? 'Confira o número: ele tem o formato DCM-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : '')
      }</p></div>`;
    }
  }

  function mostrarErro(texto: string): void {
    const p = area.querySelector<HTMLElement>('[data-erro]');
    if (p) {
      p.textContent = texto;
      p.hidden = false;
    }
  }

  const aoEnviar = async (ev: SubmitEvent) => {
    const form = ev.target as HTMLFormElement;
    if (form.matches('[data-busca]')) {
      ev.preventDefault();
      const valor = form.querySelector('input')!.value.trim().toUpperCase();
      if (valor) navegar(`/acompanhar/${encodeURIComponent(valor)}`);
      return;
    }
    const id = form.dataset.nota;
    if (!id) return;
    ev.preventDefault();
    const nota = form.querySelector('input')!.value.trim();
    const marcado = area.querySelector<HTMLInputElement>(`input[data-acao="${CSS.escape(id)}"]`)?.checked ?? false;
    try {
      await (await api()).marcarAcao(protocolo, id, marcado, nota);
      if (ativo) await carregar(`acao-${id}`);
    } catch (e) {
      mostrarErro(e instanceof Error ? e.message : 'Não foi possível salvar a anotação.');
    }
  };

  const aoMudar = async (ev: Event) => {
    const caixa = ev.target as HTMLInputElement;
    const id = caixa.dataset.acao;
    if (!id) return;
    caixa.disabled = true;
    try {
      await (await api()).marcarAcao(protocolo, id, caixa.checked);
      if (ativo) await carregar(caixa.id);
    } catch (e) {
      caixa.checked = !caixa.checked;
      caixa.disabled = false;
      mostrarErro(e instanceof Error ? e.message : 'Não foi possível salvar a marcação.');
    }
  };

  main.addEventListener('submit', (ev) => void aoEnviar(ev));
  main.addEventListener('change', (ev) => void aoMudar(ev));
  if (protocolo) void carregar();
  else main.querySelector<HTMLInputElement>('#protocolo')?.focus();

  return () => {
    ativo = false;
    clearTimeout(timer);
  };
};
