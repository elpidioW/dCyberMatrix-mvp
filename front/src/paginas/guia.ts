// Guide · Plano de ação, como a tela "plano" do protótipo: ações de prevenção priorizadas a partir
// das lacunas do Assess. GET /assess/{codigo} (campo `guide`).
import type { ResultadoAssess } from '../api/tipos';
import type { Pagina } from '../rotas';
import { cabecalho } from '../ui';
import { esc } from '../util';
import { NOMES_FUNCAO } from './assess';
import { paginaDeResultado, semDiagnostico } from './maturidade';

function plano(r: ResultadoAssess): string {
  const cod = encodeURIComponent(r.codigo);
  const criticas = r.guide.filter((g) => g.prioridade === 'critica').length;
  const ate30 = r.guide.filter((g) => g.prazo_dias <= 30).length;
  const funcoesDe = (ids: string[]) =>
    [...new Set(r.lacunas.filter((l) => ids.includes(l.lacuna_id)).map((l) => NOMES_FUNCAO[l.funcao] ?? l.funcao))].join(', ');
  const linhas = r.guide
    .map(
      (g) => `<tr data-prioridade="${g.prioridade}">
  <td class="dc-n" data-rotulo="#" style="color: var(--cor-texto-2)">${g.ordem}</td>
  <th scope="row"><span>${esc(g.texto)}${g.porque ? `<span class="dc-legenda dc-pequeno" style="display: block; font-weight: 400">${esc(g.porque)}</span>` : ''}</span></th>
  <td data-rotulo="Referência"><span class="dc-mono">${esc(g.catalogo_id)}</span></td>
  <td data-rotulo="Área">${esc(funcoesDe(g.lacunas) || '—')}</td>
  <td data-rotulo="Esforço">${esc(g.esforco)}</td>
  <td data-rotulo="Prazo" class="dc-num" style="white-space: nowrap">${g.prazo_dias} dias</td>
  <td data-rotulo="Prioridade"><span class="pill${g.prioridade === 'critica' ? ' pill--critico' : ''}">${g.prioridade === 'critica' ? 'Crítica' : 'Normal'}</span></td>
</tr>`,
    )
    .join('');
  return `${cabecalho(
    'Guide',
    'Plano de ação priorizado',
    'Ordenado pelo ganho de segurança em relação ao esforço, a partir das lacunas do diagnóstico. O prazo é uma sugestão de quando concluir.',
    `<a class="dc-botao dc-botao--secundario" href="/assess/maturidade/${cod}">Ver maturidade</a>`,
  )}
<div class="grid g3">
  <div class="card tile"><span>Ações no plano</span><b>${r.guide.length}</b><p>Saídas de ${r.lacunas.length} ${r.lacunas.length === 1 ? 'lacuna' : 'lacunas'} do diagnóstico</p></div>
  <div class="card tile"><span>De prioridade crítica</span><b>${criticas}</b><p>${criticas ? 'Comece por estas' : 'Nenhuma lacuna crítica'}</p></div>
  <div class="card tile"><span>Para os próximos 30 dias</span><b>${ate30}</b><p>Maturidade de hoje: ${r.maturidade_percentual}% (${esc(r.maturidade_nivel)})</p></div>
</div>
<section class="card" aria-labelledby="acoes-titulo">
  <div class="titulo-linha"><h2 id="acoes-titulo">Ações</h2><div class="dc-linha" style="gap: var(--e-2)">
    <button class="dc-botao dc-botao--secundario btn-sm" type="button" aria-pressed="true" data-filtro="todas">Todas</button>
    <button class="dc-botao dc-botao--secundario btn-sm" type="button" aria-pressed="false" data-filtro="critica">Prioridade crítica</button>
  </div></div>
  ${
    r.guide.length
      ? `<div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Ações do plano"><table class="dc-tabela dc-tabela--empilha">
    <thead><tr><th scope="col" class="dc-n">#</th><th scope="col">Ação</th><th scope="col">Referência</th><th scope="col">Área</th><th scope="col">Esforço</th><th scope="col">Prazo</th><th scope="col">Prioridade</th></tr></thead>
    <tbody>${linhas}</tbody></table></div>`
      : '<p class="dc-legenda">Nenhuma ação necessária: o diagnóstico não encontrou lacunas.</p>'
  }
  <p class="dc-legenda dc-pequeno">Referência: id da ação no catálogo do dCyberMatrix (conteudo/playbooks), ligado ao NIST CSF 2.0 e aos CIS Controls v8.1.</p>
</section>
<div class="dc-linha nao-imprimir">
  <a class="dc-botao dc-botao--secundario" href="/assess?novo=1">Refazer o diagnóstico</a>
  <button class="dc-botao dc-botao--discreto" type="button" data-imprimir>Imprimir ou salvar em PDF</button>
</div>`;
}

export const paginaGuia: Pagina = (main, params) => {
  document.title = 'Plano de ação · Guide · dCyberMatrix';
  main.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest<HTMLElement>('[data-filtro]');
    if (!b) return;
    main.querySelectorAll('[data-filtro]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const so = b.dataset.filtro === 'critica';
    main.querySelectorAll<HTMLElement>('tr[data-prioridade]').forEach((tr) => {
      tr.hidden = so && tr.dataset.prioridade !== 'critica';
    });
  });
  return paginaDeResultado({
    titulo: 'Guide',
    base: '/guide',
    vazio: () => semDiagnostico('Guide', 'Plano de ação priorizado'),
    desenhar: plano,
  })(main, params);
};
