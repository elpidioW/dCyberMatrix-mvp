// Assess, questionário de maturidade de segurança (design/telas/assess.html):
// GET /assess/questionario, POST /assess (camada 1), PATCH /assess/{codigo} (camada 2).
// O resultado fica em /guia (paginas/guia.ts).
import { api, ErroDaApi } from '../api/cliente';
import type { PerguntaAssess, Questionario, RespostaAssess } from '../api/tipos';
import { navegar, type Pagina } from '../rotas';
import { avaliacaoLembrada, esc, lembrarAvaliacao } from '../util';

export const NOMES_FUNCAO: Record<string, string> = { GV: 'Governar', ID: 'Identificar', PR: 'Proteger', DE: 'Detectar', RS: 'Responder', RC: 'Recuperar' };

export const TIER1 = 'Tier 1 - Triagem';
export const TIER2 = 'Tier 2 - Panorama';

// ---------- página ----------

export const paginaAssess: Pagina = (main) => {
  document.title = 'Maturidade de segurança · dCyberMatrix';
  let ativo = true;
  const busca = new URLSearchParams(location.search);
  const novo = busca.has('novo');
  const continuar = busca.get('continuar') ?? '';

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

  function introducao(): void {
    const ultima = avaliacaoLembrada();
    const c1 = q!.camadas.find((c) => c.id === 1)!;
    main.innerHTML = `
<div class="dc-pilha dc-pilha--larga topo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">${TIER1} · cerca de ${c1.tempo_estimado_min} minutos</p>
    <h1 class="dc-titulo-pagina">Quão preparada está a sua empresa?</h1>
    <p class="dc-lead">${c1.perguntas.length} perguntas. No fim você recebe as lacunas que mais pesam e um plano de prevenção.</p>
  </div>
  <div class="dc-grade dc-grade--lateral">
    <div class="dc-pilha">
      <p class="dc-leitura">Responda pelo que acontece hoje, não pelo que deveria acontecer. "Não sei" também é resposta: vira um item para verificar com quem cuida da TI.</p>
      <div class="dc-linha">
        <button class="dc-botao" type="button" data-comecar>Começar</button>
        ${ultima && !novo ? `<a class="dc-botao dc-botao--secundario" href="/guia/${encodeURIComponent(ultima)}">Ver o último resultado no Guide</a>` : ''}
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
    // No Tier 2 o Tier 1 já foi enviado (as respostas podem nem estar em memória, se veio do Guide).
    const respondidas1 = camada === 2 ? c1.perguntas.length : c1.perguntas.filter((id) => respostas[id] !== undefined).length;
    const respondidas2 = c2.perguntas.filter((id) => respostas[id] !== undefined).length;
    const atual = respostas[p.id];
    const niveis = q!.escala_resposta.niveis;
    const ultima = indice === perguntas.length - 1;
    main.innerHTML = `
<section class="dc-pilha dc-pilha--larga topo" aria-labelledby="pergunta-titulo">
  <div class="dc-pilha">
    <p class="dc-sobretitulo">Maturidade de segurança</p>
    <div class="dc-progresso" role="group" aria-label="Progresso: ${camada === 1 ? TIER1 : TIER2}, pergunta ${indice + 1} de ${perguntas.length}">
      <div class="dc-progresso__camadas">
        <div class="dc-progresso__camada"><div class="dc-progresso__barra" style="--feito: ${Math.round((respondidas1 / c1.perguntas.length) * 100)}"><span></span></div><p class="dc-progresso__rotulo"><b>${TIER1}</b><span class="dc-num">${respondidas1} de ${c1.perguntas.length} respondidas</span></p></div>
        ${camada === 2 ? `<div class="dc-progresso__camada"><div class="dc-progresso__barra" style="--feito: ${Math.round((respondidas2 / c2.perguntas.length) * 100)}"><span></span></div><p class="dc-progresso__rotulo"><b>${TIER2}</b><span class="dc-num">${respondidas2} de ${c2.perguntas.length} respondidas</span></p></div>` : ''}
      </div>
    </div>
  </div>
  <div class="dc-grade dc-grade--lateral">
    <div class="dc-pilha dc-pilha--larga">
      <div class="dc-pilha">
        <p class="dc-legenda">${esc(NOMES_FUNCAO[p.funcao] ?? p.funcao)} · pergunta ${indice + 1} de ${perguntas.length}</p>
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
        <button class="dc-botao" type="button" data-proxima${atual === undefined ? ' disabled' : ''}>${ultima ? (camada === 1 ? `Ver o resultado do ${TIER1}` : 'Ver o resultado') : 'Próxima pergunta'}</button>
      </div>
    </div>
    <aside class="dc-pilha" aria-label="Sobre esta pergunta">
      <div class="dc-limites" style="border-top-color: var(--cor-acento)">
        <p class="dc-limites__titulo">Por que perguntamos</p>
        <p>${esc(p.lacuna.descricao)}</p>
        <p class="dc-legenda">${p.referencias.nist_csf ? `NIST CSF 2.0 · ${esc(p.referencias.nist_csf)}.` : ''}</p>
      </div>
      <p class="dc-legenda">As respostas valem por até 180 dias.</p>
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
  <p class="dc-sobretitulo">${TIER1} concluído · código <span class="dc-mono">${esc(r.codigo)}</span></p>
  <h1 class="dc-titulo-pagina" tabindex="-1">${TIER1}: ${r.maturidade_percentual}%</h1>
  <p class="dc-lead">O resultado passou de 40%, então vale seguir para o ${TIER2}: mais ${q!.camadas[1].perguntas.length} perguntas, cerca de ${q!.camadas[1].tempo_estimado_min} minutos. O resultado fica mais preciso.</p>
  <div class="dc-linha">
    <button class="dc-botao" type="button" data-camada2>Continuar com o ${TIER2}</button>
    <a class="dc-botao dc-botao--secundario" href="/guia/${encodeURIComponent(r.codigo)}">Ver o resultado agora</a>
  </div>
</div>`;
        main.querySelector<HTMLElement>('h1')?.focus();
        return;
      }
      navegar(`/guia/${encodeURIComponent(r.codigo)}`, true);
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
    if (alvo.closest('[data-comecar]')) {
      iniciarCamada(1);
      return;
    }
    if (alvo.closest('[data-camada2]')) {
      iniciarCamada(2);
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
        else navegar(`/guia/${encodeURIComponent(codigoAtual)}`, true);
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

  main.innerHTML = '<p class="carregando topo" role="status">Carregando o questionário…</p>';
  carregarQuestionario()
    .then(() => {
      if (!ativo) return;
      if (continuar) {
        // Vem do botão "Responder o Tier 2" no Guide.
        codigoAtual = continuar;
        iniciarCamada(2);
      } else introducao();
    })
    .catch(falha);

  return () => {
    ativo = false;
    document.removeEventListener('keydown', aoTeclar);
  };
};
