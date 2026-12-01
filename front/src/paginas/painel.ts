// Painel (visão geral), como a tela "painel" do protótipo: incidente em andamento, números do
// Assess, do Guide e do Chat, próximas ações e maturidade por área. Só junta dados que o back já
// devolve: andamento dos protocolos deste aparelho e o resultado do último Assess.
import { api, modoDemonstracao, PROTOCOLO_EXEMPLO } from '../api/cliente';
import type { Andamento, ResultadoAssess } from '../api/tipos';
import { carregarCasos, emAndamento, type CasoLocal } from '../casos';
import type { Pagina } from '../rotas';
import { barra, cabecalho, nomeFaixa, tipoMaturidade } from '../ui';
import { avaliacaoLembrada, diaHora, esc, FAIXAS, HORIZONTES } from '../util';

function saudacao(): string {
  const h = Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(new Date()));
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

function alertaAtivo(a: Andamento): string {
  const r = a.resumo;
  const p = encodeURIComponent(a.protocolo);
  if (!r) {
    return `<div class="dc-aviso dc-aviso--info alerta"><p class="dc-aviso__titulo">Relato em análise</p><p>Protocolo <span class="dc-mono">${esc(a.protocolo)}</span>. O cartão fica pronto em até 2 minutos.</p><div class="dc-linha"><a class="dc-botao dc-botao--secundario btn-sm" href="/caso/${p}">Ver Cartão do Incidente</a></div></div>`;
  }
  const aviso = r.faixa ? FAIXAS[r.faixa].aviso : 'neutro';
  const pend = a.plano.flatMap((h) => h.acoes.filter((x) => !x.feita).map((x) => ({ ...x, prazo: h.prazo_ate })));
  const prox = pend[0];
  const titulo = r.faixa && r.score !== null ? `Incidente em andamento · score ${r.score}, ${nomeFaixa(r.faixa)}` : 'Incidente em andamento';
  return `<div class="dc-aviso dc-aviso--${aviso} alerta">
  <p class="dc-aviso__titulo">${esc(titulo)}</p>
  <p>${esc(r.titulo)}.${prox ? ` Próxima ação${prox.prazo ? `, até ${esc(diaHora(prox.prazo))}` : ''}: ${esc(prox.texto)}` : ''}</p>
  <div class="dc-linha"><a class="dc-botao dc-botao--secundario btn-sm" href="/acompanhar/${p}">Abrir acompanhamento</a><a class="dc-botao dc-botao--secundario btn-sm" href="/caso/${p}">Ver Cartão do Incidente</a></div>
</div>`;
}

function proximasAcoes(a: Andamento | null): string {
  const lista = a
    ? a.plano.flatMap((h) =>
        h.acoes
          .filter((x) => !x.feita)
          .map((x) => {
            const def = HORIZONTES[h.horizonte];
            const prazo = h.prazo_ate ? `Até ${diaHora(h.prazo_ate)}` : `${def.valor} ${def.unidade}`;
            return `<div class="item"><div><b>${esc(x.texto)}</b><div class="dc-legenda dc-pequeno dc-mono">${esc(x.catalogo_id)}</div></div><span class="pill${h.horizonte === 'prevencao' ? '' : ' pill--alto'}">${esc(prazo)}</span></div>`;
          }),
      )
    : [];
  const todas = a ? `<a class="dc-pequeno" href="/acompanhar/${encodeURIComponent(a.protocolo)}">Todas</a>` : '';
  return `<div class="card"><div class="titulo-linha"><h2>Próximas ações</h2>${todas}</div>${
    lista.length ? `<div class="lista">${lista.slice(0, 4).join('')}</div>` : '<p class="dc-legenda">Nenhuma ação pendente. Quando houver um incidente em andamento, as próximas ações aparecem aqui.</p>'
  }</div>`;
}

function maturidadePorArea(r: ResultadoAssess | null): string {
  if (!r) {
    return `<div class="card"><h2>Maturidade por área</h2><p class="dc-legenda">Responda o diagnóstico do Assess para ver a maturidade de segurança nas seis áreas do NIST CSF 2.0.</p><a class="dc-botao btn-sm" style="align-self: flex-start" href="/assess">Fazer o diagnóstico</a></div>`;
  }
  return `<div class="card"><h2>Maturidade por área</h2>${barrasFuncao(r)}<a class="dc-botao dc-botao--secundario btn-sm" style="align-self: flex-start" href="/assess/maturidade/${encodeURIComponent(r.codigo)}">Ver resultado</a></div>`;
}

export function barrasFuncao(r: ResultadoAssess): string {
  return `<div class="pilha" style="gap: var(--e-3)">${r.niveis_funcao
    .map(
      (f) =>
        `<div><div class="dc-linha dc-linha--entre dc-pequeno"><span>${esc(f.nome)}</span><span class="dc-num" style="color: var(--cor-texto-2)">${f.percentual}%</span></div>${barra(f.percentual, tipoMaturidade(f.percentual))}</div>`,
    )
    .join('')}</div>`;
}

