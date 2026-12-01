// Cartão do Incidente (design/telas/incidente.html), por protocolo: GET /casos/{protocolo}/cartao.
import { api, ErroDaApi } from '../api/cliente';
import type { Acao, Cartao, HorizonteId } from '../api/tipos';
import type { Pagina } from '../rotas';
import { dataHora, decimal, diaHora, esc, FAIXAS, HORIZONTES, lembrarProtocolo, quando, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const INTERVALO_MS = 3000;

const MOTIVO_M: Record<string, string> = {
  sem_formulario: 'a empresa ainda não respondeu o formulário de maturidade',
  pessoa_fisica: 'para pessoa física o ajuste é sempre 1,00',
  vencido: 'o formulário de maturidade tem mais de 180 dias',
  cobertura_insuficiente: 'o formulário de maturidade tem menos de 80% das perguntas respondidas',
  calculado: 'calculado a partir do formulário de maturidade da empresa',
};

const PISOS: Record<string, string> = {
  perda_financeira_em_andamento: 'Perda financeira em andamento garante no mínimo 60.',
  ransomware_ativo: 'Ransomware ativo garante no mínimo 80.',
  vazamento_sensivel_confirmado: 'Vazamento de dados sensíveis confirmado garante no mínimo 70.',
};

function prazo(h: HorizonteId, prazoAte: string | null, agora = false, quandoTexto?: string): string {
  const def = HORIZONTES[h];
  const q = quandoTexto ?? (prazoAte ? `até ${diaHora(prazoAte)}` : 'sem data fixa');
  return `<div class="dc-prazo${agora ? ' dc-prazo--agora' : ''}"><span class="dc-prazo__rotulo">${def.rotulo}</span><span class="dc-prazo__valor">${def.valor}<small>${def.unidade}</small></span><span class="dc-prazo__quando">${esc(q)}</span></div>`;
}

/** Tira a marca "[verificar]" do texto e devolve se ela existia. */
function semVerificar(texto: string | null): string {
  return (texto ?? '').replace(/\s*\[verificar\]/g, '').trim();
}

function acao(a: Acao): string {
  const meta: string[] = [];
  if (a.quem_executa) meta.push(`<span><b>Quem:</b> ${esc(a.quem_executa)}</span>`);
  if (a.como_verificar) meta.push(`<span><b>Pronto quando:</b> ${esc(a.como_verificar)}</span>`);
  if (a.verificar) meta.push('<span class="dc-etiqueta dc-etiqueta--conferir">Prazo ou norma a conferir</span>');
  if (a.feita) meta.push(`<span><b>Feita</b>${a.feita_em ? ` em ${esc(diaHora(a.feita_em))}` : ''}</span>`);
  meta.push(`<span class="dc-mono">${esc(a.catalogo_id)}</span>`);
  return `<li class="dc-acao">
  <p class="dc-acao__texto">${esc(a.texto)}</p>
  ${a.porque ? `<p class="dc-acao__porque">${esc(semVerificar(a.porque))}</p>` : ''}
  <p class="dc-acao__meta">${meta.join('')}</p>
</li>`;
}

function cabecalho(c: Cartao): string {
  const linhas = [`<dt>Aberto em</dt><dd class="dc-num">${esc(dataHora(c.criado_em))}</dd>`];
  if (c.classificacao) {
    const tipo = c.classificacao.tipo ? ` (${esc(c.classificacao.tipo.toLowerCase())})` : '';
    linhas.push(`<dt>Tipo de ameaça</dt><dd>${esc(c.classificacao.familia.codigo)} · ${esc(c.classificacao.familia.nome)}${tipo}</dd>`);
    linhas.push(`<dt>Estágio</dt><dd>${esc(c.classificacao.estagio.codigo)} · ${esc(c.classificacao.estagio.nome)}</dd>`);
  }
  const limiar = decimal(c.deteccao.limiar);
  linhas.push(
    `<dt>Detecção</dt><dd>${c.deteccao.acima_do_limiar ? 'Acima' : 'Abaixo'} do limiar de confiança (${esc(limiar)}${c.deteccao.limiar_provisorio ? ', provisório' : ''}). A confiança decide se o caso segue; ela não entra no score.</dd>`,
  );
  const motivos = c.classificacao?.motivos.map((m) => m.texto) ?? c.deteccao.motivos;
  return `
<div class="dc-pilha">
  <p class="dc-sobretitulo">Cartão do incidente · <span class="dc-mono">${esc(c.protocolo)}</span></p>
  <h1 class="dc-titulo-pagina">${esc(c.titulo)}</h1>
  <dl class="dc-dados">${linhas.join('')}</dl>
  ${
    motivos.length
      ? `<details><summary class="dc-legenda">Por que chegamos a isso</summary><ul class="dc-legenda dc-leitura" style="padding-left: var(--e-5)">${motivos.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></details>`
      : ''
  }
</div>`;
}

function facaAgora(c: Cartao): string {
  if (!c.faca_agora) return '';
  const acoes = c.plano.flatMap((h) => h.acoes);
  const a = acoes.find((x) => x.catalogo_id === c.faca_agora!.catalogo_id);
  if (!a) return '';
  const aviso = c.score ? FAIXAS[c.score.faixa.id].aviso : 'neutro';
  const nao = c.nao_faca[0];
  return `
<section class="dc-aviso dc-aviso--${aviso}" aria-labelledby="agora-titulo" style="gap: var(--e-4)">
  <div class="dc-linha dc-linha--entre" style="align-items: flex-start">
    <h2 class="dc-aviso__titulo" id="agora-titulo" style="font-size: var(--t-lg); font-family: var(--fonte-titulo)">Faça agora</h2>
    <div class="dc-prazo dc-prazo--agora" style="align-items: flex-end; text-align: right">
      <span class="dc-prazo__rotulo">${HORIZONTES[c.faca_agora.horizonte].rotulo}</span>
      <span class="dc-prazo__valor">${HORIZONTES[c.faca_agora.horizonte].valor}<small>${HORIZONTES[c.faca_agora.horizonte].unidade}</small></span>
      ${c.faca_agora.prazo_ate ? `<span class="dc-prazo__quando">até ${esc(quando(c.faca_agora.prazo_ate))}</span>` : ''}
    </div>
  </div>
  <p style="font-size: var(--t-md); font-weight: var(--peso-forte)">${esc(a.texto)}</p>
  ${a.porque ? `<p>${esc(semVerificar(a.porque))}</p>` : ''}
  ${nao ? `<p class="dc-legenda" style="color: var(--cor-texto)"><b>Não:</b> ${esc(nao.texto)} <a href="#nao-faca">Ver tudo o que evitar</a></p>` : ''}
</section>`;
}

function blocoScore(c: Cartao): string {
  if (c.estado === 'inconclusivo' || !c.score) {
    return `
<section class="dc-score" aria-labelledby="score-titulo">
  <h2 class="dc-sobretitulo" id="score-titulo">Score de risco</h2>
  <div class="dc-score__topo"><div class="dc-score__faixa">${seloInconclusivo('Inconclusivo: sem score')}</div></div>
  <p class="dc-legenda">Sem uma classificação segura não calculamos o score. Siga as ações seguras ao lado e responda a pergunta abaixo, se puder.</p>
</section>`;
  }
  const s = c.score;
  if (c.estado === 'sem_ameaca') {
    // Decisão provisória (dúvida 3 de docs/progresso-conteudo.md): rótulo em destaque, número em texto secundário.
    return `
<section class="dc-score" aria-labelledby="score-titulo">
  <h2 class="dc-sobretitulo" id="score-titulo">Score de risco</h2>
  <div class="dc-score__topo"><div class="dc-score__faixa">${seloSemAmeaca()}</div></div>
  <p class="dc-legenda">Score ${s.valor} de 100 (teto de 15 para casos sem ameaça). Confira as orientações por segurança.</p>
</section>`;
  }
  const f = FAIXAS[s.faixa.id];
  return `
<section class="dc-score" aria-labelledby="score-titulo">
  <h2 class="dc-sobretitulo" id="score-titulo">Score de risco</h2>
  <div class="dc-score__topo">
    <p class="dc-score__numero" aria-label="${s.valor} de 100">${s.valor}<span class="dc-score__de"> /100</span></p>
    <div class="dc-score__faixa">${selo(s.faixa.id, f.nome, true)}</div>
  </div>
  <div class="dc-escala" aria-hidden="true" style="--valor: ${s.valor}">
    <div class="dc-escala__faixas"><span class="f-baixo"></span><span class="f-moderado"></span><span class="f-alto"></span><span class="f-critico"></span></div>
    <div class="dc-escala__marcador"><span>${s.valor}</span></div>
    <div class="dc-escala__marcas"><span style="left:0">0</span><span style="left:30%">30</span><span style="left:55%">55</span><span style="left:80%">80</span><span style="left:100%">100</span></div>
  </div>
  <p class="dc-legenda">${esc(f.faixaTexto)} O número mede a gravidade para ${c.perfil === 'empresa' ? 'a sua empresa' : 'você'}; ele não é a chance de ser golpe. <a href="#por-que">Por que ${s.valor}</a></p>
</section>`;
}

function porQue(c: Cartao): string {
  const s = c.score;
  if (!s || c.estado !== 'classificado') return '';
  const linhas = s.fatores
    .map(
      (f) => `<tr><th scope="row">${esc(f.nome)}</th><td data-rotulo="Nível"><span><span class="dc-nivel" data-nivel="${f.nivel}" aria-hidden="true"><i></i><i></i><i></i><i></i></span> ${f.nivel} de 4</span></td><td data-rotulo="O que pesou">${esc(f.o_que_pesou ?? '—')}</td><td class="dc-n" data-rotulo="Peso">${esc(decimal(f.peso))}</td><td class="dc-n" data-rotulo="Pontos">${esc(decimal(f.pontos))}</td></tr>`,
    )
    .join('');
  const soma = s.fatores.map((f) => decimal(f.pontos).replace(/,0$/, '')).join(' + ');
  const notas = [`Pontos = nível × peso × 25. Soma: ${soma} = ${decimal(s.bruto)}.`];
  const motivoM = MOTIVO_M[s.M_origem.motivo] ?? s.M_origem.motivo;
  notas.push(
    `Ajuste de maturidade (M) = ${decimal(s.M)}: ${motivoM}.${s.M_origem.motivo === 'sem_formulario' ? ' <a href="/maturidade">Responder agora</a> pode mudar o número de casos futuros.' : ''}`,
  );
  for (const p of s.pisos_acionados) if (PISOS[p]) notas.push(`${PISOS[p]}${s.piso_efetivo ? ' O piso foi aplicado.' : ' Aqui o cálculo já deu mais que isso.'}`);
  if (s.teto_familia_aplicado) notas.push('O teto da família foi aplicado.');
  if (s.limite_aplicado) notas.push('O resultado foi limitado a 100.');
  return `
<section class="dc-pilha" aria-labelledby="por-que">
  <h2 class="dc-titulo-secao" id="por-que">Por que ${s.valor}</h2>
  <p class="dc-leitura">Cinco fatores, cada um de 0 a 4, com pesos fixos. A conta é a mesma para todos os casos e não é decidida por um modelo.</p>
  <div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Fatores do score">
    <table class="dc-tabela dc-tabela--empilha">
      <thead><tr><th scope="col">Fator</th><th scope="col">Nível</th><th scope="col">O que pesou</th><th scope="col" class="dc-n">Peso</th><th scope="col" class="dc-n">Pontos</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><th scope="row" colspan="4">Score (soma × ajuste de maturidade ${esc(decimal(s.M))})</th><td class="dc-n">${s.valor}</td></tr></tfoot>
    </table>
  </div>
  <ul class="dc-legenda dc-leitura" style="display: flex; flex-direction: column; gap: var(--e-1)">${notas.map((n) => `<li>${n}</li>`).join('')}</ul>
</section>`;
}

function abstencao(c: Cartao): string {
  if (!c.abstencao) return '';
  const a = c.abstencao;
  return `
<section class="dc-pilha" aria-labelledby="duvida-titulo">
  <h2 class="dc-titulo-secao" id="duvida-titulo">Por que não deu para concluir</h2>
  <ul class="dc-leitura" style="padding-left: var(--e-5)">${a.condicoes.map((x) => `<li>${esc(x.descricao)}</li>`).join('')}</ul>
  ${
    a.hipoteses.length
      ? `<div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Hipóteses"><table class="dc-tabela dc-tabela--empilha"><thead><tr><th scope="col">Hipótese</th><th scope="col">Tipo</th></tr></thead><tbody>${a.hipoteses
          .map((h) => `<tr><th scope="row">${esc(h.descricao)}</th><td data-rotulo="Tipo">${esc(h.familia.codigo)} · ${esc(h.familia.nome)}</td></tr>`)
          .join('')}</tbody></table></div>`
      : ''
  }
  ${a.pergunta ? `<div class="dc-aviso dc-aviso--info"><p class="dc-aviso__titulo">Para esclarecer</p><p>${esc(a.pergunta)}</p><p class="dc-legenda" style="color: var(--cor-texto)">Se souber responder, faça um novo relato incluindo essa informação.</p></div>` : ''}
</section>`;
}

function plano(c: Cartao): string {
  const horizontes = c.plano.map(
    (h, i) => `<div class="dc-horizonte">${prazo(h.horizonte, h.prazo_ate, i === 0)}<ol class="dc-acoes">${h.acoes.map(acao).join('')}</ol></div>`,
  );
  if (c.prevencao.length) {
    horizontes.push(
      `<div class="dc-horizonte">${prazo('prevencao', null)}<ol class="dc-acoes">${c.prevencao
        .map((p) => `<li class="dc-acao"><p class="dc-acao__texto">${esc(p.texto)}</p><p class="dc-acao__meta"><span class="dc-mono">${esc(p.catalogo_id)}</span></p></li>`)
        .join('')}</ol></div>`,
    );
  }
  return `
<section class="dc-pilha" aria-labelledby="plano-titulo">
  <h2 class="dc-titulo-secao" id="plano-titulo">O que fazer, por prazo</h2>
  <p class="dc-leitura">Os prazos contam a partir da abertura do caso (${esc(diaHora(c.criado_em))}). Marque o que já fez na página de <a href="/acompanhar/${encodeURIComponent(c.protocolo)}">acompanhamento</a>.</p>
  <div class="dc-horizontes">${horizontes.join('')}</div>
</section>`;
}

function naoFacaENormas(c: Cartao): string {
  const normas = c.enquadramento
    .map(
      (n) => `<div class="dc-norma"><div class="dc-linha"><p class="dc-norma__nome">${esc(n.titulo)}</p>${
        n.situacao === 'aplica_se' ? '<span class="dc-etiqueta">Pode se aplicar</span>' : '<span class="dc-etiqueta dc-etiqueta--conferir">A conferir na norma</span>'
      }</div></div>`,
    )
    .join('');
  return `
<div class="dc-grade dc-grade--metade">
  <section class="dc-pilha" aria-labelledby="nao-faca">
    <h2 class="dc-titulo-secao" id="nao-faca">Não faça</h2>
    <ul class="dc-nao-faca">${c.nao_faca.map((n) => `<li>${esc(n.texto)}</li>`).join('')}</ul>
  </section>
  <section class="dc-pilha" aria-labelledby="leis-titulo">
    <h2 class="dc-titulo-secao" id="leis-titulo">Possível enquadramento legal</h2>
    ${
      normas
        ? `<p class="dc-legenda">Possibilidades, não parecer jurídico. Itens marcados "a conferir" ainda não foram confirmados no texto da norma.</p>${normas}`
        : '<p class="dc-legenda">Sem enquadramento enquanto o tipo de problema não for confirmado.</p>'
    }
  </section>
</div>`;
}

function encaminhamentos(c: Cartao): string {
  if (!c.encaminhamentos.length) return '';
  return `
<section class="dc-pilha" aria-labelledby="canais">
  <h2 class="dc-titulo-secao" id="canais">Quando procurar outros canais</h2>
  <div class="dc-tabela-rolagem" tabindex="0" role="region" aria-label="Encaminhamentos">
    <table class="dc-tabela dc-tabela--empilha">
      <thead><tr><th scope="col">Situação</th><th scope="col">Onde</th><th scope="col">Observação</th></tr></thead>
      <tbody>${c.encaminhamentos
        .map(
          (e) =>
            `<tr><th scope="row">${esc(e.situacao)}</th><td data-rotulo="Onde">${esc(e.destino)}</td><td data-rotulo="Observação"><span>${
              e.verificar ? '<span class="dc-etiqueta dc-etiqueta--conferir">A conferir</span> ' : ''
            }${esc(semVerificar(e.observacao) || '—')}</span></td></tr>`,
        )
        .join('')}</tbody>
    </table>
  </div>
</section>`;
}

function rodape(c: Cartao): string {
  const fonte = [
    c.playbook ? `playbook ${esc(c.playbook.id)} (${esc(c.playbook.nome)})` : 'ações gerais',
    c.modelo ? `classificação: ${esc(c.modelo.nome)} ${esc(c.modelo.versao)}, modo ${esc(c.modelo.modo)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `
<div class="dc-grade dc-grade--lateral">
  <div class="dc-limites">
    <p class="dc-limites__titulo">O que esta ferramenta não faz</p>
    <ul>${c.limites.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
  </div>
  <div class="dc-pilha nao-imprimir">
    <a class="dc-botao" href="/acompanhar/${encodeURIComponent(c.protocolo)}">Marcar o que já fiz</a>
    <button class="dc-botao dc-botao--secundario" type="button" data-imprimir>Imprimir ou salvar em PDF</button>
    <p class="dc-legenda">Conteúdo: ${fonte}.</p>
  </div>
</div>`;
}

export function htmlCartao(c: Cartao): string {
  return `
<div class="dc-pilha dc-pilha--secoes topo">
  ${cabecalho(c)}
  <div class="dc-grade dc-grade--lateral">${facaAgora(c)}${blocoScore(c)}</div>
  ${abstencao(c)}
  ${porQue(c)}
  ${plano(c)}
  ${naoFacaENormas(c)}
  ${encaminhamentos(c)}
  ${rodape(c)}
</div>`;
}

export const paginaIncidente: Pagina = (main, { protocolo }) => {
  document.title = 'Cartão do incidente · dCyberMatrix';
  let ativo = true;
  let timer: number | undefined;
  main.innerHTML = '<p class="carregando topo" role="status">Carregando o cartão…</p>';

  const carregar = async () => {
    try {
      const c = await (await api()).cartao(protocolo);
      if (!ativo) return;
      lembrarProtocolo(c.protocolo);
      document.title = `${c.titulo} · dCyberMatrix`;
      main.innerHTML = htmlCartao(c);
    } catch (e) {
      if (!ativo) return;
      if (e instanceof ErroDaApi && e.codigo === 'em_analise') {
        main.innerHTML = `<div class="dc-pilha topo" role="status"><p class="dc-sobretitulo">Cartão do incidente · <span class="dc-mono">${esc(protocolo)}</span></p><h1 class="dc-titulo-pagina">Ainda analisando</h1><p class="dc-lead">Pode levar até 2 minutos. Esta página se atualiza sozinha.</p></div>`;
        timer = window.setTimeout(carregar, INTERVALO_MS);
        return;
      }
      const naoAchou = e instanceof ErroDaApi && e.codigo === 'nao_encontrado';
      main.innerHTML = `<div class="dc-pilha topo"><p class="dc-sobretitulo">Cartão do incidente</p><h1 class="dc-titulo-pagina">${naoAchou ? 'Protocolo não encontrado' : 'Não foi possível abrir o cartão'}</h1><p class="dc-lead">${
        naoAchou ? 'Confira o número: ele está no fim da conversa e tem o formato DCM-2026-XXXX-XXXX.' : esc(e instanceof Error ? e.message : '')
      }</p><div class="dc-linha"><a class="dc-botao" href="/acompanhar">Digitar o protocolo de novo</a></div></div>`;
    }
  };

  const aoClicar = (ev: MouseEvent) => {
    if ((ev.target as Element).closest('[data-imprimir]')) window.print();
  };
  main.addEventListener('click', aoClicar);
  void carregar();

  return () => {
    ativo = false;
    clearTimeout(timer);
  };
};
