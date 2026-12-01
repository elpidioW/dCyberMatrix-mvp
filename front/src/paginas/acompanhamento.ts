// Acompanhamento, como a tela "acompanhamento" do protótipo: checklist das ações por prazo, prazos e
// linha do tempo. GET /casos/{protocolo}/andamento e PUT /casos/{protocolo}/acoes/{id}.
import { api, ErroDaApi } from '../api/cliente';
import type { Andamento, HorizonteResumo } from '../api/tipos';
import { emAndamento } from '../casos';
import type { Pagina } from '../rotas';
import { barra, cabecalho, etapas, seloDoCaso } from '../ui';
import { diaHora, esc, HORIZONTES, lembrarProtocolo, restante } from '../util';

const INTERVALO_MS = 3000;

function rotuloHorizonte(h: HorizonteResumo): string {
  const def = HORIZONTES[h.horizonte];
  return `${def.rotulo} ${def.valor} ${def.unidade}`;
}

function checklist(a: Andamento): string {
  const atual = a.proximo_prazo?.horizonte;
  const grupos = a.plano
    .map((h) => {
      const itens = h.acoes
        .map((x) => {
          const id = `acao-${x.catalogo_id}`;
          const pill = x.feita
            ? '<span class="pill pill--feito">Concluída</span>'
            : `<span class="pill${h.horizonte === atual ? ' pill--alto' : ''}">${esc(h.prazo_ate ? `Até ${diaHora(h.prazo_ate)}` : rotuloHorizonte(h))}</span>`;
          return `<div class="item">
  <div>
    <label class="dc-marcar"><input type="checkbox" id="${esc(id)}" data-acao="${esc(x.catalogo_id)}"${x.feita ? ' checked' : ''}><span class="pilha" style="gap: 2px"><b class="dc-marcar__texto">${esc(x.texto)}</b><span class="dc-legenda dc-pequeno">${
      x.nota ? `${esc(x.nota)} · ` : ''
    }${x.feita && x.feita_em ? `Feita em ${esc(diaHora(x.feita_em))} · ` : ''}<span class="dc-mono">${esc(x.catalogo_id)}</span></span></span></label>
    <details class="nao-imprimir" style="margin-left: calc(22px + var(--e-3))"><summary class="dc-legenda dc-pequeno">${x.nota ? 'Mudar a anotação' : 'Anotar'}<span class="dc-visualmente-oculto"> para ${esc(x.catalogo_id)}</span></summary>
      <form class="nota-acao" data-nota="${esc(x.catalogo_id)}">
        <label class="dc-visualmente-oculto" for="nota-${esc(x.catalogo_id)}">Anotação (até 280 caracteres)</label>
        <input class="dc-entrada" id="nota-${esc(x.catalogo_id)}" maxlength="280" value="${esc(x.nota ?? '')}" placeholder="Ex.: protocolo do banco anotado às 14h18">
        <button class="dc-botao dc-botao--secundario btn-sm" type="submit">Salvar</button>
      </form>
    </details>
  </div>
  ${pill}
</div>`;
        })
        .join('');
      return `<div class="pilha" style="gap: var(--e-2)"><div class="titulo-linha"><h3>${esc(h.nome)}</h3><span class="dc-legenda dc-pequeno dc-num">${esc(rotuloHorizonte(h))} · ${h.feitas} de ${h.total}</span></div><div class="lista checklist">${itens}</div></div>`;
    })
    .join('');
  const { feitas, total } = a.progresso;
  return `<section class="card" aria-labelledby="acoes-titulo">
  <div class="titulo-linha"><h2 id="acoes-titulo">Ações</h2><span class="dc-legenda dc-pequeno dc-num" role="status">${feitas} de ${total} concluídas</span></div>
  ${barra(total ? (feitas / total) * 100 : 0)}
  <p class="dc-legenda dc-pequeno">Marque o que já fez. As marcações ficam guardadas com o protocolo. Anotações passam pela mesma máscara do relato: não escreva senhas.</p>
  <p class="dc-campo__erro" role="alert" data-erro hidden></p>
  ${grupos}
</section>`;
}

