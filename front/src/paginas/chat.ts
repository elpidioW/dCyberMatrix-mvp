// Chat guiado (design/telas/chat.html). Determinístico: uma pergunta por vez, sem análise no front.
// Ao fim, envia o caso (POST /casos), acompanha o andamento a cada 3 s e mostra só o resumo + protocolo.
// TODO(brunno): perguntas e textos definitivos virão de conteudo/chatbot/ (demanda de 01–03/12).
import { api, ErroDaApi } from '../api/cliente';
import type { Andamento, NovoCaso, Perfil, RespostasGuiadas, TipoRelato } from '../api/tipos';
import { navegar, type Pagina } from '../rotas';
import { avaliacaoLembrada, esc, FAIXAS, hora, lembrarProtocolo, selo, seloInconclusivo, seloSemAmeaca } from '../util';

const VERSAO_CONSENTIMENTO = '1.0.0'; // provisória, até o texto de conteudo/chatbot/
const INTERVALO_MS = 3000;
const MAX_RELATO = 4000;

interface Estado {
  perfil?: Perfil;
  tipo_relato?: TipoRelato;
  relato?: string;
  respostas: RespostasGuiadas;
}

interface Opcao {
  valor: string;
  rotulo: string;
  resumo?: string; // texto curto na coluna "Suas respostas"
}

interface Passo {
  id: string;
  pergunta: string;
  legenda?: string;
  rotuloResumo?: string; // título na coluna "Suas respostas"; sem ele, o passo não aparece lá
  tipo: 'opcoes' | 'texto';
  opcoes?: Opcao[];
  vale?: (e: Estado) => boolean;
  aplicar?: (e: Estado, valor: string) => void;
  limpar?: (e: Estado) => void;
}

const SIM_NAO_NAOSEI: Opcao[] = [
  { valor: 'sim', rotulo: 'Sim' },
  { valor: 'nao', rotulo: 'Não' },
  { valor: 'nao_sei', rotulo: 'Não sei' },
];

const TIPOS: Opcao[] = [
  { valor: 'pagamento', rotulo: 'Paguei algo que pode ser golpe', resumo: 'Pagamento que pode ser golpe' },
  { valor: 'mensagem_suspeita', rotulo: 'Recebi uma mensagem ou ligação suspeita', resumo: 'Mensagem ou ligação suspeita' },
  { valor: 'conta_ou_senha', rotulo: 'Invadiram uma conta ou pegaram uma senha', resumo: 'Conta ou senha' },
  { valor: 'arquivos_ou_computador', rotulo: 'Arquivos travados ou computador estranho', resumo: 'Arquivos ou computador' },
  { valor: 'dados_expostos', rotulo: 'Dados de clientes ou da empresa vazaram', resumo: 'Dados expostos' },
  { valor: 'site', rotulo: 'O site foi alterado ou saiu do ar', resumo: 'Site' },
  { valor: 'ameaca_ou_extorsao', rotulo: 'Recebi ameaça ou pedido de resgate', resumo: 'Ameaça ou extorsão' },
  { valor: 'outro', rotulo: 'Outra coisa', resumo: 'Outra coisa' },
];

const tipo = (e: Estado, ...t: TipoRelato[]) => !!e.tipo_relato && t.includes(e.tipo_relato);

function resposta<K extends keyof RespostasGuiadas>(chave: K): Pick<Passo, 'aplicar' | 'limpar'> {
  return {
    aplicar: (e, v) => {
      e.respostas[chave] = v as RespostasGuiadas[K];
    },
    limpar: (e) => {
      delete e.respostas[chave];
    },
  };
}

