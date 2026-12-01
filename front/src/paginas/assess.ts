// Assess · Diagnóstico de maturidade, como a tela "diagnóstico" do protótipo: uma pergunta por vez
// com as respostas ao lado. GET /assess/questionario, POST /assess (Tier 1), PATCH /assess/{codigo} (Tier 2).
// O resultado fica em /assess/maturidade (paginas/maturidade.ts) e o plano em /guide (paginas/guia.ts).
import { api, ErroDaApi } from '../api/cliente';
import type { PerguntaAssess, Questionario, RespostaAssess } from '../api/tipos';
import { navegar, type Pagina } from '../rotas';
import { barra, cabecalho } from '../ui';
import { avaliacaoLembrada, esc, lembrarAvaliacao } from '../util';

export const NOMES_FUNCAO: Record<string, string> = { GV: 'Governar', ID: 'Identificar', PR: 'Proteger', DE: 'Detectar', RS: 'Responder', RC: 'Recuperar' };

export const TIER1 = 'Tier 1 - Triagem';
export const TIER2 = 'Tier 2 - Mapeamento';

const SUB = 'Responda pelo que acontece hoje, não pelo que deveria acontecer. Não é preciso conhecer termos técnicos.';

export const paginaAssess: Pagina = (main) => {
  document.title = 'Diagnóstico · Assess · dCyberMatrix';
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
  let enviando = false; // trava teclas e cliques enquanto a camada é enviada

  const falha = (e: unknown) => {
    if (!ativo) return;
    const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
    main.innerHTML = `${cabecalho('Assess', naoAchou ? 'Avaliação não encontrada' : 'Não foi possível continuar', naoAchou ? 'Confira o código: ele tem o formato AVA-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : ''))}<div class="dc-linha"><a class="dc-botao" href="/assess?novo=1">Começar um diagnóstico</a></div>`;
  };

  function rotuloResposta(r: RespostaAssess | undefined): string {
    if (r === undefined) return 'Sem resposta';
    if (r === 'nao_sei') return q!.escala_resposta.nao_sei.rotulo;
    if (r === 'nao_se_aplica') return q!.escala_resposta.nao_se_aplica.rotulo;
    const n = q!.escala_resposta.niveis.find((x) => x.nivel === r);
    return n ? `${r} · ${n.rotulo.split(/:\s*/)[0]}` : String(r);
  }

  function introducao(): void {
    const ultima = avaliacaoLembrada();
    const c1 = q!.camadas.find((c) => c.id === 1)!;
    const c2 = q!.camadas.find((c) => c.id === 2);
    main.innerHTML = `${cabecalho('Assess', 'Diagnóstico de maturidade', SUB)}
<div class="grid split">
  <div class="card">
    <div class="titulo-linha"><h2>Quão preparada está a sua empresa?</h2><span class="pill pill--acento">${TIER1}</span></div>
    <p>${c1.perguntas.length} perguntas, cerca de ${c1.tempo_estimado_min} minutos. No fim você recebe a maturidade por área, as lacunas que mais pesam e um plano de prevenção no Guide.</p>
    <p class="dc-legenda">"Não sei" também é resposta: vira um item para verificar com quem cuida da TI.${c2 ? ` Se o ${TIER1} passar de 40%, o ${TIER2} (${c2.perguntas.length} perguntas) deixa o resultado mais preciso.` : ''}</p>
    <div class="dc-linha">
      <button class="dc-botao" type="button" data-comecar>Começar</button>
      ${ultima && !novo ? `<a class="dc-botao dc-botao--secundario" href="/assess/maturidade/${encodeURIComponent(ultima)}">Ver o último resultado</a>` : ''}
    </div>
  </div>
  <div class="card">
    <h3>Como o resultado é usado</h3>
    <p class="dc-legenda">Ele ajusta o score dos incidentes que a empresa relatar (de 0,90 a 1,15) e vale por 180 dias.</p>
    <p class="dc-legenda dc-pequeno">Baseado no NIST CSF 2.0 e nos CIS Controls v8.1.</p>
  </div>
</div>`;
  }

  function desenharPergunta(): void {
    const p = perguntas[indice];
    const atual = respostas[p.id];
    const niveis = q!.escala_resposta.niveis;
    const ultima = indice === perguntas.length - 1;
    const respondidas = perguntas.filter((x) => respostas[x.id] !== undefined).length;
    const nomeTier = camada === 1 ? TIER1 : TIER2;
    const opcoes = niveis
      .map((n) => {
        const [rot, ajuda] = n.rotulo.split(/:\s*/);
        const marcado = atual === n.nivel;
        return `<button class="opt" type="button" role="radio" aria-checked="${marcado}" tabindex="${marcado || (atual === undefined && n.nivel === 0) ? 0 : -1}" data-resposta="${n.nivel}"><span><kbd>${n.nivel}</kbd> ${esc(rot)}</span>${
          ajuda ? `<small>${esc(ajuda.charAt(0).toUpperCase() + ajuda.slice(1))}</small>` : ''
        }</button>`;
      })
      .join('');
    const extras = `<button class="opt" type="button" aria-pressed="${atual === 'nao_sei'}" data-resposta="nao_sei">${esc(q!.escala_resposta.nao_sei.rotulo)}</button>${
      p.admite_nao_se_aplica ? `<button class="opt" type="button" aria-pressed="${atual === 'nao_se_aplica'}" data-resposta="nao_se_aplica">${esc(q!.escala_resposta.nao_se_aplica.rotulo)}</button>` : ''
    }`;
    const lista = perguntas
      .map(
        (x, i) =>
          `<div class="item"><div><button class="resposta-link" type="button" data-ir="${i}"${i === indice ? ' aria-current="step"' : ''}>${i + 1}. ${esc(x.texto)}</button><div class="dc-legenda dc-pequeno">${esc(rotuloResposta(respostas[x.id]))}</div></div></div>`,
      )
      .join('');
    main.innerHTML = `${cabecalho('Assess', 'Diagnóstico de maturidade', SUB)}
<div class="grid split">
  <section class="card" aria-labelledby="pergunta-titulo">
    <div class="dc-linha dc-linha--entre dc-legenda dc-pequeno"><span>${nomeTier} · pergunta ${indice + 1} de ${perguntas.length}</span><span class="pill pill--acento">${esc(NOMES_FUNCAO[p.funcao] ?? p.funcao)}</span></div>
    ${barra((respondidas / perguntas.length) * 100)}
    <h2 id="pergunta-titulo" tabindex="-1">${esc(p.texto)}</h2>
    <div class="nota"><b>Por que perguntamos:</b> ${esc(p.lacuna.descricao)}${p.referencias.nist_csf ? ` <span class="dc-mono">NIST CSF 2.0 · ${esc(p.referencias.nist_csf)}</span>` : ''}</div>
    <div class="opts" role="radiogroup" aria-labelledby="pergunta-titulo">${opcoes}</div>
    <div class="escolhas">${extras}</div>
    <p class="dc-campo__erro" role="alert" data-erro hidden></p>
    <div class="dc-linha dc-linha--entre">
      <button class="dc-botao dc-botao--secundario" type="button" data-voltar>${indice === 0 ? 'Sair' : 'Anterior'}</button>
      <button class="dc-botao" type="button" data-proxima${atual === undefined ? ' disabled' : ''}>${ultima ? (camada === 1 ? `Concluir o ${TIER1}` : 'Concluir') : 'Próxima'}</button>
    </div>
    <p class="dc-legenda dc-pequeno">Atalho: teclas 0 a 4 respondem; as setas mudam a resposta.</p>
  </section>
  <section class="card" aria-labelledby="respostas-titulo">
    <h3 id="respostas-titulo">Suas respostas · ${respondidas} de ${perguntas.length}</h3>
    <div class="lista lista--rolagem">${lista}</div>
  </section>
</div>`;
    main.querySelector<HTMLElement>('#pergunta-titulo')?.focus({ preventScroll: true });
  }

  function iniciarCamada(c: 1 | 2): void {
    camada = c;
    const ids = q!.camadas.find((x) => x.id === c)!.perguntas;
    perguntas = ids.map((id) => q!.perguntas.find((p) => p.id === id)!).filter(Boolean);
    indice = 0;
    desenharPergunta();
    document.getElementById('conteudo')?.scrollTo({ top: 0 });
  }

  async function concluirCamada(): Promise<void> {
    enviando = true;
    const botao = main.querySelector<HTMLButtonElement>('[data-proxima]');
    if (botao) {
      botao.disabled = true;
      botao.textContent = 'Calculando…';
    }
    const daCamada = Object.fromEntries(perguntas.map((p) => [p.id, respostas[p.id]]));
    try {
      const cliente = await api();
      const r = camada === 1 ? await cliente.criarAssess('empresa', daCamada) : await cliente.completarAssess(codigoAtual, daCamada);
      enviando = false;
      if (!ativo) return;
      codigoAtual = r.codigo;
      lembrarAvaliacao(r.codigo);
      if (camada === 1 && r.camadas.camada_2_liberada) {
        const c2 = q!.camadas.find((c) => c.id === 2)!;
        main.innerHTML = `${cabecalho('Assess', `${TIER1} concluído: ${r.maturidade_percentual}%`, `Código da avaliação <span class="dc-mono">${esc(r.codigo)}</span>`)}
<div class="card estreito">
  <p>O resultado passou de 40%, então vale seguir para o ${TIER2}: mais ${c2.perguntas.length} perguntas, cerca de ${c2.tempo_estimado_min} minutos. O resultado fica mais preciso.</p>
  <div class="dc-linha">
    <button class="dc-botao" type="button" data-camada2>Continuar com o ${TIER2}</button>
    <a class="dc-botao dc-botao--secundario" href="/assess/maturidade/${encodeURIComponent(r.codigo)}">Ver o resultado agora</a>
  </div>
</div>`;
        main.querySelector<HTMLElement>('h1')?.focus();
        return;
      }
      navegar(`/assess/maturidade/${encodeURIComponent(r.codigo)}`, true);
    } catch (e) {
      enviando = false;
      if (!ativo) return;
      const erro = main.querySelector<HTMLElement>('[data-erro]');
      if (erro) {
        erro.textContent = ` ${e instanceof Error ? e.message : 'Não foi possível enviar as respostas.'}`;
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

  main.addEventListener('click', (ev) => {
    if (enviando) return;
    const alvo = ev.target as Element;
    if (alvo.closest('[data-comecar]')) return iniciarCamada(1);
    if (alvo.closest('[data-camada2]')) return iniciarCamada(2);
    const resp = alvo.closest<HTMLElement>('[data-resposta]');
    if (resp) return responder(resp.dataset.resposta!);
    const ir = alvo.closest<HTMLElement>('[data-ir]');
    if (ir) {
      indice = Number(ir.dataset.ir);
      return desenharPergunta();
    }
    if (alvo.closest('[data-voltar]')) {
      if (indice > 0) {
        indice -= 1;
        return desenharPergunta();
      }
      if (camada === 1) return introducao();
      return navegar(`/assess/maturidade/${encodeURIComponent(codigoAtual)}`, true);
    }
    if (alvo.closest('[data-proxima]')) {
      if (indice < perguntas.length - 1) {
        indice += 1;
        desenharPergunta();
      } else void concluirCamada();
    }
  });

  const aoTeclar = (ev: KeyboardEvent) => {
    if (enviando || !perguntas.length || !main.querySelector('[role="radiogroup"]')) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^[0-4]$/.test(ev.key)) {
      ev.preventDefault();
      responder(ev.key);
      return;
    }
    const foco = document.activeElement as HTMLElement | null;
    if (foco?.getAttribute('role') === 'radio' && ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(ev.key)) {
      ev.preventDefault();
      const atual = Number(foco.dataset.resposta);
      responder(String(Math.min(4, Math.max(0, atual + (ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1)))));
    }
  };
  document.addEventListener('keydown', aoTeclar);

  main.innerHTML = '<p class="carregando" role="status">Carregando o questionário…</p>';
  (async () => {
    q ??= await (await api()).questionario();
  })()
    .then(() => {
      if (!ativo) return;
      if (continuar) {
        // Vem do botão "Responder o Tier 2" no resultado.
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
