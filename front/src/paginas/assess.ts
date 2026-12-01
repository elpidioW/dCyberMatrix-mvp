// Assess, maturidade de segurança (design/telas/assess.html):
// GET /assess/questionario, POST /assess (camada 1), PATCH /assess/{codigo} (camada 2), GET /assess/{codigo}.
import { api, ErroDaApi } from '../api/cliente';
import type { PerguntaAssess, Questionario, RespostaAssess, ResultadoAssess } from '../api/tipos';
import { navegar, type Pagina } from '../rotas';
import { avaliacaoLembrada, data, decimal, esc, lembrarAvaliacao } from '../util';

const NOMES_FUNCAO: Record<string, string> = { GV: 'Governar', ID: 'Identificar', PR: 'Proteger', DE: 'Detectar', RS: 'Responder', RC: 'Recuperar' };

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
        camada2 ? 'Triagem e aprofundamento respondidos.' : r.camadas.camada_2_liberada ? 'Só a triagem foi respondida. O aprofundamento deixa o resultado mais preciso.' : 'Triagem abaixo de 40%: comece pelas orientações básicas abaixo.'
      }</p>
      ${!camada2 && r.camadas.camada_2_liberada ? `<button class="dc-botao dc-botao--secundario" type="button" data-aprofundar style="align-self: flex-start">Responder o aprofundamento</button>` : ''}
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
    <a class="dc-botao" href="/maturidade?novo=1">Refazer o formulário</a>
    <a class="dc-botao dc-botao--secundario" href="/">Relatar um incidente</a>
    <button class="dc-botao dc-botao--discreto" type="button" data-imprimir>Imprimir ou salvar em PDF</button>
  </div>
</section>`;
}

// ---------- página ----------

export const paginaAssess: Pagina = (main, params) => {
  document.title = 'Maturidade de segurança · dCyberMatrix';
  let ativo = true;
  const novo = new URLSearchParams(location.search).has('novo');
  const codigo = params.codigo ?? '';

  let q: Questionario | null = null;
  let perguntas: PerguntaAssess[] = [];
  let camada: 1 | 2 = 1;
  let indice = 0;
  const respostas: Record<string, RespostaAssess> = {};
  let codigoAtual = '';

  const falha = (e: unknown) => {
    if (!ativo) return;
    const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
    main.innerHTML = `<div class="dc-pilha topo"><p class="dc-sobretitulo">Maturidade de segurança</p><h1 class="dc-titulo-pagina">${naoAchou ? 'Avaliação não encontrada' : 'Não foi possível continuar'}</h1><p class="dc-lead">${
      naoAchou ? 'Confira o código: ele tem o formato AVA-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : '')
    }</p><div class="dc-linha"><a class="dc-botao" href="/maturidade?novo=1">Começar uma avaliação</a></div></div>`;
  };

  async function mostrarResultado(cod: string): Promise<void> {
    main.innerHTML = '<p class="carregando topo" role="status">Carregando o resultado…</p>';
    try {
      const r = await (await api()).assess(cod);
      if (!ativo) return;
      lembrarAvaliacao(r.codigo);
      document.title = `Maturidade ${r.maturidade_percentual}% · dCyberMatrix`;
      main.innerHTML = resultado(r);
    } catch (e) {
      falha(e);
    }
  }

  function introducao(): void {
    const ultima = avaliacaoLembrada();
    const c1 = q!.camadas.find((c) => c.id === 1)!;
    const c2 = q!.camadas.find((c) => c.id === 2)!;
    main.innerHTML = `
<div class="dc-pilha dc-pilha--larga topo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">Maturidade de segurança · cerca de ${c1.tempo_estimado_min + c2.tempo_estimado_min} minutos</p>
    <h1 class="dc-titulo-pagina">Quão preparada está a sua empresa?</h1>
    <p class="dc-lead">${c1.perguntas.length} perguntas de triagem e, se a triagem liberar, mais ${c2.perguntas.length} de aprofundamento. No fim você recebe as lacunas que mais pesam e um plano de prevenção.</p>
  </div>
  <div class="dc-grade dc-grade--lateral">
    <div class="dc-pilha">
      <p class="dc-leitura">Responda pelo que acontece hoje, não pelo que deveria acontecer. "Não sei" também é resposta: vira um item para verificar com quem cuida da TI.</p>
      <div class="dc-linha">
        <button class="dc-botao" type="button" data-comecar>Começar</button>
        ${ultima && !novo ? `<a class="dc-botao dc-botao--secundario" href="/maturidade/${encodeURIComponent(ultima)}">Ver o último resultado</a>` : ''}
      </div>
    </div>
    <div class="dc-limites" style="border-top-color: var(--cor-acento)">
      <p class="dc-limites__titulo">Como o resultado é usado</p>
      <p>Ele ajusta o score dos incidentes que a empresa relatar (de 0,90 a 1,15) e vale por 180 dias.</p>
      <p class="dc-legenda">Baseado no NIST CSF 2.0 e nos CIS Controls v8.1.</p>
    </div>
  </div>