const PASSOS: Passo[] = [
  {
    id: 'inicio',
    pergunta: 'Olá. Aqui você relata um golpe ou ataque digital e recebe orientação do que fazer.',
    legenda: 'A análise é automática e pode errar. A ferramenta orienta: não age na sua conta, não pede senha e não substitui o banco, a polícia nem um advogado.',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'relatar', rotulo: 'Relatar um problema agora' },
      { valor: 'acompanhar', rotulo: 'Acompanhar um protocolo que já tenho' },
    ],
  },
  {
    id: 'consentimento',
    pergunta: 'Antes de começar: o seu relato fica guardado com o número do protocolo para você poder voltar depois.',
    legenda: 'CPF, CNPJ, telefones, e-mails e números de conta são mascarados antes da análise. Não escreva senhas nem números de cartão.',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'aceito', rotulo: 'Concordo e quero continuar' },
      { valor: 'recuso', rotulo: 'Não quero continuar' },
    ],
  },
  {
    id: 'perfil',
    pergunta: 'Quem foi atingido?',
    legenda: 'Para empresas, o resultado considera a maturidade de segurança, se ela já foi avaliada.',
    rotuloResumo: 'Quem',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'empresa', rotulo: 'Minha empresa', resumo: 'Empresa' },
      { valor: 'pessoa_fisica', rotulo: 'Eu, como pessoa física', resumo: 'Pessoa física' },
    ],
    aplicar: (e, v) => {
      e.perfil = v as Perfil;
    },
    limpar: (e) => {
      delete e.perfil;
    },
  },
  {
    id: 'tipo',
    pergunta: 'O que mais se parece com o que aconteceu?',
    rotuloResumo: 'O que houve',
    tipo: 'opcoes',
    opcoes: TIPOS,
    aplicar: (e, v) => {
      e.tipo_relato = v as TipoRelato;
    },
    limpar: (e) => {
      delete e.tipo_relato;
    },
  },
  {
    id: 'relato',
    pergunta: 'Conte com as suas palavras o que aconteceu.',
    legenda: 'Quando foi, por onde chegou, o que foi pedido e o que já foi feito. Não escreva senhas nem números de cartão.',
    rotuloResumo: 'Relato',
    tipo: 'texto',
    aplicar: (e, v) => {
      e.relato = v;
    },
    limpar: (e) => {
      delete e.relato;
    },
  },
  {
    id: 'pagamento_feito',
    pergunta: 'O pagamento já foi feito?',
    legenda: 'Isso muda a primeira coisa a fazer.',
    rotuloResumo: 'Já pagou?',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'sim', rotulo: 'Sim, já paguei' },
      { valor: 'nao', rotulo: 'Ainda não' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento'),
    ...resposta('pagamento_feito'),
  },
  {
    id: 'quando',
    pergunta: 'Quando foi o pagamento?',
    legenda: 'Nas primeiras horas o banco ainda pode tentar bloquear o valor.',
    rotuloResumo: 'Quando',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'menos_de_1h', rotulo: 'Há menos de 1 hora' },
      { valor: 'hoje', rotulo: 'Hoje' },
      { valor: 'ontem', rotulo: 'Ontem' },
      { valor: 'esta_semana', rotulo: 'Nesta semana' },
      { valor: 'mais_antigo', rotulo: 'Há mais tempo' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento') && e.respostas.pagamento_feito === 'sim',
    ...resposta('quando'),
  },
  {
    id: 'meio_pagamento',
    pergunta: 'Como foi (ou seria) o pagamento?',
    rotuloResumo: 'Meio',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'pix', rotulo: 'Pix' },
      { valor: 'boleto', rotulo: 'Boleto' },
      { valor: 'transferencia', rotulo: 'Transferência' },
      { valor: 'cartao', rotulo: 'Cartão' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento'),
    ...resposta('meio_pagamento'),
  },
  {
    id: 'pediu_senha',
    pergunta: 'Alguém pediu senha ou código, ou pediu para instalar algum aplicativo?',
    rotuloResumo: 'Senha ou app',
    tipo: 'opcoes',
    opcoes: SIM_NAO_NAOSEI,
    vale: (e) => tipo(e, 'pagamento', 'mensagem_suspeita', 'conta_ou_senha', 'arquivos_ou_computador', 'outro'),
    ...resposta('pediu_senha_codigo_ou_app'),
  },
  {
    id: 'canal',
    pergunta: 'O contato veio do e-mail ou do WhatsApp que vocês já usavam com essa pessoa ou empresa?',
    legenda: 'Se veio do canal de sempre, a conta de alguém pode ter sido invadida.',
    rotuloResumo: 'Canal de sempre',
    tipo: 'opcoes',
    opcoes: [
      { valor: 'sim', rotulo: 'Sim, do canal de sempre' },
      { valor: 'nao', rotulo: 'Não, de um contato novo', resumo: 'Não, contato novo' },
      { valor: 'nao_sei', rotulo: 'Não sei' },
    ],
    vale: (e) => tipo(e, 'pagamento', 'mensagem_suspeita'),
    ...resposta('canal_de_sempre'),
  },
  {
    id: 'dados_clientes',
    pergunta: 'Dados de clientes ou de funcionários foram usados ou expostos?',
    rotuloResumo: 'Dados de clientes',
    tipo: 'opcoes',
    opcoes: SIM_NAO_NAOSEI,
    vale: (e) => e.perfil === 'empresa',
    ...resposta('dados_de_clientes'),
  },
  {
    id: 'enviar',
    pergunta: 'Pronto. Confira as suas respostas e envie para análise.',
    legenda: 'Depois do envio o relato não muda. Para corrigir algo, use "Corrigir" ao lado de cada resposta.',
    tipo: 'opcoes',
    opcoes: [{ valor: 'enviar', rotulo: 'Enviar para análise' }],
  },
];

