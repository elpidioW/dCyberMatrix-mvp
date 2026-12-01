// Chat: relatar incidente, como as telas "relatar", "perguntas" e "análise" do protótipo.
// As três etapas ficam nesta página. Ao fim envia o caso (POST /casos), acompanha o andamento a
// cada 3 s e mostra o resumo com o protocolo; o cartão e o acompanhamento têm endereço próprio.
// Textos, opções e perguntas vêm de conteudo/chatbot/ (ver src/chat-conteudo.ts).
import { api, ErroDaApi } from '../api/cliente';
import type { Andamento, NovoCaso, Perfil, RespostasGuiadas, TipoRelato } from '../api/tipos';
import {
  consentimento as CONSENT,
  fluxo,
  limites,
  limparRespostasInvalidas,
  perguntasValidas as validasPara,
  PERFIS,
  preencher,
  resumos,
  SECOES_CONSENTIMENTO,
  TIPOS,
  VERSAO_CONSENTIMENTO,
  type Opcao,
} from '../chat-conteudo';
import type { Pagina } from '../rotas';
import { cabecalho, etapas, ICONE_OK, barra } from '../ui';
import { avaliacaoLembrada, esc, FAIXAS, hora, lembrarProtocolo, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const INTERVALO_MS = 3000;
const MIN_RELATO = fluxo.relato.minimo;
const MAX_RELATO = fluxo.relato.maximo;
const T = fluxo.telas;
const TA = fluxo.telas.analise.textos;
const EA = fluxo.telas.analise.estados_etapa;
const ETAPA = Object.fromEntries(fluxo.telas.analise.etapas.map((e) => [e.id, e.texto])) as Record<string, string>;

interface Estado {
  perfil?: Perfil;
  tipo_relato?: TipoRelato;
  relato: string;
  consentimento: boolean;
  respostas: RespostasGuiadas;
}

type Fase = 'relatar' | 'perguntas' | 'enviando' | 'analise' | 'erro';

export const paginaRelatar: Pagina = (main) => {
  document.title = 'Relatar incidente · dCyberMatrix';
  const estado: Estado = { relato: '', consentimento: false, respostas: {} };
  let fase: Fase = 'relatar';
  let andamento: Andamento | null = null;
  let protocolo = '';
  let erro = '';
  let timer: number | undefined;
  let ativo = true;

  const perguntasValidas = () => validasPara(estado);

  // ---------- etapa 1: relatar ----------

  function telaRelatar(): string {
    const botoes = (lista: Opcao[], grupo: string, atual?: string) =>
      lista.map((o) => `<button class="opt" type="button" aria-pressed="${o.valor === atual}" data-${grupo}="${esc(o.valor)}">${esc(o.rotulo)}</button>`).join('');
    return `${etapas('relatar')}${cabecalho('Chat', T.relatar.titulo, T.relatar.subtitulo)}
<div class="grid split">
  <form class="card" data-relato novalidate>
    <fieldset class="pilha" style="border: 0; margin: 0; padding: 0; gap: var(--e-2)">
      <legend class="dc-campo__rotulo" style="padding: 0; margin-bottom: var(--e-2)">${esc(T.relatar.rotulo_perfil)}</legend>
      <div class="escolhas">${botoes(PERFIS, 'perfil', estado.perfil)}</div>
    </fieldset>
    <fieldset class="pilha" style="border: 0; margin: 0; padding: 0; gap: var(--e-2)">
      <legend class="dc-campo__rotulo" style="padding: 0; margin-bottom: var(--e-2)">${esc(T.relatar.rotulo_tipo)}</legend>
      <div class="escolhas">${botoes(TIPOS, 'tipo', estado.tipo_relato)}</div>
    </fieldset>
    <div class="dc-campo">
      <label class="dc-campo__rotulo" for="relato">${esc(T.relatar.rotulo_relato)}</label>
      <textarea class="dc-entrada" id="relato" maxlength="${MAX_RELATO}" rows="7" aria-describedby="relato-ajuda">${esc(estado.relato)}</textarea>
      <p class="dc-campo__ajuda" id="relato-ajuda">${esc(T.relatar.ajuda_relato)} ${preencher(esc(T.relatar.contador), { atual: `<span data-contador>${estado.relato.length}</span>`, maximo: MAX_RELATO })}</p>
    </div>
    <label class="dc-marcar"><input type="checkbox" id="consentimento"${estado.consentimento ? ' checked' : ''}><span>${esc(CONSENT.rotulo_caixa)}</span></label>
    <details class="dc-legenda"><summary>${esc(CONSENT.rotulo_ler)}</summary><div class="pilha" style="gap: var(--e-2); margin-top: var(--e-2)"><p><b>${esc(CONSENT.titulo)}</b></p>${SECOES_CONSENTIMENTO.map((s) => `<p><b>${esc(s.titulo)}.</b> ${esc(s.texto)}</p>`).join('')}</div></details>
    <p class="dc-campo__erro" role="alert" data-erro hidden></p>
    <div class="dc-linha"><button class="dc-botao" type="submit">${esc(T.relatar.botao)}</button></div>
  </form>
  <div class="pilha">
    ${fluxo.laterais.map((l) => `<div class="card"><h3>${esc(l.titulo)}</h3><p class="dc-legenda">${esc(l.texto)}</p></div>`).join('')}
    <div class="card"><h3>${esc(limites.titulo)}</h3><p class="dc-legenda">${esc(limites.resumo_curto)}</p></div>
  </div>
</div>`;
  }

  function validarRelato(): string | null {
    if (!estado.perfil) return fluxo.validacao.sem_perfil;
    if (!estado.tipo_relato) return fluxo.validacao.sem_tipo;
    if (estado.relato.trim().length < MIN_RELATO) return preencher(fluxo.validacao.relato_curto, { minimo: MIN_RELATO });
    if (!estado.consentimento) return fluxo.validacao.sem_consentimento;
    return null;
  }

  // ---------- etapa 2: perguntas rápidas ----------

  function telaPerguntas(): string {
    const lista = perguntasValidas();
    const respondidas = lista.filter((p) => estado.respostas[p.chave] !== undefined).length;
    const blocos = lista
      .map(
        (p, i) => `<fieldset class="pilha" style="border: 0; margin: 0; padding: 0; gap: var(--e-2)">
  <legend style="padding: 0; margin-bottom: var(--e-2)"><b>${i + 1}. ${esc(p.texto)}</b>${p.legenda ? `<span class="dc-legenda" style="display: block">${esc(p.legenda)}</span>` : ''}</legend>
  <div class="escolhas">${p.opcoes
    .map((o) => `<button class="opt" type="button" aria-pressed="${estado.respostas[p.chave] === o.valor}" data-chave="${p.chave}" data-valor="${esc(o.valor)}">${esc(o.rotulo)}</button>`)
    .join('')}</div>
</fieldset>`,
      )
      .join('');
    const titulo = lista.length === 0 ? T.perguntas.titulo_nenhuma : lista.length === 1 ? T.perguntas.titulo_uma : preencher(T.perguntas.titulo_varias, { total: lista.length });
    return `${etapas('perguntas')}${cabecalho('Chat', titulo, T.perguntas.subtitulo)}
<div class="card estreito">
  ${
    lista.length
      ? `<div class="dc-linha dc-linha--entre dc-legenda dc-pequeno"><span>${esc(preencher(T.perguntas.progresso, { respondidas, total: lista.length }))}</span></div>${barra(lista.length ? (respondidas / lista.length) * 100 : 100)}${blocos}`
      : `<p>${esc(T.perguntas.sem_perguntas)}</p>`
  }
  <div class="dc-linha dc-linha--entre">
    <button class="dc-botao dc-botao--secundario" type="button" data-voltar>${esc(T.perguntas.botao_voltar)}</button>
    <button class="dc-botao" type="button" data-enviar${respondidas < lista.length ? ' disabled' : ''}>${esc(T.perguntas.botao_enviar)}</button>
  </div>
  <p class="dc-legenda">${esc(T.perguntas.aviso_envio)}</p>
</div>`;
  }

  // ---------- etapa 3: análise ----------

  function telaAnalise(): string {
    const est = andamento?.estado;
    const concluido = est === 'concluido' && !!andamento?.resumo;
    const etapasPipe: [string, 'feito' | 'agora' | '', string][] = [
      [ETAPA.recebido, protocolo ? 'feito' : 'agora', protocolo ? EA.concluida : EA.enviando],
      [
        ETAPA.fila,
        !protocolo ? '' : est === 'na_fila' || !est ? 'agora' : 'feito',
        !protocolo ? '' : est === 'na_fila' || !est ? (andamento?.posicao_fila ? preencher(EA.posicao, { posicao: andamento.posicao_fila }) : EA.aguardando) : EA.concluida,
      ],
      [ETAPA.classificacao, est === 'analisando' ? 'agora' : concluido ? 'feito' : '', est === 'analisando' ? EA.em_andamento : concluido ? EA.concluida : ''],
      [ETAPA.score, concluido ? 'feito' : '', concluido ? EA.concluida : ''],
      [ETAPA.entrega, concluido ? 'feito' : '', concluido ? EA.concluida : ''],
    ];
    const pipe = `<ol class="pipe">${etapasPipe
      .map(([t, e, rot], i) => `<li${e ? ` data-estado="${e}"` : ''}><span>${e === 'feito' ? ICONE_OK : i + 1}</span>${esc(t)}<em>${esc(rot)}</em></li>`)
      .join('')}</ol>`;
    const p = encodeURIComponent(protocolo);
    return `${etapas('analise', concluido ? protocolo : '')}${cabecalho('Chat', concluido ? TA.titulo_concluida : TA.titulo_andamento, TA.subtitulo)}
<div class="grid split">
  <div class="card" aria-live="polite">
    ${pipe}
    <p class="dc-legenda">${esc(concluido ? preencher(TA.concluida_em, { hora: hora(andamento!.atualizado_em) }) : TA.aguarde)}</p>
    ${concluido ? resumo(andamento!) : ''}
  </div>
  <div class="pilha">
    ${
      protocolo
        ? `<div class="card"><div class="dc-protocolo"><span class="dc-sobretitulo">${esc(TA.protocolo_rotulo)}</span><span class="dc-protocolo__numero">${esc(protocolo)}</span><span class="dc-legenda">${esc(TA.protocolo_ajuda)}</span></div></div>`
        : ''
    }
    ${
      concluido
        ? `<div class="card"><h3>${esc(TA.proximos_passos)}</h3><div class="dc-linha"><a class="dc-botao" href="/caso/${p}">${esc(TA.botao_cartao)}</a><a class="dc-botao dc-botao--secundario" href="/acompanhar/${p}">${esc(TA.botao_acompanhar)}</a></div></div>`
        : ''
    }
  </div>
</div>`;
  }

  function resumo(a: Andamento): string {
    const r = a.resumo!;
    let seloHtml: string;
    let frase: string;
    if (r.estado_cartao === 'inconclusivo') {
      seloHtml = seloInconclusivo();
      frase = esc(resumos.estados.inconclusivo.frase);
    } else if (r.estado_cartao === 'sem_ameaca') {
      seloHtml = seloSemAmeaca();
      frase = esc(resumos.estados.sem_ameaca.frase);
    } else {
      seloHtml = r.faixa ? selo(r.faixa, `${FAIXAS[r.faixa].nome} · ${r.score}`) : '';
      frase = preencher(esc(resumos.estados.classificado.frase), { titulo: `<b>${esc(r.titulo)}</b>` });
    }
    const aviso = r.faixa ? FAIXAS[r.faixa].aviso : 'neutro';
    return `<div class="pilha" style="gap: var(--e-3); padding-top: var(--e-3); border-top: var(--borda-grossa) solid var(--cor-texto)">
  <div class="titulo-linha"><h2 id="resumo-titulo" tabindex="-1">${esc(resumos.titulo)}</h2>${seloHtml}</div>
  <p>${frase}</p>
  ${r.faca_agora ? `<div class="dc-aviso dc-aviso--${aviso}"><p class="dc-aviso__titulo">${esc(resumos.rotulo_faca_agora)}</p><p>${esc(r.faca_agora.texto)}</p></div>` : ''}
</div>`;
  }

  // ---------- desenho ----------

  function desenhar(focar = true): void {
    if (fase === 'relatar') main.innerHTML = telaRelatar();
    else if (fase === 'perguntas') main.innerHTML = telaPerguntas();
    else if (fase === 'erro') {
      main.innerHTML = `${etapas('analise')}${cabecalho('Chat', T.erro.titulo)}<div class="dc-aviso dc-aviso--neutro estreito" role="alert"><p>${esc(erro)}</p><div class="dc-linha"><button class="dc-botao" type="button" data-tentar>${esc(T.erro.botao_tentar)}</button><button class="dc-botao dc-botao--secundario" type="button" data-voltar-perguntas>${esc(T.erro.botao_voltar)}</button></div></div>`;
    } else main.innerHTML = telaAnalise();
    if (focar) {
      const alvo = main.querySelector<HTMLElement>('#resumo-titulo') ?? main.querySelector<HTMLElement>('h1');
      alvo?.focus({ preventScroll: true });
      document.getElementById('conteudo')?.scrollTo({ top: 0 });
    }
  }

  function mostrarErro(texto: string): void {
    const p = main.querySelector<HTMLElement>('[data-erro]');
    if (!p) return;
    p.textContent = ` ${texto}`;
    p.hidden = false;
  }

  async function enviar(): Promise<void> {
    fase = 'enviando';
    protocolo = '';
    andamento = null;
    desenhar();
    const respostas: RespostasGuiadas = {};
    for (const p of perguntasValidas()) if (estado.respostas[p.chave] !== undefined) Object.assign(respostas, { [p.chave]: estado.respostas[p.chave] });
    const caso: NovoCaso = {
      consentimento: { aceito: true, versao_texto: VERSAO_CONSENTIMENTO },
      perfil: estado.perfil!,
      tipo_relato: estado.tipo_relato!,
      relato: estado.relato.trim(),
      respostas,
      avaliacao: estado.perfil === 'empresa' ? avaliacaoLembrada() : null,
    };
    try {
      const criado = await (await api()).criarCaso(caso);
      if (!ativo) return;
      protocolo = criado.protocolo;
      lembrarProtocolo(protocolo);
      fase = 'analise';
      desenhar(false);
      acompanhar();
    } catch (e) {
      if (!ativo) return;
      erro =
        e instanceof ErroDaApi && e.codigo === 'limite_excedido'
          ? T.erro.limite_excedido
          : e instanceof Error && e.message
            ? e.message
            : T.erro.inesperado;
      fase = 'erro';
      desenhar();
    }
  }

  function acompanhar(): void {
    const consultar = async () => {
      try {
        andamento = await (await api()).andamento(protocolo);
      } catch {
        /* falha de rede momentânea: tenta de novo no próximo ciclo */
      }
      if (!ativo) return;
      if (andamento?.estado === 'concluido' && andamento.resumo) {
        desenhar(true);
        return;
      }
      desenhar(false);
      timer = window.setTimeout(consultar, INTERVALO_MS);
    };
    timer = window.setTimeout(consultar, INTERVALO_MS);
  }

  // ---------- eventos ----------

  main.addEventListener('click', (ev) => {
    const alvo = ev.target as Element;
    const perfil = alvo.closest<HTMLElement>('[data-perfil]');
    const tipoBotao = alvo.closest<HTMLElement>('[data-tipo]');
    if (perfil || tipoBotao) {
      if (perfil) estado.perfil = perfil.dataset.perfil as Perfil;
      if (tipoBotao) estado.tipo_relato = tipoBotao.dataset.tipo as TipoRelato;
      const grupo = (perfil ?? tipoBotao)!.parentElement!;
      grupo.querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-pressed', String(b === (perfil ?? tipoBotao))));
      return;
    }
    const resp = alvo.closest<HTMLElement>('[data-chave]');
    if (resp) {
      const chave = resp.dataset.chave as keyof RespostasGuiadas;
      Object.assign(estado.respostas, { [chave]: resp.dataset.valor });
      limparRespostasInvalidas(estado);
      desenhar(false);
      main.querySelector<HTMLElement>(`[data-chave="${chave}"][data-valor="${CSS.escape(resp.dataset.valor!)}"]`)?.focus();
      return;
    }
    if (alvo.closest('[data-voltar]')) {
      fase = 'relatar';
      desenhar();
      return;
    }
    if (alvo.closest('[data-enviar]') || alvo.closest('[data-tentar]')) {
      void enviar();
      return;
    }
    if (alvo.closest('[data-voltar-perguntas]')) {
      fase = 'perguntas';
      desenhar();
    }
  });

  main.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t instanceof HTMLTextAreaElement) {
      estado.relato = t.value;
      const c = main.querySelector('[data-contador]');
      if (c) c.textContent = String(t.value.length);
    }
  });

  main.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t instanceof HTMLInputElement && t.id === 'consentimento') estado.consentimento = t.checked;
  });

  main.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const problema = validarRelato();
    if (problema) {
      mostrarErro(problema);
      return;
    }
    fase = 'perguntas';
    desenhar();
  });

  desenhar(false);

  return () => {
    ativo = false;
    clearTimeout(timer);
  };
};