</div>`;
  }

  function desenharPergunta(): void {
    const p = perguntas[indice];
    const c1 = q!.camadas.find((c) => c.id === 1)!;
    const c2 = q!.camadas.find((c) => c.id === 2)!;
    const respondidas1 = c1.perguntas.filter((id) => respostas[id] !== undefined).length;
    const respondidas2 = c2.perguntas.filter((id) => respostas[id] !== undefined).length;
    const atual = respostas[p.id];
    const niveis = q!.escala_resposta.niveis;
    const ultima = indice === perguntas.length - 1;
    main.innerHTML = `
<section class="dc-pilha dc-pilha--larga topo" aria-labelledby="pergunta-titulo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">Maturidade de segurança</p>
    <div class="dc-progresso" role="group" aria-label="Progresso: camada ${camada}, pergunta ${indice + 1} de ${perguntas.length}">
      <div class="dc-progresso__camadas">
        <div class="dc-progresso__camada"><div class="dc-progresso__barra" style="--feito: ${Math.round((respondidas1 / c1.perguntas.length) * 100)}"><span></span></div><p class="dc-progresso__rotulo"><b>1 · ${esc(c1.nome)}</b><span class="dc-num">${respondidas1} de ${c1.perguntas.length} respondidas</span></p></div>
        <div class="dc-progresso__camada"><div class="dc-progresso__barra" style="--feito: ${Math.round((respondidas2 / c2.perguntas.length) * 100)}"><span></span></div><p class="dc-progresso__rotulo"><b>2 · ${esc(c2.nome)}</b><span${camada === 2 ? ' class="dc-num"' : ''}>${camada === 2 ? `${respondidas2} de ${c2.perguntas.length} respondidas` : 'se a triagem liberar'}</span></p></div>
      </div>
    </div>
  </div>
  <div class="dc-grade dc-grade--lateral">
    <div class="dc-pilha dc-pilha--larga">
      <div class="dc-pilha">
        <p class="dc-legenda"><span class="dc-mono">${esc(p.id)}</span> · ${esc(NOMES_FUNCAO[p.funcao] ?? p.funcao)} · pergunta ${indice + 1} de ${perguntas.length}</p>
        <h1 class="dc-titulo-pagina" id="pergunta-titulo" tabindex="-1" style="font-size: var(--t-xl)">${esc(p.texto)}</h1>
      </div>
      <div class="dc-pilha">
        <div class="dc-escala-resposta" role="radiogroup" aria-labelledby="pergunta-titulo">
          ${niveis
            .map((n) => {
              const [rot, ajuda] = n.rotulo.split(/:\s*/);
              const marcado = atual === n.nivel;
              return `<button class="dc-opcao" type="button" role="radio" aria-checked="${marcado}" tabindex="${marcado || (atual === undefined && n.nivel === 0) ? 0 : -1}" data-resposta="${n.nivel}"><span class="dc-opcao__tecla">${n.nivel}</span>${esc(rot)}${ajuda ? `<span class="dc-opcao__ajuda">${esc(ajuda.charAt(0).toUpperCase() + ajuda.slice(1))}</span>` : ''}</button>`;
            })
            .join('')}
        </div>
        <div class="dc-escala-resposta__extra">
          <button class="dc-opcao" type="button" aria-pressed="${atual === 'nao_sei'}" data-resposta="nao_sei">${esc(q!.escala_resposta.nao_sei.rotulo)}</button>
          ${p.admite_nao_se_aplica ? `<button class="dc-opcao" type="button" aria-pressed="${atual === 'nao_se_aplica'}" data-resposta="nao_se_aplica">${esc(q!.escala_resposta.nao_se_aplica.rotulo)}</button>` : ''}
        </div>
      </div>
      <p class="dc-legenda" role="alert" data-erro hidden></p>
      <div class="dc-linha">
        <button class="dc-botao dc-botao--secundario" type="button" data-voltar>${indice === 0 ? 'Sair' : 'Voltar'}</button>
        <button class="dc-botao" type="button" data-proxima${atual === undefined ? ' disabled' : ''}>${ultima ? (camada === 1 ? 'Ver o resultado da triagem' : 'Ver o resultado') : 'Próxima pergunta'}</button>
      </div>
    </div>
    <aside class="dc-pilha" aria-label="Sobre esta pergunta">
      <div class="dc-limites" style="border-top-color: var(--cor-acento)">
        <p class="dc-limites__titulo">Por que perguntamos</p>
        <p>${esc(p.lacuna.descricao)}</p>
        <p class="dc-legenda">${p.referencias.nist_csf ? `NIST CSF 2.0 · ${esc(p.referencias.nist_csf)}. ` : ''}Peso ${p.peso} de 3.${p.critica ? ' Pergunta crítica.' : ''}</p>
      </div>
      <p class="dc-legenda">"Não sei" conta como resposta e vira um item para verificar com quem cuida da TI. As respostas valem por 180 dias. Use as teclas 0 a 4 para responder.</p>
    </aside>
  </div>
