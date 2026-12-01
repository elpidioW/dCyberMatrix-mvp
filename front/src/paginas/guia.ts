// Guide: resultado do Assess com lacunas e plano de prevenção (design/telas/assess.html, parte de resultado).
// GET /assess/{codigo}. Sem código na URL, abre a última avaliação deste aparelho; sem nenhuma, pede o Assess.
import { api, ErroDaApi } from '../api/cliente';
import type { ResultadoAssess } from '../api/tipos';
import type { Pagina } from '../rotas';
import { avaliacaoLembrada, data, decimal, esc, lembrarAvaliacao } from '../util';
import { NOMES_FUNCAO, TIER1, TIER2 } from './assess';

// ---------- radial NIST CSF ----------

function radial(r: ResultadoAssess): string {
  const cx = 160;
  const cy = 160;
  const raio = 110;
  const n = r.niveis_funcao.length;
  const ponto = (i: number, frac: number) => {
    const ang = (2 * Math.PI * i) / n;
    return [cx + raio * frac * Math.sin(ang), cy - raio * frac * Math.cos(ang)] as const;
  };
  const poligono = (frac: number) => r.niveis_funcao.map((_, i) => ponto(i, frac).map((v) => v.toFixed(1)).join(',')).join(' ');
  const pontos = r.niveis_funcao.map((f, i) => ponto(i, f.percentual / 100));
  const rotulos = r.niveis_funcao
    .map((f, i) => {
      const [x, y] = ponto(i, 1);
      const ancora = Math.abs(x - cx) < 1 ? 'middle' : x > cx ? 'start' : 'end';
      const dx = ancora === 'start' ? 11 : ancora === 'end' ? -11 : 0;
      const dy = Math.abs(x - cx) < 1 ? (y < cy ? -28 : 22) : y < cy ? -13 : 7;
      return `<text x="${(x + dx).toFixed(0)}" y="${(y + dy).toFixed(0)}" text-anchor="${ancora}">${esc(f.nome)}</text><text class="valor" x="${(x + dx).toFixed(0)}" y="${(y + dy + 18).toFixed(0)}" text-anchor="${ancora}">${f.percentual}%</text>`;
    })
    .join('');
  const desc = r.niveis_funcao.map((f) => `${f.nome} ${f.percentual}%`).join(', ');
  return `
<svg class="radial" viewBox="-75 0 470 324" role="img" aria-labelledby="radial-titulo radial-desc">
  <title id="radial-titulo">Maturidade por função do NIST CSF 2.0</title>
  <desc id="radial-desc">${esc(desc)}. Os valores estão também na tabela ao lado.</desc>
  <polygon class="anel" points="${poligono(1)}"/>
  <polygon class="anel anel--limite" points="${poligono(0.7)}"/>
  <polygon class="anel anel--limite" points="${poligono(0.4)}"/>
  <g class="eixo">${r.niveis_funcao.map((_, i) => `<line x1="${cx}" y1="${cy}" x2="${ponto(i, 1)[0].toFixed(1)}" y2="${ponto(i, 1)[1].toFixed(1)}"/>`).join('')}</g>
  <text class="marca-anel" x="164" y="${(cy - raio * 0.4 + 10).toFixed(0)}">40</text>
  <text class="marca-anel" x="164" y="${(cy - raio * 0.7 + 10).toFixed(0)}">70</text>
  <polygon class="area" points="${pontos.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}"/>
  <g>${pontos
    .map(
      ([x, y], i) =>
        `<circle class="ponto" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/><circle class="alvo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"><title>${esc(r.niveis_funcao[i].nome)}: ${r.niveis_funcao[i].percentual}% (${esc(r.niveis_funcao[i].nivel)})</title></circle>`,
    )
    .join('')}</g>
  ${rotulos}
</svg>`;
}

// ---------- resultado ----------

