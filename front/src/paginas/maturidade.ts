// Assess · Maturidade, como a tela "maturidade" do protótipo: resultado do diagnóstico por função do
// NIST CSF 2.0, principais lacunas e efeito no score. GET /assess/{codigo}.
import { api, ErroDaApi } from '../api/cliente';
import type { ResultadoAssess } from '../api/tipos';
import type { Pagina } from '../rotas';
import { barra, cabecalho, tipoMaturidade } from '../ui';
import { avaliacaoLembrada, data, decimal, esc, lembrarAvaliacao } from '../util';
import { NOMES_FUNCAO, TIER1, TIER2 } from './assess';
import { barrasFuncao } from './painel';

/**
 * Abre a avaliação do endereço ou, sem código, a última deste aparelho (e põe o código no endereço,
 * para poder compartilhar). Sem nenhuma, mostra `vazio`.
 */
export function paginaDeResultado(opcoes: {
  titulo: string;
  base: string;
  vazio: () => string;
  desenhar: (r: ResultadoAssess) => string;
}): Pagina {
  return (main, params) => {
    let ativo = true;
    const codigo = params.codigo || avaliacaoLembrada() || '';
    if (!codigo) {
      main.innerHTML = opcoes.vazio();
      return;
    }
    if (!params.codigo) history.replaceState(null, '', `${opcoes.base}/${encodeURIComponent(codigo)}`);
    main.addEventListener('click', (ev) => {
      if ((ev.target as Element).closest('[data-imprimir]')) window.print();
    });
    main.innerHTML = '<p class="carregando" role="status">Carregando o resultado…</p>';
    void (async () => {
      try {
        const r = await (await api()).assess(codigo);
        if (!ativo) return;
        lembrarAvaliacao(r.codigo);
        document.title = `${opcoes.titulo} · ${r.maturidade_percentual}% · dCyberMatrix`;
        main.innerHTML = opcoes.desenhar(r);
      } catch (e) {
        if (!ativo) return;
        const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
        main.innerHTML = `${cabecalho(opcoes.titulo, naoAchou ? 'Avaliação não encontrada' : 'Não foi possível abrir o resultado', naoAchou ? 'Confira o código: ele tem o formato AVA-2026-XXXX-XXXX. Se ainda não respondeu, faça o diagnóstico.' : esc(e instanceof Error ? e.message : ''))}<div class="dc-linha"><a class="dc-botao" href="/assess?novo=1">Fazer o diagnóstico</a></div>`;
      }
    })();
    return () => {
      ativo = false;
    };
  };
}

export function semDiagnostico(sobretitulo: string, titulo: string): string {
  return `${cabecalho(sobretitulo, titulo, 'Aparece depois do diagnóstico do Assess: são algumas perguntas sobre o que a empresa faz hoje.')}
<div class="card estreito"><p>Responda o diagnóstico para receber a maturidade de segurança por área, as lacunas que mais pesam e um plano de prevenção priorizado.</p><a class="dc-botao" style="align-self: flex-start" href="/assess?novo=1">Fazer o diagnóstico</a></div>`;
}

function efeitoM(r: ResultadoAssess): string {
  if (r.M_base === '1.00') return 'o score de um incidente não muda.';
  const n = Number(r.M_base);
  return n > 1 ? `o mesmo incidente tende a ter score ${Math.round((n - 1) * 100)}% maior.` : `o mesmo incidente tende a ter score ${Math.round((1 - n) * 100)}% menor.`;
}