</section>`;
    main.querySelector<HTMLElement>('#pergunta-titulo')?.focus({ preventScroll: true });
  }

  function iniciarCamada(c: 1 | 2): void {
    camada = c;
    const ids = q!.camadas.find((x) => x.id === c)!.perguntas;
    perguntas = ids.map((id) => q!.perguntas.find((p) => p.id === id)!).filter(Boolean);
    indice = 0;
    desenharPergunta();
    window.scrollTo(0, 0);
  }

  async function concluirCamada(): Promise<void> {
    const botao = main.querySelector<HTMLButtonElement>('[data-proxima]');
    if (botao) {
      botao.disabled = true;
      botao.textContent = 'Calculando…';
    }
    const daCamada = Object.fromEntries(perguntas.map((p) => [p.id, respostas[p.id]]));
    try {
      const cliente = await api();
      const r = camada === 1 ? await cliente.criarAssess('empresa', daCamada) : await cliente.completarAssess(codigoAtual, daCamada);
      if (!ativo) return;
      codigoAtual = r.codigo;
      lembrarAvaliacao(r.codigo);
      if (camada === 1 && r.camadas.camada_2_liberada) {
        main.innerHTML = `
<div class="dc-pilha dc-pilha--larga topo">
  <p class="dc-sobretitulo">Triagem concluída · código <span class="dc-mono">${esc(r.codigo)}</span></p>
  <h1 class="dc-titulo-pagina" tabindex="-1">Triagem: ${r.maturidade_percentual}%</h1>
  <p class="dc-lead">A triagem passou de 40%, então vale aprofundar: mais ${q!.camadas[1].perguntas.length} perguntas, cerca de ${q!.camadas[1].tempo_estimado_min} minutos. O resultado fica mais preciso.</p>
  <div class="dc-linha">
    <button class="dc-botao" type="button" data-camada2>Continuar com o aprofundamento</button>
    <a class="dc-botao dc-botao--secundario" href="/maturidade/${encodeURIComponent(r.codigo)}">Ver o resultado agora</a>
  </div>
</div>`;
        main.querySelector<HTMLElement>('h1')?.focus();
        return;
      }
      navegar(`/maturidade/${encodeURIComponent(r.codigo)}`, true);
    } catch (e) {
      if (!ativo) return;
      const erro = main.querySelector<HTMLElement>('[data-erro]');
      if (erro) {
        erro.textContent = e instanceof Error ? e.message : 'Não foi possível enviar as respostas.';
        erro.hidden = false;
      }
      if (botao) {
        botao.disabled = false;
        botao.textContent = 'Tentar de novo';
      }
    }
  }

  function responder(valor: string): void {
    const p = perguntas[indice];
    respostas[p.id] = /^\d$/.test(valor) ? Number(valor) : (valor as RespostaAssess);
    desenharPergunta();
    main.querySelector<HTMLElement>(`[data-resposta="${CSS.escape(valor)}"]`)?.focus();
  }

  const aoClicar = (ev: MouseEvent) => {
    const alvo = ev.target as Element;
    if (alvo.closest('[data-imprimir]')) {
      window.print();
      return;
    }
    if (alvo.closest('[data-comecar]')) {
      iniciarCamada(1);
      return;
    }
    if (alvo.closest('[data-camada2]')) {
      iniciarCamada(2);
      return;
    }
    if (alvo.closest('[data-aprofundar]')) {
      codigoAtual = codigo;
      void carregarQuestionario().then(() => ativo && iniciarCamada(2));
      return;
    }
    const resp = alvo.closest<HTMLElement>('[data-resposta]');
    if (resp) {
      responder(resp.dataset.resposta!);
      return;
    }
    if (alvo.closest('[data-voltar]')) {
      if (indice === 0) {
        if (camada === 1) introducao();
        else navegar(`/maturidade/${encodeURIComponent(codigoAtual)}`, true);
      } else {
        indice -= 1;
        desenharPergunta();
      }
      return;
    }
    if (alvo.closest('[data-proxima]')) {
      if (indice < perguntas.length - 1) {
        indice += 1;
        desenharPergunta();
      } else void concluirCamada();
    }
  };

  const aoTeclar = (ev: KeyboardEvent) => {
    if (!perguntas.length || !main.querySelector('[role="radiogroup"]')) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^[0-4]$/.test(ev.key)) {
      ev.preventDefault();
      responder(ev.key);
      return;
    }
    // Setas dentro do grupo de rádio
    const foco = document.activeElement as HTMLElement | null;
    if (foco?.getAttribute('role') === 'radio' && ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(ev.key)) {
      ev.preventDefault();
      const atual = Number(foco.dataset.resposta);
      const prox = Math.min(4, Math.max(0, atual + (ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1)));
      responder(String(prox));
    }
  };

  async function carregarQuestionario(): Promise<void> {
    q ??= await (await api()).questionario();
  }

  main.addEventListener('click', aoClicar);
  document.addEventListener('keydown', aoTeclar);

  if (codigo) {
    void mostrarResultado(codigo);
  } else {
    main.innerHTML = '<p class="carregando topo" role="status">Carregando o questionário…</p>';
    carregarQuestionario()
      .then(() => ativo && introducao())
      .catch(falha);
  }

  return () => {
    ativo = false;
    document.removeEventListener('keydown', aoTeclar);
  };
};