function prazos(a: Andamento): string {
  let destaque = '';
  if (a.proximo_prazo) {
    const r = restante(a.proximo_prazo.prazo_ate);
    destaque = `<div class="dc-aviso dc-aviso--${r.vencido ? 'alto' : 'info'}"><div class="dc-linha dc-linha--entre" style="align-items: flex-end"><p class="dc-aviso__titulo">${r.vencido ? 'Prazo vencido' : 'Próximo prazo'}</p><div class="dc-prazo" style="text-align: right"><span class="dc-prazo__rotulo">${r.vencido ? 'Venceu há' : 'Faltam'}</span><span class="dc-prazo__valor">${r.html}</span></div></div><p class="dc-pequeno">${a.proximo_prazo.pendentes} ${a.proximo_prazo.pendentes === 1 ? 'ação pendente' : 'ações pendentes'} até ${esc(diaHora(a.proximo_prazo.prazo_ate))}.${r.vencido ? ' Ainda vale fazer: quanto antes, melhor.' : ''}</p></div>`;
  } else {
    destaque = '<div class="dc-aviso dc-aviso--neutro"><p class="dc-aviso__titulo">Nenhum prazo pendente</p><p class="dc-pequeno">As ações com prazo estão todas marcadas. Veja a prevenção no cartão para não repetir.</p></div>';
  }
  const linhas = a.plano
    .map((h) => {
      const tudo = h.feitas === h.total;
      const pill = tudo ? '<span class="pill pill--feito">Feito</span>' : h.horizonte === a.proximo_prazo?.horizonte ? '<span class="pill pill--alto">Agora</span>' : `<span class="pill">${h.feitas} de ${h.total}</span>`;
      return `<div class="item"><div><b>${esc(h.nome)}</b><div class="dc-legenda dc-pequeno">${esc(rotuloHorizonte(h))}${h.prazo_ate ? ` · até ${esc(diaHora(h.prazo_ate))}` : ''}</div></div>${pill}</div>`;
    })
    .join('');
  return `<div class="card"><h2>Prazos</h2>${destaque}<div class="lista">${linhas}</div></div>`;
}

function linhaDoTempo(a: Andamento): string {
  const itens: string[] = [];
  const evento = (nome: string) => a.linha_do_tempo.find((e) => e.evento === nome)?.em;
  itens.push(`<li data-estado="feito"><div><p>Relato recebido</p><p class="dc-tempo__quando">${esc(diaHora(evento('relato_recebido') ?? a.criado_em))}</p></div></li>`);
  const gerado = evento('cartao_gerado');
  if (gerado) itens.push(`<li data-estado="feito"><div><p>Análise concluída e cartão gerado</p><p class="dc-tempo__quando">${esc(diaHora(gerado))}</p></div></li>`);
  let agora = false;
  for (const h of a.plano) {
    const curto = rotuloHorizonte(h).toLowerCase();
    if (h.feitas === h.total) {
      const datas = h.acoes.map((x) => x.feita_em).filter((x): x is string => !!x).sort();
      const em = datas[datas.length - 1];
      itens.push(`<li data-estado="feito"><div><p>Ações ${esc(curto)} feitas</p><p class="dc-tempo__quando">${em ? esc(diaHora(em)) : ''}</p></div></li>`);
    } else if (!agora) {
      agora = true;
      itens.push(`<li data-estado="agora"><div><p>Ações ${esc(curto)}: ${h.feitas} de ${h.total}</p><p class="dc-tempo__quando">agora</p></div></li>`);
    } else {
      itens.push(`<li><div><p>Ações ${esc(curto)}</p><p class="dc-tempo__quando">${h.prazo_ate ? `até ${esc(diaHora(h.prazo_ate))}` : ''}</p></div></li>`);
    }
  }
  return `<div class="card"><h2>Linha do tempo</h2><ol class="dc-tempo">${itens.join('')}</ol></div>`;
}