interface Registro {
  passo: Passo;
  valor: string;
  rotulo: string;
  em: string;
}

export const paginaChat: Pagina = (main) => {
  document.title = 'Relatar um problema · dCyberMatrix';
  const estado: Estado = { respostas: {} };
  const historico: Registro[] = [];
  const inicio = new Date().toISOString();
  let fase: 'conversa' | 'recusado' | 'enviando' | 'aguardando' | 'concluido' | 'erro' = 'conversa';
  let andamento: Andamento | null = null;
  let protocolo = '';
  let erro = '';
  let timer: number | undefined;
  let ativo = true;

  main.innerHTML = `
<div class="dc-grade dc-grade--lateral topo">
  <div class="dc-pilha dc-pilha--larga">
    <div class="dc-pilha">
      <p class="dc-sobretitulo">Relatar um problema</p>
      <h1 class="dc-titulo-pagina">Vamos entender o que aconteceu</h1>
      <p class="dc-lead">Algumas perguntas rápidas, uma de cada vez. No fim você recebe um número de protocolo e o que fazer agora.</p>
    </div>
    <div class="dc-chat" role="log" aria-label="Conversa" aria-live="polite"></div>
  </div>
  <aside class="dc-pilha dc-pilha--larga" aria-label="Sobre este atendimento"></aside>
</div>`;
  const log = main.querySelector<HTMLElement>('.dc-chat')!;
  const lateral = main.querySelector<HTMLElement>('aside')!;

  function proximo(): Passo | null {
    const respondidos = new Set(historico.map((r) => r.passo.id));
    return PASSOS.find((p) => !respondidos.has(p.id) && (!p.vale || p.vale(estado))) ?? null;
  }

  const msgSistema = (texto: string, legenda: string | undefined, em: string, extra = '') =>
    `<div class="dc-msg dc-msg--sistema${extra}"><p class="dc-msg__autor">dCyberMatrix · ${hora(em)}</p><div class="dc-msg__texto"><p>${esc(texto)}</p>${legenda ? `<p class="dc-legenda">${esc(legenda)}</p>` : ''}</div></div>`;
  const msgUsuario = (texto: string, em: string) =>
    `<div class="dc-msg dc-msg--usuario"><p class="dc-msg__autor">Você · ${hora(em)}</p><div class="dc-msg__texto"><p>${esc(texto)}</p></div></div>`;

  function blocoPergunta(p: Passo): string {
    const agora = new Date().toISOString();
    let html = msgSistema(p.pergunta, p.legenda, agora);
    if (p.tipo === 'opcoes') {
      html += `<fieldset class="dc-opcoes" data-passo="${p.id}"><legend class="dc-visualmente-oculto">${esc(p.pergunta)}</legend>${p
        .opcoes!.map(
          (o, i) =>
            `<button class="dc-opcao" type="button" aria-pressed="false" data-valor="${esc(o.valor)}">${i < 9 ? `<span class="dc-opcao__tecla">${i + 1}</span>` : ''}${esc(o.rotulo)}</button>`,
        )
        .join('')}</fieldset>`;
    } else {
      html += `<form class="chat-entrada" data-passo="${p.id}" novalidate>
  <div class="dc-campo">
    <label class="dc-campo__rotulo" for="relato">O que aconteceu</label>
    <textarea class="dc-entrada" id="relato" maxlength="${MAX_RELATO}" rows="6" aria-describedby="relato-ajuda">${esc(estado.relato ?? '')}</textarea>
    <p class="dc-campo__ajuda" id="relato-ajuda"><span data-contador>0</span> de ${MAX_RELATO} caracteres.</p>
  </div>
  <div class="dc-linha"><button class="dc-botao" type="submit">Enviar resposta</button></div>
</form>`;
    }
    return html;
  }

  function blocoResumo(a: Andamento): string {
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
    return `
<section class="dc-pilha resumo" aria-labelledby="resumo-titulo">
  <div class="dc-linha dc-linha--entre">
    <h2 class="dc-titulo-sub" id="resumo-titulo" tabindex="-1">Resumo da análise</h2>
    ${seloHtml}
  </div>
  <p>${frase}</p>
  ${
    r.faca_agora
      ? `<div class="dc-aviso dc-aviso--${aviso}">
    <div class="dc-linha dc-linha--entre" style="align-items: flex-start">
      <p class="dc-aviso__titulo">Faça agora</p>
      <span class="dc-prazo-curto" style="--fatia: 50%">nos primeiros 30 min</span>
    </div>
    <p>${esc(r.faca_agora.texto)}</p>
  </div>`
      : ''
  }
  <div class="dc-protocolo">
    <span class="dc-sobretitulo">Seu protocolo</span>
    <span class="dc-protocolo__numero">${esc(a.protocolo)}</span>
    <span class="dc-legenda">Anote ou salve este número: é com ele que você volta para ver o cartão completo e marcar o que já fez.</span>
  </div>
  <div class="dc-linha">
    <a class="dc-botao" href="/caso/${encodeURIComponent(a.protocolo)}">Ver o cartão completo</a>
    <a class="dc-botao dc-botao--secundario" href="/acompanhar/${encodeURIComponent(a.protocolo)}">Acompanhar as ações</a>
  </div>
</section>`;
  }

  function desenharLateral(): void {
    const linhas = historico
      .filter((r) => r.passo.rotuloResumo)
      .map((r) => {
        const valor = r.passo.id === 'relato' ? (r.rotulo.length > 80 ? `${r.rotulo.slice(0, 80)}…` : r.rotulo) : r.rotulo;
        const corrigir =
          fase === 'conversa'
            ? `<button class="link-botao" type="button" data-corrigir="${r.passo.id}">Corrigir<span class="dc-visualmente-oculto"> ${esc(r.passo.rotuloResumo)}</span></button>`
            : '';
        return `<dt>${esc(r.passo.rotuloResumo)}</dt><dd><span>${esc(valor)}</span>${corrigir}</dd>`;
      })
      .join('');
    lateral.innerHTML = `
<div class="dc-pilha">
  <h2 class="dc-titulo-secao">Suas respostas</h2>
  ${linhas ? `<dl class="dc-dados dados-corrigir">${linhas}</dl>` : '<p class="dc-legenda">As respostas aparecem aqui conforme a conversa avança.</p>'}
</div>
<div class="dc-limites">
  <p class="dc-limites__titulo">O que esta ferramenta não faz</p>
  <ul>
    <li>Orienta; quem executa é você. Nada é feito na sua conta ou nos seus aparelhos.</li>
    <li>Nunca pede senha, código ou dados bancários.</li>
    <li>Não emite parecer jurídico.</li>
    <li>Não promete recuperar dinheiro: a devolução depende de haver saldo nas contas alcançadas.</li>
  </ul>
</div>`;
  }

  function desenhar(focar = true): void {
    let html = '';
    let em = inicio;
    for (const r of historico) {
      html += msgSistema(r.passo.pergunta, r.passo.legenda, em);
      html += msgUsuario(r.passo.id === 'enviar' ? 'Enviar para análise' : r.rotulo, r.em);
      em = r.em;
    }
    if (fase === 'conversa') {
      const p = proximo();
      if (p) html += blocoPergunta(p);
    } else if (fase === 'recusado') {
      html += msgSistema('Tudo bem. Nada foi guardado.', 'Se mudar de ideia, é só recomeçar. Você também pode procurar direto o seu banco ou a delegacia.', em);
      html += `<div class="dc-linha"><button class="dc-botao dc-botao--secundario" type="button" data-recomecar>Recomeçar</button></div>`;
    } else if (fase === 'enviando') {
      html += msgSistema('Enviando o relato…', undefined, em, ' dc-msg--aguarde');
    } else if (fase === 'aguardando') {
      const fila = andamento?.estado === 'na_fila' && andamento.posicao_fila ? ` Posição na fila: ${andamento.posicao_fila}.` : '';
      html += msgSistema(`Analisando o relato. Pode levar até 2 minutos.${fila}`, `Protocolo ${protocolo}. Você pode fechar esta página e voltar depois com ele.`, em, ' dc-msg--aguarde');
    } else if (fase === 'concluido' && andamento) {
      html += msgSistema('Análise concluída.', `Concluída às ${hora(andamento.atualizado_em)}.`, em, ' dc-msg--aguarde');
      html += blocoResumo(andamento);
    } else if (fase === 'erro') {
      html += `<div class="dc-aviso dc-aviso--neutro" role="alert"><p class="dc-aviso__titulo">Não foi possível enviar</p><p>${esc(erro)}</p><div class="dc-linha"><button class="dc-botao" type="button" data-tentar>Tentar de novo</button></div></div>`;
    }
    log.innerHTML = html;
    desenharLateral();
    if (!focar) return;
    const alvo =
      log.querySelector<HTMLElement>('#resumo-titulo') ??
      log.querySelector<HTMLElement>('textarea') ??
      log.querySelector<HTMLElement>('fieldset:last-of-type .dc-opcao') ??
      log.querySelector<HTMLElement>('[data-tentar], [data-recomecar]');
    alvo?.focus({ preventScroll: true });
    alvo?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const textarea = log.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea) atualizarContador(textarea);
  }

  function atualizarContador(t: HTMLTextAreaElement): void {
    const c = log.querySelector('[data-contador]');
    if (c) c.textContent = String(t.value.length);
  }

  function responder(passo: Passo, valor: string): void {
    const opcao = passo.opcoes?.find((o) => o.valor === valor);
    if (passo.id === 'inicio' && valor === 'acompanhar') {
      navegar('/acompanhar');
      return;
    }
    if (passo.id === 'consentimento' && valor === 'recuso') {
      historico.push({ passo, valor, rotulo: opcao!.rotulo, em: new Date().toISOString() });
      fase = 'recusado';
      desenhar();
      return;
    }
    passo.aplicar?.(estado, valor);
    historico.push({ passo, valor, rotulo: passo.tipo === 'texto' ? valor : (opcao?.resumo ?? opcao?.rotulo ?? valor), em: new Date().toISOString() });
    if (passo.id === 'enviar') {
      void enviar();
      return;
    }
    desenhar();
  }

  function corrigir(id: string): void {
    const i = historico.findIndex((r) => r.passo.id === id);
    if (i < 0) return;
    for (const r of historico.splice(i)) r.passo.limpar?.(estado);
    desenhar();
  }

  async function enviar(): Promise<void> {
    fase = 'enviando';
    desenhar();
    const caso: NovoCaso = {
      consentimento: { aceito: true, versao_texto: VERSAO_CONSENTIMENTO },
      perfil: estado.perfil!,
      tipo_relato: estado.tipo_relato!,
      relato: estado.relato!,
      respostas: estado.respostas,
      avaliacao: estado.perfil === 'empresa' ? avaliacaoLembrada() : null,
    };
    try {
      const criado = await (await api()).criarCaso(caso);
      if (!ativo) return;
      protocolo = criado.protocolo;
      lembrarProtocolo(protocolo);
      fase = 'aguardando';
      desenhar();
      acompanhar();
    } catch (e) {
      if (!ativo) return;
      historico.pop(); // volta para a pergunta "enviar"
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
        fase = 'concluido';
        desenhar();
        return;
      }
      desenhar(false);
      timer = window.setTimeout(consultar, INTERVALO_MS);
    };
    timer = window.setTimeout(consultar, INTERVALO_MS);
  }

  // ---------- eventos ----------

  const aoClicar = (ev: MouseEvent) => {
    const alvo = ev.target as Element;
    const botao = alvo.closest<HTMLButtonElement>('.dc-opcao[data-valor]');
    if (botao) {
      const passo = PASSOS.find((p) => p.id === botao.closest<HTMLElement>('[data-passo]')?.dataset.passo);
      if (passo) responder(passo, botao.dataset.valor!);
      return;
    }
    const corr = alvo.closest<HTMLElement>('[data-corrigir]');
    if (corr) {
      corrigir(corr.dataset.corrigir!);
      return;
    }
    if (alvo.closest('[data-tentar]')) {
      fase = 'conversa';
      desenhar();
      return;
    }
    if (alvo.closest('[data-recomecar]')) {
      historico.length = 0;
      estado.respostas = {};
      delete estado.perfil;
      delete estado.tipo_relato;
      delete estado.relato;
      fase = 'conversa';
      desenhar();
    }
  };

  const aoEnviar = (ev: SubmitEvent) => {
    const form = (ev.target as Element).closest<HTMLFormElement>('form[data-passo]');
    if (!form) return;
    ev.preventDefault();
    const t = form.querySelector('textarea')!;
    const texto = t.value.trim();
    const campo = form.querySelector('.dc-campo')!;
    campo.querySelector('.dc-campo__erro')?.remove();
    if (texto.length < 10) {
      campo.classList.add('dc-campo--erro');
      t.setAttribute('aria-invalid', 'true');
      const p = document.createElement('p');
      p.className = 'dc-campo__erro';
      p.id = 'relato-erro';
      p.textContent = ' Conte um pouco mais (pelo menos 10 caracteres).';
      campo.appendChild(p);
      t.setAttribute('aria-describedby', 'relato-ajuda relato-erro');
      t.focus();
      return;
    }
    responder(PASSOS.find((p) => p.id === form.dataset.passo)!, texto);
  };

  const aoDigitar = (ev: Event) => {
    if (ev.target instanceof HTMLTextAreaElement) atualizarContador(ev.target);
  };

  const aoTeclar = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const foco = document.activeElement;
    if (foco instanceof HTMLInputElement || foco instanceof HTMLTextAreaElement) return;
    if (!/^[1-9]$/.test(ev.key) || fase !== 'conversa') return;
    const grupos = log.querySelectorAll('fieldset[data-passo]');
    const botao = grupos[grupos.length - 1]?.querySelectorAll<HTMLButtonElement>('.dc-opcao')[Number(ev.key) - 1];
    if (botao) {
      ev.preventDefault();
      botao.click();
    }
  };

  main.addEventListener('click', aoClicar);
  main.addEventListener('submit', aoEnviar);
  main.addEventListener('input', aoDigitar);
  document.addEventListener('keydown', aoTeclar);
  desenhar(false);

  return () => {
    ativo = false;
    clearTimeout(timer);
    document.removeEventListener('keydown', aoTeclar);
  };
};
