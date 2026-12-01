// Chat · Histórico de incidentes, como a tela "incidentes" do protótipo. Lista os protocolos abertos
// neste aparelho (o back não lista casos) e abre qualquer outro pelo número.
import { modoDemonstracao, PROTOCOLO_EXEMPLO } from '../api/cliente';
import { carregarCasos, emAndamento, type CasoLocal } from '../casos';
import { navegar, type Pagina } from '../rotas';
import { cabecalho, seloDoCaso } from '../ui';
import { dataHora, esc } from '../util';

type Filtro = 'Todos' | 'Em andamento' | 'Ações concluídas';
const FILTROS: Filtro[] = ['Todos', 'Em andamento', 'Ações concluídas'];

function situacao(c: CasoLocal): Filtro | 'Indisponível' {
  if (!c.andamento) return 'Indisponível';
  return emAndamento(c.andamento) ? 'Em andamento' : 'Ações concluídas';
}

function tabela(casos: CasoLocal[], filtro: Filtro): string {
  const linhas = casos
    .filter((c) => filtro === 'Todos' || situacao(c) === filtro)
    .map((c) => {
      const a = c.andamento;
      const p = encodeURIComponent(c.protocolo);
      const st = situacao(c);
      return `<tr>
  <th scope="row"><a class="dc-mono" href="/caso/${p}">${esc(c.protocolo)}</a></th>
  <td data-rotulo="Aberto em" class="dc-num">${a ? esc(dataHora(a.criado_em)) : '—'}</td>
  <td data-rotulo="O que aconteceu"><b>${a?.resumo ? esc(a.resumo.titulo) : a ? 'Em análise' : 'Não foi possível consultar agora'}</b></td>
  <td data-rotulo="Score"><span>${a ? seloDoCaso(a) : '—'}</span></td>
  <td data-rotulo="Ações" class="dc-num">${a && a.progresso.total ? `${a.progresso.feitas} de ${a.progresso.total}` : '—'}</td>
  <td data-rotulo="Situação"><span><span class="pill${st === 'Em andamento' ? ' pill--acento' : ''}">${st}</span> <a class="dc-pequeno" href="/acompanhar/${p}">Acompanhar</a></span></td>
</tr>`;
    })
    .join('');
  return `<div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Incidentes"><table class="dc-tabela dc-tabela--empilha">
  <thead><tr><th scope="col">Protocolo</th><th scope="col">Aberto em</th><th scope="col">O que aconteceu</th><th scope="col">Score</th><th scope="col">Ações</th><th scope="col">Situação</th></tr></thead>
  <tbody>${linhas || '<tr><td colspan="6" class="dc-legenda">Nenhum incidente nesta situação.</td></tr>'}</tbody>
</table></div>`;
}

export const paginaIncidentes: Pagina = (main) => {
  document.title = 'Incidentes · dCyberMatrix';
  let ativo = true;
  let casos: CasoLocal[] = [];
  let filtro: Filtro = 'Todos';

  main.innerHTML = `${cabecalho('Chat', 'Histórico de incidentes', 'Os relatos abertos neste aparelho, com classificação, score e situação. Para abrir um caso de outro aparelho, use o protocolo.', '<a class="dc-botao" href="/relatar">Relatar incidente</a>')}
<div class="card">
  <div class="dc-linha" data-filtros>${FILTROS.map((f) => `<button class="dc-botao dc-botao--secundario btn-sm" type="button" aria-pressed="${f === filtro}" data-filtro="${f}">${f}</button>`).join('')}</div>
  <div data-tabela><p class="carregando" role="status">Carregando…</p></div>
</div>
<form class="card estreito" role="search" aria-label="Abrir um caso pelo protocolo" data-busca>
  <h2>Abrir pelo protocolo</h2>
  <div class="dc-campo">
    <label class="dc-campo__rotulo" for="protocolo">Número do protocolo</label>
    <div class="dc-linha" style="flex-wrap: nowrap; align-items: stretch">
      <input class="dc-entrada dc-entrada--protocolo" id="protocolo" name="protocolo" placeholder="DCM-2026-XXXX-XXXX" autocomplete="off" spellcheck="false" style="flex: 1; min-width: 0" aria-describedby="protocolo-ajuda">
      <button class="dc-botao" type="submit">Abrir</button>
    </div>
    <p class="dc-campo__ajuda" id="protocolo-ajuda">Está no fim do relato e no Cartão do Incidente.${
      modoDemonstracao ? ` No modo demonstração, experimente o caso de exemplo <a class="dc-mono" href="/caso/${PROTOCOLO_EXEMPLO}">${PROTOCOLO_EXEMPLO}</a>.` : ''
    }</p>
  </div>
</form>`;
  const area = main.querySelector<HTMLElement>('[data-tabela]')!;

  const desenharTabela = () => {
    area.innerHTML = casos.length
      ? tabela(casos, filtro)
      : '<p class="dc-legenda">Nenhum incidente relatado neste aparelho ainda. Quando você relatar um, o protocolo fica guardado aqui.</p>';
  };

  main.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-filtro]');
    if (!b) return;
    filtro = b.dataset.filtro as Filtro;
    main.querySelectorAll('[data-filtro]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    desenharTabela();
  });

  main.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const valor = main.querySelector<HTMLInputElement>('#protocolo')!.value.trim().toUpperCase();
    if (valor) navegar(`/acompanhar/${encodeURIComponent(valor)}`);
  });

  void carregarCasos()
    .catch(() => [] as CasoLocal[])
    .then((lista) => {
      if (!ativo) return;
      casos = lista;
      desenharTabela();
    });

  return () => {
    ativo = false;
  };
};
