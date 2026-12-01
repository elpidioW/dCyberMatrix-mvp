// Chat: relatar incidente, como as telas "relatar", "perguntas" e "análise" do protótipo.
// As três etapas ficam nesta página. Ao fim envia o caso (POST /casos), acompanha o andamento a
// cada 3 s e mostra o resumo com o protocolo; o cartão e o acompanhamento têm endereço próprio.
// TODO(brunno): perguntas e textos definitivos virão de conteudo/chatbot/ (demanda de 01–03/12).
import { api, ErroDaApi } from '../api/cliente';
import type { Andamento, NovoCaso, Perfil, RespostasGuiadas, TipoRelato } from '../api/tipos';
import type { Pagina } from '../rotas';
import { cabecalho, etapas, ICONE_OK, barra } from '../ui';
import { avaliacaoLembrada, esc, FAIXAS, hora, lembrarProtocolo, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const VERSAO_CONSENTIMENTO = '1.0.0'; // provisória, até o texto de conteudo/chatbot/
const INTERVALO_MS = 3000;
const MAX_RELATO = 4000;

interface Opcao {
  valor: string;
  rotulo: string;
}

const TIPOS: Opcao[] = [
  { valor: 'pagamento', rotulo: 'Paguei algo que pode ser golpe' },
  { valor: 'mensagem_suspeita', rotulo: 'Recebi uma mensagem ou ligação suspeita' },
  { valor: 'conta_ou_senha', rotulo: 'Invadiram uma conta ou pegaram uma senha' },
  { valor: 'arquivos_ou_computador', rotulo: 'Arquivos travados ou computador estranho' },
  { valor: 'dados_expostos', rotulo: 'Dados de clientes ou da empresa vazaram' },
  { valor: 'site', rotulo: 'O site foi alterado ou saiu do ar' },
  { valor: 'ameaca_ou_extorsao', rotulo: 'Recebi ameaça ou pedido de resgate' },
  { valor: 'outro', rotulo: 'Outra coisa' },
];

const PERFIS: Opcao[] = [
  { valor: 'empresa', rotulo: 'Minha empresa' },
  { valor: 'pessoa_fisica', rotulo: 'Eu, como pessoa física' },
];

const SIM_NAO_NAOSEI: Opcao[] = [
  { valor: 'sim', rotulo: 'Sim' },
  { valor: 'nao', rotulo: 'Não' },
  { valor: 'nao_sei', rotulo: 'Não sei' },
];

interface Estado {
  perfil?: Perfil;
  tipo_relato?: TipoRelato;
  relato: string;
  consentimento: boolean;
  respostas: RespostasGuiadas;
}

interface Pergunta {
  chave: keyof RespostasGuiadas;
  texto: string;
  legenda?: string;
  opcoes: Opcao[];
  vale: (e: Estado) => boolean;
}

const tipo = (e: Estado, ...t: TipoRelato[]) => !!e.tipo_relato && t.includes(e.tipo_relato);

/** Perguntas rápidas: só o que muda a orientação e o relato pode não ter dito. */
const PERGUNTAS: Pergunta[] = [
  {
    chave: 'pagamento_feito',
    texto: 'O pagamento já foi feito?',
    legenda: 'Isso muda a primeira coisa a fazer.',
    opcoes: [
      { valor: 'sim', rotulo: 'Sim, já paguei' },
      { valor: 'nao', rotulo: 'Ainda não' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento'),
  },
  {
    chave: 'quando',
    texto: 'Quando foi o pagamento?',
    legenda: 'Nas primeiras horas o banco ainda pode tentar bloquear o valor.',
    opcoes: [
      { valor: 'menos_de_1h', rotulo: 'Há menos de 1 hora' },
      { valor: 'hoje', rotulo: 'Hoje' },
      { valor: 'ontem', rotulo: 'Ontem' },
      { valor: 'esta_semana', rotulo: 'Nesta semana' },
      { valor: 'mais_antigo', rotulo: 'Há mais tempo' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento') && e.respostas.pagamento_feito === 'sim',
  },
  {
    chave: 'meio_pagamento',
    texto: 'Como foi (ou seria) o pagamento?',
    opcoes: [
      { valor: 'pix', rotulo: 'Pix' },
      { valor: 'boleto', rotulo: 'Boleto' },
      { valor: 'transferencia', rotulo: 'Transferência' },
      { valor: 'cartao', rotulo: 'Cartão' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento'),
  },
  {
    chave: 'pediu_senha_codigo_ou_app',
    texto: 'Alguém pediu senha ou código, ou pediu para instalar algum aplicativo?',
    opcoes: SIM_NAO_NAOSEI,
    vale: (e) => tipo(e, 'pagamento', 'mensagem_suspeita', 'conta_ou_senha', 'arquivos_ou_computador', 'outro'),
  },
  {
    chave: 'canal_de_sempre',
    texto: 'O contato veio do e-mail ou do WhatsApp que vocês já usavam com essa pessoa ou empresa?',
    legenda: 'Se veio do canal de sempre, a conta de alguém pode ter sido invadida.',
    opcoes: [
      { valor: 'sim', rotulo: 'Sim, do canal de sempre' },
      { valor: 'nao', rotulo: 'Não, de um contato novo' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento', 'mensagem_suspeita'),
  },
  {
    chave: 'dados_de_clientes',
    texto: 'Dados de clientes ou de funcionários foram usados ou expostos?',
    opcoes: SIM_NAO_NAOSEI,
    vale: (e) => e.perfil === 'empresa',
  },
];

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

  const perguntasValidas = () => PERGUNTAS.filter((p) => p.vale(estado));

  // ---------- etapa 1: relatar ----------

  function telaRelatar(): string {
    const botoes = (lista: Opcao[], grupo: string, atual?: string) =>
      lista.map((o) => `<button class="opt" type="button" aria-pressed="${o.valor === atual}" data-${grupo}="${esc(o.valor)}">${esc(o.rotulo)}</button>`).join('');
    return `${etapas('relatar')}${cabecalho('Chat', 'O que aconteceu?', 'Conte com as suas palavras. Algumas perguntas rápidas vêm depois, só sobre o que o relato não disser.')}
<div class="grid split">
  <form class="card" data-relato novalidate>
    <fieldset class="pilha" style="border: 0; margin: 0; padding: 0; gap: var(--e-2)">
      <legend class="dc-campo__rotulo" style="padding: 0; margin-bottom: var(--e-2)">Quem foi atingido?</legend>
      <div class="escolhas">${botoes(PERFIS, 'perfil', estado.perfil)}</div>
    </fieldset>
    <fieldset class="pilha" style="border: 0; margin: 0; padding: 0; gap: var(--e-2)">
      <legend class="dc-campo__rotulo" style="padding: 0; margin-bottom: var(--e-2)">O que mais se parece com o que aconteceu?</legend>
      <div class="escolhas">${botoes(TIPOS, 'tipo', estado.tipo_relato)}</div>
    </fieldset>
    <div class="dc-campo">
      <label class="dc-campo__rotulo" for="relato">Relato</label>
      <textarea class="dc-entrada" id="relato" maxlength="${MAX_RELATO}" rows="7" aria-describedby="relato-ajuda">${esc(estado.relato)}</textarea>
      <p class="dc-campo__ajuda" id="relato-ajuda">Quando foi, por onde chegou, o que foi pedido e o que já foi feito. Não escreva senhas nem números de cartão. <span data-contador>${estado.relato.length}</span> de ${MAX_RELATO} caracteres.</p>
    </div>
    <label class="dc-marcar"><input type="checkbox" id="consentimento"${estado.consentimento ? ' checked' : ''}><span>Concordo em guardar este relato com o número do protocolo, para poder voltar depois.</span></label>
    <p class="dc-campo__erro" role="alert" data-erro hidden></p>
    <div class="dc-linha"><button class="dc-botao" type="submit">Continuar</button></div>
  </form>
  <div class="pilha">
    <div class="card"><h3>Sua privacidade</h3><p class="dc-legenda">CPF, CNPJ, telefones, e-mails e números de conta são mascarados antes da análise. O relato fica guardado com o protocolo.</p></div>
    <div class="card"><h3>O que você recebe</h3><p class="dc-legenda">O tipo de ameaça, a gravidade de 0 a 100, as leis que podem se aplicar e o que fazer agora, em 24 e 72 horas e para não se repetir.</p></div>
    <div class="card"><h3>O que a ferramenta não faz</h3><p class="dc-legenda">Orienta; quem executa é você. Não age na sua conta, nunca pede senha, código ou dados bancários, não emite parecer jurídico e não promete recuperar dinheiro.</p></div>
  </div>
</div>`;
  }

  function validarRelato(): string | null {
    if (!estado.perfil) return 'Escolha quem foi atingido.';
    if (!estado.tipo_relato) return 'Escolha o que mais se parece com o que aconteceu.';
    if (estado.relato.trim().length < 10) return 'Conte um pouco mais no relato (pelo menos 10 caracteres).';
    if (!estado.consentimento) return 'Sem o consentimento o relato não pode ser guardado. Se preferir, procure direto o seu banco ou a delegacia.';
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
    const titulo = lista.length === 0 ? 'Nenhuma pergunta a mais' : lista.length === 1 ? 'Só mais uma pergunta' : `Só mais ${lista.length} perguntas`;
    return `${etapas('perguntas')}${cabecalho('Chat', titulo, 'Perguntamos apenas o que muda a orientação.')}
<div class="card estreito">
  ${
    lista.length
      ? `<div class="dc-linha dc-linha--entre dc-legenda dc-pequeno"><span>${respondidas} de ${lista.length} respondidas</span></div>${barra(lista.length ? (respondidas / lista.length) * 100 : 100)}${blocos}`
      : '<p>O relato e o tipo escolhido já bastam para a análise.</p>'
  }
  <div class="dc-linha dc-linha--entre">
    <button class="dc-botao dc-botao--secundario" type="button" data-voltar>Voltar ao relato</button>
    <button class="dc-botao" type="button" data-enviar${respondidas < lista.length ? ' disabled' : ''}>Enviar para análise</button>
  </div>
  <p class="dc-legenda">Depois do envio o relato não muda.</p>
</div>`;
  }

  // ---------- etapa 3: análise ----------

  function telaAnalise(): string {
    const est = andamento?.estado;
    const concluido = est === 'concluido' && !!andamento?.resumo;
    const etapasPipe: [string, 'feito' | 'agora' | '', string][] = [
      ['Relato recebido e protocolo gerado', protocolo ? 'feito' : 'agora', protocolo ? 'Concluída' : 'Enviando'],
      [
        'Na fila de análise',
        !protocolo ? '' : est === 'na_fila' || !est ? 'agora' : 'feito',
        !protocolo ? '' : est === 'na_fila' || !est ? (andamento?.posicao_fila ? `Posição ${andamento.posicao_fila}` : 'Aguardando') : 'Concluída',
      ],
      ['Dados pessoais mascarados e classificação da ameaça', est === 'analisando' ? 'agora' : concluido ? 'feito' : '', est === 'analisando' ? 'Em andamento' : concluido ? 'Concluída' : ''],
      ['Cálculo do score de risco e montagem do plano por prazo', concluido ? 'feito' : '', concluido ? 'Concluída' : ''],
      ['Entrega do Cartão do Incidente', concluido ? 'feito' : '', concluido ? 'Concluída' : ''],
    ];
    const pipe = `<ol class="pipe">${etapasPipe
      .map(([t, e, rot], i) => `<li${e ? ` data-estado="${e}"` : ''}><span>${e === 'feito' ? ICONE_OK : i + 1}</span>${esc(t)}<em>${esc(rot)}</em></li>`)
      .join('')}</ol>`;
    const p = encodeURIComponent(protocolo);
    return `${etapas('analise', concluido ? protocolo : '')}${cabecalho('Chat', concluido ? 'Análise concluída' : 'Analisando o seu caso', 'A análise é automática e costuma levar até 2 minutos. Você pode fechar esta página e voltar depois com o protocolo.')}
<div class="grid split">
  <div class="card" aria-live="polite">
    ${pipe}
    <p class="dc-legenda">${concluido ? `Concluída às ${esc(hora(andamento!.atualizado_em))}.` : 'Aguarde, você não precisa fazer nada.'}</p>
    ${concluido ? resumo(andamento!) : ''}
  </div>
  <div class="pilha">
    ${
      protocolo
        ? `<div class="card"><div class="dc-protocolo"><span class="dc-sobretitulo">Seu protocolo</span><span class="dc-protocolo__numero">${esc(protocolo)}</span><span class="dc-legenda">Anote ou salve este número: é com ele que você volta para ver o cartão e marcar o que já fez. Ele também fica em Incidentes, neste aparelho.</span></div></div>`
        : ''
    }
    ${
      concluido
        ? `<div class="card"><h3>Próximos passos</h3><div class="dc-linha"><a class="dc-botao" href="/caso/${p}">Abrir Cartão do Incidente</a><a class="dc-botao dc-botao--secundario" href="/acompanhar/${p}">Acompanhar ações</a></div></div>`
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
      frase = 'Não deu para concluir o tipo de problema com segurança. O cartão traz as ações seguras para qualquer hipótese e uma pergunta para esclarecer.';
    } else if (r.estado_cartao === 'sem_ameaca') {
      seloHtml = seloSemAmeaca();
      frase = 'Não encontramos sinal de golpe ou ataque no que foi relatado. Veja no cartão o que conferir por segurança.';
    } else {
      seloHtml = r.faixa ? selo(r.faixa, `${FAIXAS[r.faixa].nome} · ${r.score}`) : '';
      frase = `Parece ser: <b>${esc(r.titulo)}</b>.`;
    }
    const aviso = r.faixa ? FAIXAS[r.faixa].aviso : 'neutro';
    return `<div class="pilha" style="gap: var(--e-3); padding-top: var(--e-3); border-top: var(--borda-grossa) solid var(--cor-texto)">
  <div class="titulo-linha"><h2 id="resumo-titulo" tabindex="-1">Resumo da análise</h2>${seloHtml}</div>
  <p>${frase}</p>
  ${r.faca_agora ? `<div class="dc-aviso dc-aviso--${aviso}"><p class="dc-aviso__titulo">Faça agora</p><p>${esc(r.faca_agora.texto)}</p></div>` : ''}
</div>`;
  }

  // ---------- desenho ----------

  function desenhar(focar = true): void {
    if (fase === 'relatar') main.innerHTML = telaRelatar();
    else if (fase === 'perguntas') main.innerHTML = telaPerguntas();
    else if (fase === 'erro') {
      main.innerHTML = `${etapas('analise')}${cabecalho('Chat', 'Não foi possível enviar')}<div class="dc-aviso dc-aviso--neutro estreito" role="alert"><p>${esc(erro)}</p><div class="dc-linha"><button class="dc-botao" type="button" data-tentar>Tentar de novo</button><button class="dc-botao dc-botao--secundario" type="button" data-voltar-perguntas>Voltar às perguntas</button></div></div>`;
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
          ? 'Muitos relatos enviados deste endereço na última hora. Tente de novo mais tarde.'
          : e instanceof Error
            ? e.message
            : 'Erro inesperado.';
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
      if (chave === 'pagamento_feito' && resp.dataset.valor !== 'sim') delete estado.respostas.quando;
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