function resultado(r: ResultadoAssess): string {
  const cod = encodeURIComponent(r.codigo);
  const camada2 = r.camadas.apresentadas.includes(2);
  const familiasPiso = Object.entries(r.M_por_familia)
    .filter(([, m]) => m !== r.M_base)
    .map(([f]) => f);
  const lacunas = r.lacunas
    .slice(0, 5)
    .map(
      (l) =>
        `<div class="item"><div><b>${esc(l.descricao)}</b><div class="dc-legenda dc-pequeno">${esc(NOMES_FUNCAO[l.funcao] ?? l.funcao)} · resposta: ${esc(
          typeof l.resposta === 'number' ? `${l.resposta} · ${l.resposta_rotulo.split(':')[0]}` : l.resposta_rotulo,
        )}</div></div><span class="pill ${l.critica ? 'pill--critico' : 'pill--moderado'}">${l.critica ? 'Crítica' : 'Prioridade média'}</span></div>`,
    )
    .join('');
  const outras =
    r.lacunas.length > 5
      ? `<details><summary class="dc-legenda dc-pequeno">Ver as outras ${r.lacunas.length - 5} lacunas</summary><div class="lista" style="margin-top: var(--e-3)">${r.lacunas
          .slice(5)
          .map((l) => `<div class="item"><div><b>${esc(l.descricao)}</b><div class="dc-legenda dc-pequeno">${esc(NOMES_FUNCAO[l.funcao] ?? l.funcao)}</div></div>${l.critica ? '<span class="pill pill--critico">Crítica</span>' : ''}</div>`)
          .join('')}</div></details>`
      : '';
  const tipo = tipoMaturidade(r.maturidade_percentual);
  return `${cabecalho(
    'Assess',
    'Resultado do diagnóstico',
    `Maturidade por função do NIST CSF 2.0. ${r.respondidas} de ${r.aplicaveis} respondidas, válido até ${esc(data(r.valido_ate))}. Código <span class="dc-mono">${esc(r.codigo)}</span>.`,
    `<a class="dc-botao dc-botao--secundario" href="/assess?novo=1">Refazer</a><a class="dc-botao" href="/guide/${cod}">Ver plano de ação</a>`,
  )}
${
  r.motivo === 'cobertura_insuficiente'
    ? '<div class="dc-aviso dc-aviso--neutro"><p>Menos de 80% das perguntas foram respondidas: o resultado serve de orientação, mas não muda o score dos incidentes (M = 1,00).</p></div>'
    : ''
}
<div class="grid g2">
  <section class="card" aria-labelledby="geral-titulo">
    <div class="titulo-linha"><h2 id="geral-titulo">Maturidade geral</h2><span class="pill pill--${tipo === 'baixo' ? 'acento' : tipo}">${esc(r.maturidade_nivel)}</span></div>
    <div class="tile"><b>${r.maturidade_percentual}<small> /100</small></b><span>Média ponderada das seis áreas. Abaixo de 40: Inicial; de 40 a 69: Básico; 70 ou mais: Gerenciado.</span></div>
    ${barrasFuncao(r)}
  </section>
  <section class="card" aria-labelledby="lacunas-titulo">
    <h2 id="lacunas-titulo">Principais lacunas</h2>
    ${lacunas ? `<div class="lista">${lacunas}</div>${outras}` : '<p class="dc-legenda">Nenhuma resposta indica lacuna.</p>'}
  </section>
</div>
<div class="grid g3">
  <div class="card"><span class="dc-sobretitulo">Efeito no score de incidentes</span><h3>Ajuste M = ${esc(decimal(r.M_base))}</h3><p class="dc-legenda dc-pequeno">Com a maturidade de hoje, ${efeitoM(r)} M = 1,15 − 0,25 × ${esc(decimal(r.m))}, entre 0,90 e 1,15.${
    familiasPiso.length ? ` Nos incidentes das famílias ${esc(familiasPiso.join(', '))}, uma lacuna crítica garante no mínimo 1,05.` : ''
  }</p></div>
  <div class="card"><span class="dc-sobretitulo">Respostas</span><h3>${camada2 ? `${TIER1} e ${TIER2}` : TIER1}</h3><p class="dc-legenda dc-pequeno">${
    camada2 ? 'As duas etapas foram respondidas.' : r.camadas.camada_2_liberada ? `O ${TIER2} deixa o resultado mais preciso.` : `${TIER1} abaixo de 40%: comece pelas orientações básicas do plano.`
  }</p>${!camada2 && r.camadas.camada_2_liberada ? `<a class="dc-botao dc-botao--secundario btn-sm" style="align-self: flex-start" href="/assess?continuar=${cod}">Responder o ${TIER2}</a>` : ''}</div>
  <div class="card"><span class="dc-sobretitulo">Uso nos incidentes</span><h3>Vale por 180 dias</h3><p class="dc-legenda dc-pequeno">Os próximos relatos da empresa feitos neste aparelho levam este código. Anote-o para abrir o resultado em outro aparelho.</p></div>
</div>
<div class="card">
  <h2>Por área</h2>
  <div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Maturidade por função">
    <table class="dc-tabela">
      <thead><tr><th scope="col">Função (NIST CSF 2.0)</th><th scope="col" style="width: 40%">Nível</th><th scope="col" class="dc-n">%</th><th scope="col">Estágio</th></tr></thead>
      <tbody>${r.niveis_funcao.map((f) => `<tr><th scope="row">${esc(f.nome)}</th><td>${barra(f.percentual, tipoMaturidade(f.percentual))}</td><td class="dc-n">${f.percentual}%</td><td>${esc(f.nivel)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row" colspan="2">Geral</th><td class="dc-n">${r.maturidade_percentual}%</td><td>${esc(r.maturidade_nivel)}</td></tr></tfoot>
    </table>
  </div>
</div>
<div class="dc-linha nao-imprimir"><button class="dc-botao dc-botao--discreto" type="button" data-imprimir>Imprimir ou salvar em PDF</button></div>`;
}

export const paginaMaturidade: Pagina = (main, params) => {
  document.title = 'Maturidade · Assess · dCyberMatrix';
  return paginaDeResultado({
    titulo: 'Assess',
    base: '/assess/maturidade',
    vazio: () => semDiagnostico('Assess', 'Resultado do diagnóstico'),
    desenhar: resultado,
  })(main, params);
};