function blocos(casos: CasoLocal[], r: ResultadoAssess | null): string {
  const ativos = casos.filter((c) => emAndamento(c.andamento));
  const atual = ativos[0]?.andamento ?? null;
  const ano = new Date().getFullYear();
  const doAno = casos.filter((c) => c.andamento && c.andamento.criado_em.startsWith(String(ano)));
  const faixas = doAno.map((c) => c.andamento?.resumo?.faixa).filter(Boolean);
  const criticos = faixas.filter((f) => f === 'critico').length;
  const altos = faixas.filter((f) => f === 'alto').length;
  const resumoFaixas = doAno.length ? [criticos ? `${criticos} ${criticos === 1 ? 'crítico' : 'críticos'}` : '', altos ? `${altos} ${altos === 1 ? 'alto' : 'altos'}` : ''].filter(Boolean).join(' e ') : '';

  const tMaturidade = r
    ? `<div class="card tile"><span>Maturidade de segurança</span><b>${r.maturidade_percentual}<small> /100</small></b>${barra(r.maturidade_percentual, tipoMaturidade(r.maturidade_percentual))}<a class="dc-pequeno" href="/assess/maturidade/${encodeURIComponent(r.codigo)}">Ver por área</a></div>`
    : `<div class="card tile"><span>Maturidade de segurança</span><b>—</b><p>Ainda sem diagnóstico.</p><a class="dc-pequeno" href="/assess">Fazer o diagnóstico</a></div>`;
  const tAcoes = atual
    ? `<div class="card tile"><span>Ações do incidente concluídas</span><b>${atual.progresso.feitas} de ${atual.progresso.total}</b>${barra(atual.progresso.total ? (atual.progresso.feitas / atual.progresso.total) * 100 : 0)}<a class="dc-pequeno" href="/acompanhar/${encodeURIComponent(atual.protocolo)}">Ver checklist</a></div>`
    : `<div class="card tile"><span>Ações do incidente concluídas</span><b>—</b><p>Nenhum incidente em andamento.</p><a class="dc-pequeno" href="/relatar">Relatar incidente</a></div>`;
  const criticas = r ? r.guide.filter((g) => g.prioridade === 'critica').length : 0;
  const tPlano = r
    ? `<div class="card tile"><span>Plano de prevenção</span><b>${r.guide.length} ${r.guide.length === 1 ? 'ação' : 'ações'}</b><p>${criticas ? `${criticas} de prioridade crítica` : 'Nenhuma de prioridade crítica'}</p><a class="dc-pequeno" href="/guide/${encodeURIComponent(r.codigo)}">Ver plano</a></div>`
    : `<div class="card tile"><span>Plano de prevenção</span><b>—</b><p>Sai do diagnóstico do Assess.</p><a class="dc-pequeno" href="/guide">Ver plano</a></div>`;
  const tIncidentes = `<div class="card tile"><span>Incidentes em ${ano}</span><b>${doAno.length}</b><p>${resumoFaixas ? `${esc(resumoFaixas)}, todos com plano` : 'Relatados neste aparelho'}</p><a class="dc-pequeno" href="/incidentes">Ver histórico</a></div>`;

  return `
${atual ? alertaAtivo(atual) : ''}
<div class="grid g4">${tMaturidade}${tAcoes}${tPlano}${tIncidentes}</div>
<div class="grid split">${proximasAcoes(atual)}${maturidadePorArea(r)}</div>
${
  !casos.length && modoDemonstracao
    ? `<div class="nota">Modo demonstração: abra o <a href="/caso/${PROTOCOLO_EXEMPLO}">caso de exemplo</a> (falso fornecedor com pagamento) ou relate um incidente para ver o fluxo completo.</div>`
    : ''
}`;
}

export const paginaPainel: Pagina = (main) => {
  document.title = 'Painel · dCyberMatrix';
  let ativo = true;
  main.innerHTML = `${cabecalho('Visão geral', saudacao(), 'Assess, Guide e Chat na mesma ferramenta: maturidade, plano de prevenção e incidentes, com a próxima ação.', '<a class="dc-botao" href="/relatar">Relatar incidente</a>')}<div class="pilha" data-blocos><p class="carregando" role="status">Carregando…</p></div>`;
  const area = main.querySelector<HTMLElement>('[data-blocos]')!;

  void (async () => {
    const codigo = avaliacaoLembrada();
    const [casos, resultado] = await Promise.all([
      carregarCasos().catch(() => [] as CasoLocal[]),
      codigo ? (await api()).assess(codigo).catch(() => null) : Promise.resolve(null),
    ]);
    if (!ativo) return;
    area.innerHTML = blocos(casos, resultado);
  })();

  return () => {
    ativo = false;
  };
};