function tela(a: Andamento): string {
  const p = encodeURIComponent(a.protocolo);
  const ativo = emAndamento(a);
  const direita = `${seloDoCaso(a)}${ativo ? '' : '<span class="pill">Ações concluídas</span>'}<a class="dc-botao dc-botao--secundario" href="/caso/${p}">Ver Cartão do Incidente</a>`;
  return `${ativo ? etapas('acompanhamento', a.protocolo) : ''}${cabecalho('Acompanhamento', 'Checklist do incidente', `<span class="dc-mono">${esc(a.protocolo)}</span> · ${esc(a.resumo?.titulo ?? '')}`, direita)}
<div class="grid split">
  ${checklist(a)}
  <div class="pilha">
    ${prazos(a)}
    ${linhaDoTempo(a)}
    <div class="card"><h3>Para não acontecer de novo</h3><p class="dc-legenda dc-pequeno">O diagnóstico do Assess mostra as lacunas da empresa e o Guide monta o plano de prevenção.</p><a class="dc-botao dc-botao--secundario btn-sm" style="align-self: flex-start" href="/assess">Fazer o diagnóstico</a></div>
  </div>
</div>`;
}

export const paginaAcompanhamento: Pagina = (main, { protocolo = '' }) => {
  document.title = 'Acompanhamento · dCyberMatrix';
  let ativo = true;
  let timer: number | undefined;
  main.innerHTML = '<p class="carregando" role="status">Carregando o caso…</p>';

  async function carregar(focarId?: string): Promise<void> {
    try {
      const a = await (await api()).andamento(protocolo);
      if (!ativo) return;
      lembrarProtocolo(a.protocolo);
      if (a.estado !== 'concluido' || !a.resumo) {
        main.innerHTML = `${etapas('analise', a.protocolo)}${cabecalho('Acompanhamento', a.estado === 'na_fila' ? 'Na fila de análise' : 'Analisando o relato', `<span class="dc-mono">${esc(a.protocolo)}</span> · O cartão fica pronto em até 2 minutos. Esta página se atualiza sozinha.${a.posicao_fila ? ` Posição na fila: ${a.posicao_fila}.` : ''}`)}`;
        timer = window.setTimeout(() => void carregar(), INTERVALO_MS);
        return;
      }
      document.title = `Acompanhamento · ${a.protocolo} · dCyberMatrix`;
      main.innerHTML = tela(a);
      if (focarId) document.getElementById(focarId)?.focus();
    } catch (e) {
      if (!ativo) return;
      const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
      main.innerHTML = `${cabecalho('Acompanhamento', naoAchou ? 'Protocolo não encontrado' : 'Não foi possível abrir o caso', naoAchou ? 'Confira o número: ele tem o formato DCM-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : ''))}<div class="dc-linha"><a class="dc-botao" href="/incidentes">Digitar o protocolo de novo</a></div>`;
    }
  }

  function mostrarErro(texto: string): void {
    const p = main.querySelector<HTMLElement>('[data-erro]');
    if (p) {
      p.textContent = ` ${texto}`;
      p.hidden = false;
    }
  }

  main.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const id = form.dataset.nota;
    if (!id) return;
    ev.preventDefault();
    const nota = form.querySelector('input')!.value.trim();
    const marcado = main.querySelector<HTMLInputElement>(`input[data-acao="${CSS.escape(id)}"]`)?.checked ?? false;
    void (async () => {
      try {
        await (await api()).marcarAcao(protocolo, id, marcado, nota);
        if (ativo) await carregar(`acao-${id}`);
      } catch (e) {
        mostrarErro(e instanceof Error ? e.message : 'Não foi possível salvar a anotação.');
      }
    })();
  });

  main.addEventListener('change', (ev) => {
    const caixa = ev.target as HTMLInputElement;
    const id = caixa.dataset.acao;
    if (!id) return;
    caixa.disabled = true;
    void (async () => {
      try {
        await (await api()).marcarAcao(protocolo, id, caixa.checked);
        if (ativo) await carregar(caixa.id);
      } catch (e) {
        caixa.checked = !caixa.checked;
        caixa.disabled = false;
        mostrarErro(e instanceof Error ? e.message : 'Não foi possível salvar a marcação.');
      }
    })();
  });

  void carregar();

  return () => {
    ativo = false;
    clearTimeout(timer);
  };
};