function resultado(r: ResultadoAssess): string {
  const criticas = r.lacunas.filter((l) => l.critica);
  const camada2 = r.camadas.apresentadas.includes(2);
  const familiasPiso = Object.entries(r.M_por_familia)
    .filter(([, m]) => m !== r.M_base)
    .map(([f]) => f);
  const lead =
    r.motivo === 'cobertura_insuficiente'
      ? 'Menos de 80% das perguntas foram respondidas: o resultado serve de orientação, mas não muda o score dos incidentes (M = 1,00).'
      : `${criticas.length ? `${criticas.length === 1 ? 'Uma lacuna é crítica' : `${criticas.length} lacunas são críticas`}. ` : 'Nenhuma lacuna crítica. '}${r.lacunas.length} ${r.lacunas.length === 1 ? 'resposta indica' : 'respostas indicam'} algo a melhorar.`;
  const linhasLacuna = (lista: ResultadoAssess['lacunas']) =>
    lista
      .map((l) => {
        const g = r.guide.find((x) => x.catalogo_id === l.acoes[0]);
        return `<tr><th scope="row">${l.critica ? '<span class="dc-etiqueta etiqueta-critica">Crítica</span> ' : ''}${esc(l.descricao)}</th><td data-rotulo="Função">${esc(NOMES_FUNCAO[l.funcao] ?? l.funcao)}</td><td data-rotulo="Resposta">${esc(
          typeof l.resposta === 'number' ? `${l.resposta} · ${l.resposta_rotulo.split(':')[0]}` : l.resposta_rotulo,
        )}</td><td data-rotulo="O que fazer"><span>${g ? `${esc(g.texto)} ` : ''}<span class="dc-mono dc-pequeno">${esc(l.acoes.join(', '))}</span></span></td></tr>`;
      })
      .join('');
  const tabelaLacunas = (lista: ResultadoAssess['lacunas'], rotulo: string) =>
    `<div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="${esc(rotulo)}"><table class="dc-tabela dc-tabela--empilha"><thead><tr><th scope="col">Lacuna</th><th scope="col">Função</th><th scope="col">Resposta</th><th scope="col">O que fazer</th></tr></thead><tbody>${linhasLacuna(lista)}</tbody></table></div>`;

  return `
<section class="dc-pilha dc-pilha--larga topo" aria-labelledby="resultado-titulo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">Resultado · ${r.respondidas} de ${r.aplicaveis} respondidas · válido até ${esc(data(r.valido_ate))}</p>
    <h1 class="dc-titulo-pagina" id="resultado-titulo" tabindex="-1">Maturidade de segurança: ${r.maturidade_percentual}%</h1>
    <p class="dc-lead">${esc(lead)}</p>
    <dl class="dc-dados"><dt>Código da avaliação</dt><dd class="dc-mono">${esc(r.codigo)}</dd></dl>
    <p class="dc-legenda dc-leitura">Os próximos relatos feitos neste aparelho levam este código, e o score usa o ajuste de maturidade abaixo. Anote o código para abrir o resultado em outro aparelho.</p>
  </div>

  <div class="dc-grade dc-grade--metade">
    <figure class="dc-pilha" style="align-items: flex-start">
      ${radial(r)}
      <figcaption class="dc-legenda">Anéis tracejados: 40% (de Inicial para Básico) e 70% (de Básico para Gerenciado).</figcaption>
    </figure>
    <div class="dc-pilha">
      <div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Maturidade por função">
        <table class="dc-tabela">
          <thead><tr><th scope="col">Função (NIST CSF 2.0)</th><th scope="col" class="dc-n">Nível</th><th scope="col">Estágio</th></tr></thead>
          <tbody>${r.niveis_funcao.map((f) => `<tr><th scope="row">${esc(f.nome)}</th><td class="dc-n">${f.percentual}%</td><td>${esc(f.nivel)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th scope="row">Geral</th><td class="dc-n">${r.maturidade_percentual}%</td><td>${esc(r.maturidade_nivel)}</td></tr></tfoot>
        </table>
      </div>
      <div class="dc-aviso dc-aviso--neutro">
        <p class="dc-aviso__titulo">Efeito no score de incidentes</p>
        <p>Ajuste de maturidade <b class="dc-num">M = ${esc(decimal(r.M_base))}</b>: ${
          r.M_base === '1.00'
            ? 'o score de um incidente não muda.'
            : Number(r.M_base) > 1
              ? `com a maturidade de hoje, o score de um incidente fica ${Math.round((Number(r.M_base) - 1) * 100)}% maior.`
              : `com a maturidade de hoje, o score de um incidente fica ${Math.round((1 - Number(r.M_base)) * 100)}% menor.`
        } Com tudo implementado e verificado, ele cairia até 0,90.</p>
        <p class="dc-legenda" style="color: var(--cor-texto)">M = 1,15 − 0,25 × ${esc(decimal(r.m))}, entre 0,90 e 1,15.${
          familiasPiso.length ? ` Nos incidentes das famílias ${esc(familiasPiso.join(', '))}, uma lacuna crítica garante no mínimo 1,05.` : ''
        }</p>
      </div>
      <p class="dc-legenda">${
        camada2 ? `${TIER1} e ${TIER2} respondidos.` : r.camadas.camada_2_liberada ? `Só o ${TIER1} foi respondido. O ${TIER2} deixa o resultado mais preciso.` : `${TIER1} abaixo de 40%: comece pelas orientações básicas abaixo.`
      }</p>
      ${!camada2 && r.camadas.camada_2_liberada ? `<a class="dc-botao dc-botao--secundario" href="/maturidade?continuar=${encodeURIComponent(r.codigo)}" style="align-self: flex-start">Responder o ${TIER2}</a>` : ''}
    </div>
  </div>

  ${
    r.lacunas.length
      ? `<div class="dc-pilha">
    <h2 class="dc-titulo-secao">Lacunas que mais pesam</h2>
    <p class="dc-legenda dc-leitura">${r.lacunas.length} ${r.lacunas.length === 1 ? 'resposta indica' : 'respostas indicam'} lacuna (nível 0 a 2 ou "Não sei").${r.lacunas.length > 6 ? ' Abaixo, as seis com mais peso; as críticas primeiro.' : ''}</p>
    ${tabelaLacunas(r.lacunas.slice(0, 6), 'Lacunas')}
    ${r.lacunas.length > 6 ? `<details><summary>Ver as outras ${r.lacunas.length - 6} lacunas</summary>${tabelaLacunas(r.lacunas.slice(6), 'Outras lacunas')}</details>` : ''}
  </div>`
      : ''
  }

  ${
    r.guide.length
      ? `<div class="dc-pilha">
    <h2 class="dc-titulo-secao" id="plano-prevencao">Plano de prevenção</h2>
    <p class="dc-legenda dc-leitura">Na ordem em que vale a pena fazer. O prazo é uma sugestão de quando concluir.</p>
    <ol class="dc-acoes">${r.guide
      .map(
        (g) =>
          `<li class="dc-acao"><p class="dc-acao__texto">${esc(g.texto)}</p><p class="dc-acao__meta">${g.prioridade === 'critica' ? '<span class="dc-etiqueta etiqueta-critica">Prioridade crítica</span>' : ''}<span><b>Prazo sugerido:</b> ${g.prazo_dias} dias</span><span><b>Esforço:</b> ${esc(g.esforco)}</span><span class="dc-mono">${esc(g.catalogo_id)}</span></p></li>`,
      )
      .join('')}</ol>
  </div>`
      : ''
  }

  <div class="dc-linha nao-imprimir">
    <a class="dc-botao" href="/maturidade?novo=1">Refazer o Assess</a>
    <a class="dc-botao dc-botao--secundario" href="/">Relatar um incidente</a>
    <button class="dc-botao dc-botao--discreto" type="button" data-imprimir>Imprimir ou salvar em PDF</button>
  </div>
</section>`;
}


// ---------- página ----------

function semAvaliacao(): string {
  return `
<div class="dc-pilha dc-pilha--larga topo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">Guide</p>
    <h1 class="dc-titulo-pagina" tabindex="-1">Seu guia aparece depois do Assess</h1>
    <p class="dc-lead">Preencha o Assess para receber a maturidade de segurança da empresa, as lacunas que mais pesam e um plano de prevenção.</p>
  </div>
  <div class="dc-linha">
    <a class="dc-botao" href="/maturidade?novo=1">Preencher o Assess</a>
  </div>
</div>`;
}

export const paginaGuia: Pagina = (main, params) => {
  document.title = 'Guide · dCyberMatrix';
  let ativo = true;
  const codigo = params.codigo || avaliacaoLembrada() || '';

  if (!codigo) {
    main.innerHTML = semAvaliacao();
    return;
  }
  // Abre a última avaliação deste aparelho e deixa o código no endereço, para poder compartilhar.
  if (!params.codigo) history.replaceState(null, '', `/guia/${encodeURIComponent(codigo)}`);

  const aoClicar = (ev: MouseEvent) => {
    if ((ev.target as Element).closest('[data-imprimir]')) window.print();
  };
  main.addEventListener('click', aoClicar);

  main.innerHTML = '<p class="carregando topo" role="status">Carregando o resultado…</p>';
  void (async () => {
    try {
      const r = await (await api()).assess(codigo);
      if (!ativo) return;
      lembrarAvaliacao(r.codigo);
      document.title = `Guide · maturidade ${r.maturidade_percentual}% · dCyberMatrix`;
      main.innerHTML = resultado(r);
    } catch (e) {
      if (!ativo) return;
      const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
      main.innerHTML = `<div class="dc-pilha topo"><p class="dc-sobretitulo">Guide</p><h1 class="dc-titulo-pagina">${naoAchou ? 'Avaliação não encontrada' : 'Não foi possível abrir o guia'}</h1><p class="dc-lead">${
        naoAchou ? 'Confira o código: ele tem o formato AVA-2026-XXXX-XXXX. Se ainda não respondeu, preencha o Assess.' : esc(e instanceof Error ? e.message : '')
      }</p><div class="dc-linha"><a class="dc-botao" href="/maturidade?novo=1">Preencher o Assess</a></div></div>`;
    }
  })();

  return () => {
    ativo = false;
  };
};
