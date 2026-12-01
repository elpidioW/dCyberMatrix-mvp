// Cartão do Incidente, como a tela "cartão" do protótipo: primeiro o que fazer, ao lado do score;
// depois o porquê, os fundamentos legais e o resto do plano por prazo. GET /casos/{protocolo}/cartao.
import { api, ErroDaApi } from '../api/cliente';
import type { Acao, Cartao, HorizontePlano } from '../api/tipos';
import type { Pagina } from '../rotas';
import { barra, cabecalho, etapas, nomeFaixa } from '../ui';
import { dataHora, decimal, diaHora, esc, FAIXAS, HORIZONTES, lembrarProtocolo, quando, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const INTERVALO_MS = 3000;

const MOTIVO_M: Record<string, string> = {
  sem_formulario: 'a empresa ainda não respondeu o diagnóstico do Assess',
  pessoa_fisica: 'para pessoa física o ajuste é sempre 1,00',
  vencido: 'o diagnóstico do Assess tem mais de 180 dias',
  cobertura_insuficiente: 'o diagnóstico do Assess tem menos de 80% das perguntas respondidas',
  calculado: 'calculado a partir do diagnóstico do Assess',
};

const PISOS: Record<string, string> = {
  perda_financeira_em_andamento: 'Perda financeira em andamento garante no mínimo 60.',
  ransomware_ativo: 'Ransomware ativo garante no mínimo 80.',
  vazamento_sensivel_confirmado: 'Vazamento de dados sensíveis confirmado garante no mínimo 70.',
};

/** Tira a marca "[verificar]" do texto. */
function semVerificar(texto: string | null): string {
  return (texto ?? '').replace(/\s*\[verificar\]/g, '').trim();
}

function prazoTexto(h: HorizontePlano): string {
  const def = HORIZONTES[h.horizonte];
  return `${def.rotulo} ${def.valor} ${def.unidade}${h.prazo_ate ? ` · até ${diaHora(h.prazo_ate)}` : ''}`;
}

function subtitulo(c: Cartao): string {
  const partes = [`<span class="dc-mono">${esc(c.protocolo)}</span>`, `aberto em ${esc(dataHora(c.criado_em))}`];
  if (c.classificacao) {
    const tipo = c.classificacao.tipo ? ` (${esc(c.classificacao.tipo.toLowerCase())})` : '';
    partes.push(`${esc(c.classificacao.familia.codigo)} ${esc(c.classificacao.familia.nome)}${tipo}, estágio ${esc(c.classificacao.estagio.codigo)}`);
  }
  return partes.join(' · ');
}

// ---------- faça agora + score ----------

function facaAgora(c: Cartao): string {
  const primeiro = c.plano[0];
  if (!primeiro) return '';
  const aviso = c.score && c.estado === 'classificado' ? FAIXAS[c.score.faixa.id].aviso : 'neutro';
  const destaque = c.faca_agora?.catalogo_id;
  const itens = primeiro.acoes
    .map(
      (a) =>
        `<li><b>${esc(a.texto)}</b>${a.feita ? ' <span class="pill pill--feito">Feito</span>' : ''}${a.catalogo_id === destaque && !a.feita ? ' <span class="pill pill--tracejada">Primeiro</span>' : ''}${
          a.porque ? `<div class="dc-legenda" style="color: var(--cor-texto)">${esc(semVerificar(a.porque))}</div>` : ''
        }</li>`,
    )
    .join('');
  const prazo = c.faca_agora?.prazo_ate ? `até ${quando(c.faca_agora.prazo_ate)}` : primeiro.prazo_ate ? `até ${quando(primeiro.prazo_ate)}` : '';
  const def = HORIZONTES[primeiro.horizonte];
  const nao = c.nao_faca[0];
  return `<section class="dc-aviso dc-aviso--${aviso} alerta" aria-labelledby="agora-titulo">
  <div class="titulo-linha" style="align-items: flex-start">
    <h2 class="dc-aviso__titulo" id="agora-titulo" style="font-family: var(--fonte-titulo); font-size: 20px; font-weight: 600">Faça agora</h2>
    <span class="dc-prazo-curto" style="--fatia: ${def.fatia}">${esc(def.rotulo.toLowerCase())} ${def.valor} ${def.unidade}${prazo ? `, ${esc(prazo)}` : ''}</span>
  </div>
  <ol>${itens}</ol>
  ${nao ? `<p class="dc-pequeno"><b>Não faça:</b> ${esc(nao.texto)}${c.nao_faca.length > 1 ? ' <a href="#nao-faca">Ver tudo o que evitar</a>' : ''}</p>` : ''}
</section>`;
}

function blocoScore(c: Cartao): string {
  if (c.estado === 'inconclusivo' || !c.score) {
    return `<section class="card" aria-labelledby="score-titulo"><p class="dc-sobretitulo" id="score-titulo">Score de risco</p><div>${seloInconclusivo('Inconclusivo: sem score')}</div><p class="dc-legenda">Sem uma classificação segura não calculamos o score. Siga as ações seguras ao lado e veja abaixo por que não deu para concluir.</p></section>`;
  }
  const s = c.score;
  if (c.estado === 'sem_ameaca') {
    // Decisão provisória (dúvida 3 de docs/progresso-conteudo.md): rótulo em destaque, número em texto secundário.
    return `<section class="card" aria-labelledby="score-titulo"><p class="dc-sobretitulo" id="score-titulo">Score de risco</p><div>${seloSemAmeaca()}</div><p class="dc-legenda">Score ${s.valor} de 100 (teto de 15 para casos sem ameaça). Confira as orientações por segurança.</p></section>`;
  }
  const f = FAIXAS[s.faixa.id];
  const conf = c.deteccao.confianca ? `<span class="pill">Confiança ${esc(decimal(c.deteccao.confianca))}</span>` : '';
  return `<section class="card" aria-labelledby="score-titulo">
  <p class="dc-sobretitulo" id="score-titulo">Score de risco</p>
  <div class="dc-linha dc-linha--entre" style="align-items: flex-end">
    <p class="score-valor" aria-label="${s.valor} de 100">${s.valor}<small> /100</small></p>
    <div class="dc-linha" style="gap: var(--e-2)">${selo(s.faixa.id, f.nome)}${conf}</div>
  </div>
  <div class="dc-escala" aria-hidden="true" style="--valor: ${s.valor}">
    <div class="dc-escala__faixas"><span class="f-baixo"></span><span class="f-moderado"></span><span class="f-alto"></span><span class="f-critico"></span></div>
    <div class="dc-escala__marcador"><span>${s.valor}</span></div>
    <div class="dc-escala__marcas"><span style="left:0">0</span><span style="left:30%">30</span><span style="left:55%">55</span><span style="left:80%">80</span><span style="left:100%">100</span></div>
  </div>
  <p class="dc-legenda">${esc(f.faixaTexto)} O número mede a gravidade para ${c.perfil === 'empresa' ? 'a empresa' : 'você'}, não a chance de ser golpe. <a href="#por-que">Por que ${s.valor}</a></p>
</section>`;
}

// ---------- por quê + fundamentos ----------

function porQue(c: Cartao): string {
  const motivos = c.classificacao?.motivos.map((m) => m.texto) ?? c.deteccao.motivos;
  const s = c.score;
  let fatores = '';
  if (s && c.estado === 'classificado') {
    const tipo = s.faixa.id;
    const linhas = s.fatores
      .map(
        (f) =>
          `<tr><th scope="row"><span>${esc(f.nome)} <span class="dc-legenda dc-pequeno dc-num" style="font-weight: 400">· peso ${esc(decimal(f.peso))}</span>${
            f.o_que_pesou ? `<span class="dc-legenda dc-pequeno" style="display: block; font-weight: 400">${esc(f.o_que_pesou)}</span>` : ''
          }</span></th><td class="so-largo" data-rotulo="Nível" style="width: 28%; padding-top: 0.85em">${barra(f.nivel * 25, tipo)}</td><td data-rotulo="De 0 a 4" class="dc-n">${f.nivel}/4</td><td data-rotulo="Pontos" class="dc-n">${esc(decimal(f.pontos))}</td></tr>`,
      )
      .join('');
    const soma = s.fatores.map((f) => decimal(f.pontos).replace(/,0$/, '')).join(' + ');
    const notas = [`Pontos = nível × peso × 25. Soma: ${soma} = ${decimal(s.bruto)}.`];
    const motivoM = MOTIVO_M[s.M_origem.motivo] ?? s.M_origem.motivo;
    notas.push(
      `Ajuste de maturidade (M) = ${decimal(s.M)}: ${motivoM}.${s.M_origem.motivo === 'sem_formulario' && c.perfil === 'empresa' ? ' <a href="/assess">Fazer o diagnóstico</a> ajusta o número dos próximos casos.' : ''}`,
    );
    for (const p of s.pisos_acionados) if (PISOS[p]) notas.push(`${PISOS[p]}${s.piso_efetivo ? ' O piso foi aplicado.' : ' Aqui o cálculo já deu mais que isso.'}`);
    if (s.teto_familia_aplicado) notas.push('O teto da família foi aplicado.');
    if (s.limite_aplicado) notas.push('O resultado foi limitado a 100.');
    fatores = `<h3 id="por-que">Fatores do score</h3>
<p class="dc-legenda dc-pequeno">Cinco fatores, cada um de 0 a 4, com pesos fixos. A conta é a mesma para todos os casos e não é decidida por um modelo.</p>
<div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Fatores do score"><table class="dc-tabela dc-tabela--empilha"><thead><tr><th scope="col">Fator</th><th scope="col">Nível</th><th scope="col" class="dc-n">0–4</th><th scope="col" class="dc-n">Pontos</th></tr></thead><tbody>${linhas}</tbody><tfoot><tr><th scope="row" colspan="3">Score (soma × M ${esc(decimal(s.M))})</th><td class="dc-n">${s.valor}</td></tr></tfoot></table></div>
<ul class="dc-legenda dc-pequeno" style="display: flex; flex-direction: column; gap: var(--e-1)">${notas.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  }
  return `<section class="card" aria-labelledby="porque-titulo">
  <h2 id="porque-titulo">Por que chegamos a isso</h2>
  ${motivos.length ? `<ul class="pilha" style="gap: var(--e-2)">${motivos.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : '<p class="dc-legenda">Sem motivos registrados.</p>'}
  ${fatores}
</section>`;
}

function fundamentos(c: Cartao): string {
  const normas = c.enquadramento
    .map(
      (n) =>
        `<div class="cite${n.situacao === 'aplica_se' ? '' : ' cite--talvez'}"><div class="dc-linha" style="gap: var(--e-2)"><b>${esc(n.titulo)}</b>${
          n.situacao === 'aplica_se' ? '<span class="pill pill--tracejada">Pode se aplicar</span>' : '<span class="pill pill--tracejada">A conferir na norma</span>'
        }</div></div>`,
    )
    .join('');
  return `<section class="card" aria-labelledby="leis-titulo">
  <h2 id="leis-titulo">Fundamentos legais</h2>
  ${normas || '<p class="dc-legenda">Sem enquadramento enquanto o tipo de problema não for confirmado.</p>'}
  <p class="dc-legenda dc-pequeno">Possíveis enquadramentos, sem valor de parecer jurídico. Itens "a conferir" ainda não foram confirmados no texto da norma.</p>
</section>`;
}

function abstencao(c: Cartao): string {
  if (!c.abstencao) return '';
  const a = c.abstencao;
  return `<section class="card" aria-labelledby="duvida-titulo">
  <h2 id="duvida-titulo">Por que não deu para concluir</h2>
  <ul class="pilha" style="gap: var(--e-2)">${a.condicoes.map((x) => `<li>${esc(x.descricao)}</li>`).join('')}</ul>
  ${
    a.hipoteses.length
      ? `<h3>Hipóteses</h3><div class="lista">${a.hipoteses.map((h) => `<div class="item"><div><b>${esc(h.descricao)}</b></div><span class="pill">${esc(h.familia.codigo)} · ${esc(h.familia.nome)}</span></div>`).join('')}</div>`
      : ''
  }
  ${a.pergunta ? `<div class="nota"><b>Para esclarecer:</b> ${esc(a.pergunta)} Se souber responder, faça um novo relato incluindo essa informação.</div>` : ''}
</section>`;
}

// ---------- resto do plano ----------

function itemAcao(a: Acao): string {
  return `<li>${a.feita ? `<span class="pill pill--feito" style="margin-right: var(--e-1)">Feito</span>` : ''}${esc(a.texto)}${
    a.verificar ? ' <span class="dc-etiqueta dc-etiqueta--conferir">Prazo ou norma a conferir</span>' : ''
  }</li>`;
}

function restoDoPlano(c: Cartao): string {
  const cards = c.plano.slice(1).map(
    (h) =>
      `<div class="card"><span class="dc-sobretitulo">${esc(prazoTexto(h))}</span><h3>${esc(h.nome)}</h3><ul class="pilha dc-pequeno" style="gap: var(--e-2); padding-left: 18px">${h.acoes.map(itemAcao).join('')}</ul></div>`,
  );
  cards.push(
    `<div class="card"><span class="dc-sobretitulo">30 a 90 dias</span><h3>Prevenção</h3>${
      c.prevencao.length
        ? `<ul class="pilha dc-pequeno" style="gap: var(--e-2); padding-left: 18px">${c.prevencao.map((p) => `<li>${esc(p.texto)}</li>`).join('')}</ul>`
        : '<p class="dc-legenda dc-pequeno">Nenhuma ação necessária neste prazo.</p>'
    }${c.perfil === 'empresa' ? '<a class="dc-pequeno" href="/guide">Ver o plano de prevenção da empresa</a>' : ''}</div>`,
  );
  return `<div class="grid g3">${cards.join('')}</div>`;
}

function naoFacaECanais(c: Cartao): string {
  const canais = c.encaminhamentos.length
    ? `<section class="card" aria-labelledby="canais"><h2 id="canais">Quando procurar outros canais</h2><div class="lista">${c.encaminhamentos
        .map(
          (e) =>
            `<div class="item"><div><b>${esc(e.situacao)}</b><div class="dc-legenda dc-pequeno">${esc(e.destino)}${semVerificar(e.observacao) ? ` · ${esc(semVerificar(e.observacao))}` : ''}</div></div>${
              e.verificar ? '<span class="pill pill--tracejada">A conferir</span>' : ''
            }</div>`,
        )
        .join('')}</div></section>`
    : '';
  return `<div class="grid g2">
  <section class="card" aria-labelledby="nao-faca"><h2 id="nao-faca">Não faça</h2><ul class="dc-nao-faca">${c.nao_faca.map((n) => `<li>${esc(n.texto)}</li>`).join('')}</ul></section>
  ${canais}
</div>`;
}

function rodape(c: Cartao): string {
  const fonte = [
    c.playbook ? `playbook ${esc(c.playbook.id)} (${esc(c.playbook.nome)})` : 'ações gerais',
    c.modelo ? `classificação: ${esc(c.modelo.nome)} ${esc(c.modelo.versao)}, modo ${esc(c.modelo.modo)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="grid split">
  <div class="dc-limites"><p class="dc-limites__titulo">O que esta ferramenta não faz</p><ul>${c.limites.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>
  <div class="pilha nao-imprimir">
    <button class="dc-botao dc-botao--secundario" type="button" data-imprimir style="align-self: flex-start">Imprimir ou salvar em PDF</button>
    <p class="dc-legenda dc-pequeno">Conteúdo: ${fonte}.</p>
  </div>
</div>`;
}

export function htmlCartao(c: Cartao): string {
  const p = encodeURIComponent(c.protocolo);
  const ativo = c.progresso.total > 0 && c.progresso.feitas < c.progresso.total;
  const direita = `<a class="dc-botao dc-botao--secundario" href="/incidentes">Ver histórico</a><a class="dc-botao" href="/acompanhar/${p}">Acompanhar ações</a>`;
  return `${ativo ? etapas('cartao', c.protocolo) : ''}${cabecalho('Cartão do Incidente', c.titulo, subtitulo(c), direita)}
<div class="grid split">${facaAgora(c)}${blocoScore(c)}</div>
${abstencao(c)}
<div class="grid g2">${porQue(c)}${fundamentos(c)}</div>
${restoDoPlano(c)}
${naoFacaECanais(c)}
${rodape(c)}`;
}

export const paginaIncidente: Pagina = (main, { protocolo }) => {
  document.title = 'Cartão do Incidente · dCyberMatrix';
  let ativo = true;
  let timer: number | undefined;
  main.innerHTML = '<p class="carregando" role="status">Carregando o cartão…</p>';

  const carregar = async () => {
    try {
      const c = await (await api()).cartao(protocolo);
      if (!ativo) return;
      lembrarProtocolo(c.protocolo);
      document.title = `${c.titulo}${c.score && c.estado === 'classificado' ? ` · ${nomeFaixa(c.score.faixa.id)}` : ''} · dCyberMatrix`;
      main.innerHTML = htmlCartao(c);
    } catch (e) {
      if (!ativo) return;
      if (e instanceof ErroDaApi && e.codigo === 'em_analise') {
        main.innerHTML = `${etapas('analise', protocolo)}${cabecalho('Cartão do Incidente', 'Ainda analisando', `<span class="dc-mono">${esc(protocolo)}</span> · Pode levar até 2 minutos. Esta página se atualiza sozinha.`)}`;
        timer = window.setTimeout(carregar, INTERVALO_MS);
        return;
      }
      const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
      main.innerHTML = `${cabecalho('Cartão do Incidente', naoAchou ? 'Protocolo não encontrado' : 'Não foi possível abrir o cartão', naoAchou ? 'Confira o número: ele está no fim do relato e tem o formato DCM-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : ''))}<div class="dc-linha"><a class="dc-botao" href="/incidentes">Digitar o protocolo de novo</a></div>`;
    }
  };

  main.addEventListener('click', (ev) => {
    if ((ev.target as Element).closest('[data-imprimir]')) window.print();
  });
  void carregar();

  return () => {
    ativo = false;
    clearTimeout(timer);
  };
};
