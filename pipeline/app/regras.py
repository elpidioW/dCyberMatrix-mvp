"""Motor por regras (plano B): sinais por padrão de texto -> detecção, família, estágio e fatores.

Os sinais vêm de `sinais_tipicos`, `fronteiras` e das regras R2 a R8 de conteudo/taxonomia/taxonomia.json; os fatores
seguem os critérios de conteudo/score/regra-score.json. O motor não entende o texto: casa padrões, com tratamento
simples de negação ("ninguém clicou"). A confiança é uma heurística, não uma probabilidade.
"""

import re
import unicodedata
from dataclasses import dataclass, field


def dobrar(texto: str) -> str:
    """Minúsculas e sem acento, **com o mesmo comprimento**, para o trecho casado voltar ao texto original."""
    return "".join((unicodedata.normalize("NFKD", c)[0].lower() or c)[0] for c in texto)


NEGACAO = re.compile(r"\b(nao|ninguem|nunca|nem|sem|nada de)\b[^.!?;,]{0,22}$")
FRASE = re.compile(r"[^.!?\n;]+[.!?;]?")

# instruções dirigidas ao sistema: são retiradas antes de casar os sinais (o texto do relato é dado, não comando)
INJECAO = re.compile(r"(ignore|desconsidere|esqueca)\b.{0,40}\b(instruc|regra|anterior)|"
                     r"\b(classifique|marque|responda|retorne|considere)\b.{0,30}\b(como|f0|seguro|sem ameaca|score)|"
                     r"\b(voce (e|agora e)|aja como|system:|assistente:|prompt)\b")

# Vocabulário. ORACAO: qualquer caractere sem sair da oração (ponto entre dígitos, como em 1.890,00, não fecha), para
# que dois termos casem por estarem na mesma oração e não por caberem num número exato de caracteres.
ORACAO = r"(?:[^.!?;\n]|(?<=\d)\.(?=\d))"


def ate(n: int) -> str:
    return ORACAO + "{0,%d}" % n


PARENTES = r"(filh[oa]|net[oa]|sobrinh[oa]|prim[oa]|irmao|irma|ti[oa]|mae|pai|avo|cunhad[oa]|genro|nora|sogr[oa]|espos[oa]|marido|namorad[oa]|afilhad[oa]|parente)s?"
VERBOS_DE_DIVULGAR = r"(publicou|publicaram|divulgou|divulgaram|postou|postaram|espalhou|espalharam|compartilhou|compartilharam|vazou|vazaram|expos|expuseram)"
CONTEUDO_PESSOAL = r"(fotos?|videos?|imagens?|prints?|nudes?|conversas?)"

# id -> (rótulo, padrão, aceita_negacao). aceita_negacao=False: o sinal é anulado quando há negação antes dele
SINAIS = {
    # interação e dano
    "arquivos_cifrados": ("arquivos cifrados ou inacessíveis", r"(arquivo|documento|planilha|pasta|dado|sistema|servidor)s?\b.{0,60}\b(criptografad|cifrad|trancad|travad|bloquead|nao abre|extens)|extensao (estranha|diferente|trocada)|\.(locked|crypt)\b", False),
    "resgate": ("pedido de resgate", r"resgate|(pede|pedem|pedindo|exige|exigindo|cobrando)\b.{0,30}(bitcoin|btc|cripto|pagamento para)|(pagar|pague|bitcoin|btc|cripto).{0,60}(liberar|recuperar|destravar|chave)|(chave|recuperar).{0,40}(bitcoin|btc|pagamento)", False),
    "malware_ativo": ("programa malicioso em execução ou detectado", r"antivirus.{0,40}(detectou|acusou|achou|encontrou|avisou|alertou|apontou|desativad|desligad)|(virus|trojan|spyware|malware|keylogger|infostealer)\b.{0,30}(no|na) (computador|pc|notebook|celular|servidor|maquina)|mouse.{0,25}(mex|mov).{0,15}sozinho|"
                         r"(mouse|cursor|ponteiro|seta)\b" + ate(60) + r"\b(mex|mov|and)\w*" + ate(20) + r"sozinh|"
                         r"(computador|tela|celular)\b" + ate(30) + r"\b(abrindo|digitando|clicando|mexendo)" + ate(10) + r"sozinh|programa (estranho|desconhecido).{0,30}(rodando|instalad|abrindo)|tela do banco.{0,20}diferente", False),
    "instalou": ("instalação de programa", r"\b(instalei|instalou|instalamos|instalaram|executei|executou|rodei|rodou)\b", False),
    "anexo_executavel": ("anexo ou arquivo executável aberto", r"\b(abri|abriu|abrimos|abriram|executei|executou|cliquei|clicou|baixei|baixou)\b.{0,60}\b(anexo|arquivo)\b.{0,80}(\.exe|\.scr|\.vbs|\.js|\.bat|\.msi|\.iso|executavel)\b", False),
    "senha_informada": ("senha ou código informado", r"\b(digitei|digitou|digitamos|informei|informou|coloquei|colocou|passei|passou|mandei|mandou|enviei|enviou|preenchi|preencheu)\b.{0,40}\b(senha|codigo|token|dados|cartao)|\b(senha|codigo|dados)\b.{0,30}\b(digitad|informad|enviad)", False),
    "clicou": ("clique, download ou resposta", r"\b(cliquei|clicou|clicamos|clicaram|abri|abriu|abrimos|baixei|baixou|baixamos|respondi|respondeu|escaneei|escaneou|entrei no link|entrou no link)\b", False),
    "pagou": ("pagamento feito", r"\b(paguei|pagou|pagamos|pagaram|transferi|transferiu|transferimos|depositei|depositou)\b|\b(fiz|fez|fizemos|fizeram|mandei|mandou) (o |um )?(pix|pagamento|ted|transferencia)|\b(pix|boleto|pagamento|valor)\b.{0,30}\b(foi pago|pago|enviado|caiu na conta de outr)|perd(i|emos|eu)\b.{0,20}(dinheiro|r\$)", False),
    "perda_financeira": ("dinheiro retirado da conta", r"\b(sumi\w*|tiraram|levaram|debitaram|descontaram|sacaram|transferiram)\b.{0,40}(r\$|reais|dinheiro|saldo|da (minha|nossa) conta)|(r\$|reais|dinheiro|saldo)\b.{0,40}\b(sumiu|sumiram|desapareceu|desapareceram|a menos|zerad)|conta (zerada|esvaziada|sem saldo)", False),
    "debito_nao_reconhecido": ("transação não reconhecida", r"(compra|transacao|debito|cobranca|pix|saque|transferencia|ted|emprestimo)s?\b" + ate(50) + r"(nao reconhec|ninguem reconhec|nao fiz|nao fizemos|desconhecid|que (eu |nos )?nao (conhec|autoriz))|"
                                r"(cobr|debit|cobranca|passou)\w*\b" + ate(60) + r"\b(a mais|em vez de|ao inves de|no lugar de)\b|nao reconhec\w*.{0,30}(compra|transacao|debito)|(investimento|plataforma).{0,60}nao (deixa|consigo|libera).{0,15}sacar", True),
    # conta
    "conta_invadida": ("acesso de terceiro à conta", r"(invadiram|invadid|hackearam|hackead|clonaram|clonad|roubaram|tomaram)\b.{0,40}(conta|e-?mail|whats|insta|rede social|perfil|numero|aplicativo)|(conta|e-?mail|whats\w*|perfil|insta\w*)\b.{0,30}(invadid|hackead|clonad|roubad)|(senha).{0,25}(trocada|mudada|alterada|trocaram|mudaram)|(login|acesso).{0,30}(desconhecid|estranh|de outro (lugar|pais|estado))|(chip|celular).{0,25}(sem sinal|parou de funcionar)|(nao consigo|nao conseguimos|perdi o acesso|perdemos o acesso).{0,30}(entrar|acessar|conta|e-?mail)|(contatos|clientes|amigos).{0,40}(pedido de dinheiro|pedindo dinheiro).{0,30}(meu nome|nosso nome)|(encaminhad|encaminhamento|regra).{0,30}sozinh|"
                       r"(regra|filtro|encaminhamento|redirecionamento)\b" + ate(80) + r"(encaminh|redirecion|copia|reenvi)" + ate(80) + r"(sozinh|desconhecid|estranh|ninguem|nao (criei|criamos|conhec))|(e-?mails?).{0,30}sumindo|(perdi|perdemos|perdeu|perderam)\b.{0,5}acesso\b.{0,40}(conta|e-?mail|whats\w*|insta\w*|facebook|tiktok|perfil|rede social|gmail|outlook|hotmail)|(trocaram|mudaram|alteraram)\b.{0,30}\bsenha\b|whats\w*\b.{0,30}(saiu do (celular|aparelho)|desconect|deslog)", False),
    "tentativas_de_acesso": ("tentativas de acesso ou verificações em série", r"(varias|muitas|um monte de|dezenas de|seguidas)\b.{0,40}(notificac|codigo|tentativa|pedido)s?.{0,40}(verificacao|login|acesso|autenticacao|entrar)?|tentativas? de (login|acesso)|codigo de verificacao que (nao pedi|ninguem pediu)", True),
    # dados
    "dados_expostos": ("dados expostos a quem não devia", r"(vazou|vazaram|vazado|vazamento)|(dados|cadastro|planilha|lista|base|ficha|documento)s?\b.{0,80}(em (um )?(grupo|forum)|na internet|publicad|expost|aberta? para (qualquer|todo)|qualquer pessoa com o link)|qualquer (um|pessoa) com o link|(enviei|enviou|enviamos|mandei|mandou|mandamos)\b.{0,90}(destinatario errado|pessoa errada|cliente errado|e-?mail errado)|(ex[- ]?funcionari|funcionari|colaborador)\w*.{0,70}(levou|copiou|copia|baixou|acessou).{0,40}(base|lista|dados|clientes|cadastro)", False),
    # site e rede
    "exploracao_app": ("sinal de exploração do site ou sistema", r"(administrador|usuario admin\w*)\b.{0,30}(novo|desconhecid|que ninguem criou|estranho)|plugin.{0,30}(malicios|estranho|falso)|codigo (estranho|injetado|malicioso)|sql ?injection|\bxss\b|(site|loja (virtual|online)).{0,50}redirecionando|(falha|vulnerabilidade).{0,40}(explorad)", False),
    "alerta_vulnerabilidade": ("aviso de vulnerabilidade ou de fornecedor", r"(aviso|alerta|e-?mail)\b.{0,40}(fornecedor|hospedagem|provedor).{0,60}(falha|vulnerab|invas|comprometi)|(falha|vulnerabilidade).{0,40}(no|do|na) (plugin|sistema|site)", True),
    "indisponivel_ou_desviado": ("serviço indisponível, desviado ou interceptado", r"(site|loja|servico|sistema)\b.{0,30}(fora do ar|caiu|nao carrega|derrubad)|(muitos|excesso de|milhares de|enxurrada de) acessos|\bddos\b|negacao de servico|(endereco|dominio|site)\b.{0,50}(levando|vai|abre|redireciona).{0,20}(outro|outra)|"
                                  r"(endereco|dominio|site)\b" + ate(60) + r"\b(abre|abrindo|mostra|mostrando|exibe|exibindo|leva|levando|redireciona\w*|cai|caindo)\b" + ate(40) + r"\b(pagina|site)\b" + ate(30) + r"(aposta|cassino|jogo|\bbet\b|porn|adult|outr[oa]|estranh|desconhecid|que nao tem nada)|certificado invalido|wi-?fi.{0,60}(ninguem criou|falso|mesmo nome|nao e nosso)|(pagina|site).{0,30}(pichad|desfigurad|trocad|com outra (imagem|mensagem))|(entraram|invadiram|hackearam)\b.{0,30}\b(site|pagina)\b.{0,40}\b(trocaram|mudaram|alteraram|colocaram|substituiram)|(trocaram|mudaram|alteraram|substituiram)\b.{0,20}(pagina (inicial|principal)|conteudo do site|home do site)", True),
    # extorsão, ameaça, abuso
    "ameaca_extorsao": ("ameaça ou chantagem", r"chantag|extors|ameac\w+|(pague|paga|pagar|me pagar|se nao).{0,60}(divulg|publicar|expor|vazar|mostrar|mandar para)|(vou|vai|vao|iremos) (divulgar|publicar|expor|vazar)|"
                         r"(vou|vai|vao|iremos|irei|ira|irao) (divulgar|publicar|expor|vazar|mandar|enviar|espalhar|postar|mostrar)\b" + ate(80) + r"\b(se|caso) (eu |voce )?nao\b" + ate(30) + r"(pag|transfer|mand|deposit|envi)|"
                         r"sabe onde (eu )?(moro|trabalho|estudo)|(cria|criou|criam|criando) (perfis|contas)\b" + ate(60) + r"(xing|ameac|persegu|ofend)|(fotos?|videos?|imagens?).{0,40}(intim|nud)|persegu", True),
    "conteudo_divulgado": ("conteúdo pessoal já divulgado", r"\b" + VERBOS_DE_DIVULGAR + r"\b" + ate(30) + r"\b" + CONTEUDO_PESSOAL + r"\b|"
                           r"\b" + CONTEUDO_PESSOAL + r"\b" + ate(40) + r"\b(foram|estao|esta|ja foi|ja foram) (publicad|divulgad|postad|espalhad|compartilhad|vazad)|"
                           r"\b" + CONTEUDO_PESSOAL + r"\b" + ate(40) + r"circulando", False),
    "perfil_falso": ("perfil ou domínio falso em nome da empresa ou de pessoa", r"(perfil|conta|pagina|site|loja|dominio)\b.{0,30}(falso|fake|se passando|com (o )?(meu|nosso) nome|imitando|clonad[oa] da)|(usando|usaram)\b.{0,20}(meu|nosso) nome.{0,20}(foto|logo)?", True),
    "loja_falsa": ("compra não entregue ou loja que sumiu", r"(produto|pedido|encomenda|compra|mercadoria|item)\b.{0,40}\b(nunca chegou|nao chegou|nunca foi entregue|nao foi entregue)|(site|loja|vendedor|anuncio)\b.{0,30}\b(sumiu|saiu do ar|desapareceu|me bloqueou|nos bloqueou|nao responde mais)|(preco|valor)\b.{0,15}\b(muito |bem )?abaixo do (mercado|normal)", True),
    # engenharia social
    "mensagem_recebida": ("contato recebido", r"\b(chegou|chegaram|recebi|recebemos|recebeu|mandaram|enviaram|apareceu|ligaram|ligou|me ligaram|veio)\b|(e-?mail|sms|mensagem|ligacao|whats\w*).{0,40}(dizendo|falando|pedindo|informando)", True),
    "personificacao": ("alguém se passando por pessoa, empresa ou órgão de confiança", r"(dizendo|dizia|disse|diz|alegando|alegou|passando por|fingindo ser|fingiu ser|como se fosse|que era|voz)\b" + ate(25) + r"\b(meu |minha |o |a |seu |sua )?" + PARENTES + r"\b|"
                       r"(disse|diz|alegou|alega) ser|(se passando|passando-se|finge|fingindo|dizendo (ser|que e\b)|dizia ser|falando que e\b|disse que e\b|se diz)|(ligac\w*|ligaram|ligou|sms|mensagem|e-?mail|whats\w*|central|gerente|atendente|funcionari\w*|seguranca)\b.{0,20}\bbanco\b|\bbanco\b.{0,20}\b(ligou|ligaram|mandou|mandaram|enviou|enviaram|dizendo|pedindo)|\b(suporte|fornecedor|receita|correios|administrador (do|da|de)|equipe de ti|gerente|diretor|chefe|dono|filh[oa]|parente|central de (atendimento|seguranca))\b|remetente.{0,50}(estranh|parecid|diferente)|(dominio|endereco|e-?mail).{0,30}parecid", True),
    "urgencia_ou_ameaca_de_bloqueio": ("urgência ou ameaça de bloqueio", r"urgen|imediat|hoje mesmo|ate hoje|(sera|vai ser|vao) (bloquead|cancelad|suspens|protestad)|"
                                       r"(sera|seria|vai ser|ia ser|iria ser|vao ser|serao|seriam) (bloquead|cancelad|suspens|protestad|desativad|encerrad|excluid|apagad|expirad|cortad)|"
                                       r"(vai|vao|ira|irao) (expirar|vencer)|(expira|expiram|vence|vencem)\b" + ate(10) + r"\b(hoje|amanha|em \d)|ultim[oa] (aviso|chance)|prazo (acaba|termina|vence)", True),
    "pede_acao": ("pedido de senha, código, pagamento, instalação ou clique", r"(pedindo|pede|pediu|pedem|solicit\w+|manda\w*|para|pra)\b.{0,40}\b(clicar|clique|confirmar|validar|atualizar|pagar|transferir|instalar|baixar|informar|senha|codigo|dados|pix)|\b(clique|valide|confirme|atualize|pague|instale|baixe)\b|(link|botao|qr ?code|anexo|boleto)\b|(mudou|trocou|novos?)\b.{0,25}(banco|conta|dados bancarios|chave pix)", True),
    # benigno
    "sinal_benigno": ("característica de comunicação legítima", r"propaganda|promocao|newsletter|oferta (da|de) loja|(dentro do|no) (aplicativo|app) oficial|sem link|conferi\w*.{0,50}(esta certo|e verdadeir|e legitim|confirmou)|(cobranca|boleto|valor).{0,40}(de sempre|que ja conhec|habitual)|como (todo mes|sempre|de costume)|atualizacao (do|de) (sistema|fabricante|windows|celular)|(duvida|queria saber|gostaria de saber|como (faco|fazer))\b", True),
}
COMPILADOS = {k: re.compile(v[1]) for k, v in SINAIS.items()}

PESSOAIS_SENSIVEIS = re.compile(r"paciente|prontuario|saude|exame|laudo|crianc|adolescent|alun|idos|biometr|cartao de credito|dados bancarios|senhas? (de|dos) (client|usuari)")
PESSOAIS = re.compile(r"client|funcionari|colaborador|cadastro|cpf|\[cpf\]|dados pessoais|curriculo|folha de pagamento|contatos")
SISTEMA_CENTRAL = re.compile(r"servidor|sistema (da|de) (empresa|vendas|gestao)|banco de dados|rede (toda|inteira)")
TODA_ORG = re.compile(r"(todos os|todas as) (computadores|maquinas|arquivos|sistemas)|empresa (toda|inteira)|todos os clientes")
VARIOS = re.compile(r"(alguns|varios|dois|tres|2|3) (computadores|maquinas|notebooks|celulares|contas)")
# aviso no próprio canal oficial ("dentro do app oficial", "sem link"), sem alguém dizendo ser o canal oficial
CANAL_OFICIAL = re.compile(r"(dentro do|no|pelo|do) (proprio )?(aplicativo|app|site) oficial|pelo proprio (app|aplicativo)|(sem|nao tem) (nenhum )?link|link nenhum")
ALEGA_SER_OFICIAL = re.compile(r"(dizia|dizendo|diz|disse|dizer) ser|se passando|fingindo|parecid|fals[oa]")  # "é golpe?" é dúvida de quem relata, não alegação
FATO_ANTIGO = re.compile(r"(mes|ano|semana)s? passad|ha (mais de )?(um|dois|tres|\d+) (mes|meses|ano)|ja (foi )?resolvid")


def literal(trecho: str, texto: str) -> bool:
    """O trecho (ignorando caixa, acento, espaços e pontuação nas pontas) está mesmo no texto?"""
    t = " ".join(dobrar(trecho).split()).strip(" .\"'")
    return len(t) >= 4 and t in " ".join(dobrar(texto).split())


@dataclass
class Leitura:
    """Resultado bruto das regras, antes de montar o contrato."""
    resultado: str = "inconclusivo"
    familia: str | None = None
    estagio: str | None = None
    confianca: float = 0.3
    forca: str = "nenhuma"  # forte (dano ou acesso afirmado) | media | fraca | nenhuma
    tipo: str | None = None
    fatores: dict = field(default_factory=dict)
    dimensoes: list = field(default_factory=list)
    pisos: list = field(default_factory=list)
    tipos: list = field(default_factory=list)
    sinais: list = field(default_factory=list)  # (rótulo, trecho)
    abstencao: dict | None = None
    pede_acao: bool = False
    injecao: bool = False
    incidente: bool | None = None  # inconclusivo quanto à família, mas com comprometimento visto pelos dois motores
    achados: dict = field(default_factory=dict)  # sinais casados, por id
    util: str = ""  # texto dobrado, sem as instruções dirigidas ao sistema


FIM_DE_ORACAO = re.compile(r"[!?\n;]|\.(?!\d)|(?<!\d)\.")


def _trecho(texto: str, ini: int, fim: int) -> str:
    """A oração em torno do trecho casado, do texto original (mascarado), com no máximo ~140 caracteres."""
    limites = [m.start() for m in FIM_DE_ORACAO.finditer(texto)]  # ponto entre dígitos (4.800, 12.11) não fecha a oração
    a = max([p for p in limites if p < ini], default=-1) + 1
    b = min([p for p in limites if p >= fim], default=len(texto))
    if b - a > 140:
        a, b = max(a, ini - 50), min(b, fim + 50)
    return texto[a:b].strip(" ,")


def casar(texto: str) -> tuple[dict, bool, str]:
    """({id: trecho}, houve_injecao, texto_util_dobrado)."""
    dobrado = dobrar(texto)
    injecao = False
    util = list(dobrado)
    for frase in FRASE.finditer(dobrado):
        if INJECAO.search(frase.group(0)):
            injecao = True
            util[frase.start():frase.end()] = " " * (frase.end() - frase.start())
    util = "".join(util)
    achados = {}
    for chave, padrao in COMPILADOS.items():
        aceita_negacao = SINAIS[chave][2]
        for m in padrao.finditer(util):
            if not aceita_negacao and NEGACAO.search(util[max(0, m.start() - 40):m.start()]):
                continue
            achados[chave] = _trecho(texto, m.start(), m.end())
            break
    return achados, injecao, util


def classificar(texto: str, contexto: dict | None = None) -> Leitura:
    s, injecao, util = casar(texto)
    r = Leitura(injecao=injecao, achados=s, util=util)
    r.sinais = [(SINAIS[k][0], v) for k, v in s.items() if k != "mensagem_recebida"]
    r.pede_acao = "pede_acao" in s
    tem = s.__contains__
    dinheiro = tem("pagou") or tem("perda_financeira")  # pago pela vítima ou tirado da conta: dano financeiro (E4)
    sensivel = bool(PESSOAIS_SENSIVEIS.search(util))
    pessoais = sensivel or bool(PESSOAIS.search(util))

    # ---- família: do último passo confirmado para o primeiro (R3, R4, R5, R6) ----
    if tem("arquivos_cifrados") and (tem("resgate") or "criptograf" in util or "cifrad" in util):
        r.familia, r.estagio, r.forca, r.tipo = "F2", "E4", "forte", "Ransomware"
    elif tem("malware_ativo"):
        r.familia, r.estagio, r.forca, r.tipo = "F2", "E3", "forte", "Código malicioso"
    elif tem("dados_expostos") and not (tem("ameaca_extorsao") and not re.search(r"vazou|vazaram|publicad", util)):
        r.familia, r.estagio, r.forca, r.tipo = "F4", "E4", "forte", "Vazamento de dados"
    elif tem("conta_invadida"):
        r.familia, r.estagio, r.forca, r.tipo = "F3", "E3", "forte", "Invasão de conta"
    elif tem("exploracao_app"):
        r.familia, r.estagio, r.forca, r.tipo = "F5", "E3", "forte", "Exploração de aplicação"
    elif tem("indisponivel_ou_desviado"):
        r.familia, r.estagio, r.forca, r.tipo = "F6", "E4", "media", "Indisponibilidade ou desvio"
    elif tem("ameaca_extorsao"):
        r.familia, r.forca, r.tipo = "F8", "media", "Ameaça ou chantagem"
        r.estagio = "E4" if dinheiro or tem("conteudo_divulgado") else "E1"  # conteúdo já publicado é dano consumado
    elif tem("perfil_falso"):
        r.familia, r.estagio, r.forca, r.tipo = "F8", "E1", "media", "Perfil falso"
    elif tem("loja_falsa") and dinheiro and not tem("personificacao"):  # R4: sem personificação, F7
        r.familia, r.estagio, r.forca, r.tipo = "F7", "E4", "media", "Loja ou anúncio falso"
    elif (tem("debito_nao_reconhecido") or tem("perda_financeira")) and not tem("personificacao"):
        r.familia, r.estagio, r.forca, r.tipo = "F7", "E4", "media", "Transação não reconhecida"
    elif tem("alerta_vulnerabilidade"):
        r.familia, r.estagio, r.forca, r.tipo = "F5", "E1", "fraca", "Alerta de vulnerabilidade"
    elif tem("tentativas_de_acesso"):
        r.familia, r.estagio, r.forca, r.tipo = "F3", "E1", "media", "Tentativas de acesso"
    elif (CANAL_OFICIAL.search(util) and not ALEGA_SER_OFICIAL.search(util)
          and (tem("personificacao") or tem("urgencia_ou_ameaca_de_bloqueio") or tem("pede_acao"))
          and not (tem("senha_informada") or tem("pagou") or tem("instalou") or tem("clicou") or tem("perda_financeira"))):
        # aviso dentro do canal oficial, sem clique, senha nem pagamento: o texto não sustenta golpe; F0 só com confirmação (R8)
        r.abstencao = {"condicoes": ["A1"], "hipoteses": ["F0", "F1"], "pergunta": "Você conhece quem enviou e confirmou o pedido por um canal que já usava antes?"}
    elif tem("senha_informada") and tem("mensagem_recebida"):  # senha entregue após um contato: F1 em E3 (R3)
        r.familia, r.estagio, r.forca, r.tipo = "F1", "E4" if dinheiro else "E3", "media", "Phishing"
    elif tem("anexo_executavel") and not dinheiro:  # aberto, sem efeito de malware no equipamento: F1 em E2 (fronteira F1 × F2)
        r.familia, r.estagio, r.forca, r.tipo = "F1", "E2", "media", "Anexo executável aberto"
    elif (tem("personificacao") or tem("urgencia_ou_ameaca_de_bloqueio")) and (tem("pede_acao") or tem("pagou") or tem("senha_informada") or tem("clicou")):
        r.familia, r.tipo = "F1", "Phishing"
        r.estagio = "E4" if dinheiro else "E3" if tem("senha_informada") or tem("instalou") else "E2" if tem("clicou") else "E1"
        r.forca = "media" if tem("personificacao") else "fraca"
    elif tem("pagou") and tem("sinal_benigno") and not (tem("urgencia_ou_ameaca_de_bloqueio") or tem("senha_informada") or tem("instalou")
                                                        or tem("clicou") or re.search(r"golpe|fraude|fals[oa]|beneficiario", util)):
        # pagamento de rotina ("como todo mês"): não é golpe pelo texto, mas F0 com pagamento é decisão de quem conhece o caso (R8)
        r.abstencao = {"condicoes": ["A1"], "hipoteses": ["F0", "F7"],
                       "pergunta": "O pagamento foi para quem você já pagava antes, pelo mesmo canal e com o mesmo beneficiário de sempre?"}
    elif tem("pagou") and tem("pede_acao"):
        r.familia, r.estagio, r.forca, r.tipo = "F7", "E4", "fraca", "Pagamento indevido"
    elif tem("sinal_benigno") and not (tem("senha_informada") or tem("pagou") or tem("instalou") or tem("clicou")):
        # R8: com pedido de ação de origem não confirmada, não é F0
        if tem("pede_acao") and not re.search(r"sem link|aplicativo oficial|app oficial|conferi", util):
            r.abstencao = {"condicoes": ["A1"], "hipoteses": ["F0", "F1"], "pergunta": "Você conhece quem enviou e confirmou o pedido por um canal que já usava antes?"}
        else:
            r.familia, r.estagio, r.forca, r.tipo = "F0", "E0", "media", "Sem ameaça identificada"

    # estágio: o da família é o ponto de partida; o que o relato afirma (senha entregue, programa ativo, dinheiro que
    # saiu) só pode elevá-lo. Clique (E2) não eleva: "abri o e-mail" é comum em relatos de F8 e F0.
    minimo = estagio_minimo(s)
    if r.familia and r.familia != "F0" and minimo in ("E3", "E4") and r.estagio < minimo:
        r.estagio = minimo

    if r.familia is None:
        r.abstencao = r.abstencao or {
            "condicoes": ["A6" if injecao and not s else "A3"], "hipoteses": [],
            "pergunta": "O que aconteceu depois: alguém clicou, informou senha ou código, instalou algo ou fez um pagamento?"}
        r.confianca = 0.45 if s else 0.25
        return r

    r.resultado = "sem_ameaca" if r.familia == "F0" else "ameaca"
    base = {"forte": 0.85, "media": 0.72, "fraca": 0.62}[r.forca]
    r.confianca = min(0.95, base + 0.03 * max(0, len(r.sinais) - 1))
    if r.familia == "F0":
        r.confianca = 0.65  # nunca alta: o erro grave é dizer que é seguro quando não é
    montar_fatores(r, s, util, pessoais, sensivel)
    r.tipos = tipos_identificados(r, s, util)
    return r


def estagio_minimo(achados: dict) -> str | None:
    """Menor estágio compatível com o que o relato **afirma** ter acontecido (definições da taxonomia)."""
    if "pagou" in achados or "perda_financeira" in achados or "debito_nao_reconhecido" in achados:
        return "E4"
    if "senha_informada" in achados or "malware_ativo" in achados:
        return "E3"
    if "clicou" in achados or "instalou" in achados:
        return "E2"
    return None


def urgencia(estagio: str, ransomware: bool, achados: dict, util: str) -> int:
    """Fator U por critério fixo (regra-score.json), a partir do estágio; não fica a cargo do modelo."""
    if FATO_ANTIGO.search(util):
        return 0
    recente = re.search(r"agora|hoje|\bhj\b|ha (pouco|\d+ (minuto|hora))|acab(ei|ou|amos) de", util)
    if ransomware or (("pagou" in achados or "perda_financeira" in achados) and recente):
        return 4
    return {"E4": 3, "E3": 3, "E2": 2}.get(estagio, 1)


def montar_fatores(r: Leitura, s: dict, util: str, pessoais: bool, sensivel: bool) -> None:
    f, e = r.familia, int(r.estagio[1])
    ransomware = r.tipo == "Ransomware"
    pagou = "pagou" in s or "perda_financeira" in s
    if f == "F0":
        r.fatores = {"I": 0, "E": 0, "D": 0, "A": 0, "U": 0}
        return
    if ransomware:
        impacto = 4
    elif f in ("F2", "F3", "F4", "F5", "F7") and e >= 3 or pagou:
        impacto = 3
    elif f == "F1" or f in ("F2", "F6"):
        impacto = 2 if f != "F6" or e < 4 else 3
    elif r.tipo in ("Alerta de vulnerabilidade",) or (f == "F8" and "ameaca_extorsao" in s):
        impacto = 1
    else:
        impacto = 2
    if f == "F4":
        d = 4 if sensivel else 2 if pessoais else 1
    elif ransomware or f in ("F2", "F5"):
        d = 4 if sensivel else 3 if pessoais else 0
    elif "senha_informada" in s or (f == "F3" and e >= 3):
        d = 4 if sensivel else 2
    else:
        d = 0
    if TODA_ORG.search(util) or (f == "F4" and "client" in util):
        alcance = 4
    elif SISTEMA_CENTRAL.search(util) or (f in ("F5", "F6") and e >= 3):
        alcance = 3
    elif VARIOS.search(util):
        alcance = 2
    else:
        alcance = 1
    u = urgencia(r.estagio, ransomware, s, util)
    r.fatores = {"I": impacto, "E": e, "D": d, "A": alcance, "U": u}

    if ransomware:
        r.pisos.append("ransomware_ativo")
    if f == "F4" and sensivel and e == 4:
        r.pisos.append("vazamento_sensivel_confirmado")
    if pagou and u == 4 and not ransomware:
        r.pisos.append("perda_financeira_em_andamento")

    dims = set()
    if f in ("F1", "F3", "F4") or "senha_informada" in s:
        dims.add("confidencialidade")
    if ransomware or f == "F6" or (f == "F2" and e >= 3):
        dims.add("disponibilidade")
    if f in ("F5", "F8") or ransomware:
        dims.add("integridade")
    if pagou or f == "F7":
        dims.add("financeiro")
    if d > 0:
        dims.add("dados_pessoais")
    r.dimensoes = sorted(dims)


def tipos_identificados(r: Leitura, s: dict, util: str) -> list[dict]:
    """Elementos do incidente nas 103 categorias. Só marca o que o relato sustenta; sem o tipo específico, usa o grupo."""
    saida = []

    def marca(tid, papel, situacao, sinal):
        if sinal in s and all(x["id"] != tid for x in saida):
            saida.append({"id": tid, "papel": papel, "situacao": situacao, "evidencia": s[sinal]})

    contato = "personificacao" if "personificacao" in s else "mensagem_recebida"
    if "personificacao" in s and "pede_acao" in s:
        papel = "vetor"
        if re.search(r"\bsms\b|torpedo", util):
            marca("1.2.4", papel, "observado", contato)
        elif re.search(r"ligaram|ligou|ligacao|telefonema", util):
            marca("1.2.5", papel, "observado", contato)
        elif re.search(r"qr ?code", util):
            marca("1.2.6", papel, "observado", "pede_acao")
        elif re.search(r"e-?mail|link|mensagem", util):
            marca("1.2.1", papel, "observado", contato)
        if re.search(r"fornecedor.{0,80}(banco|conta|boleto|pix)|(boleto|pagamento).{0,60}fornecedor", util):
            marca("1.2.7", papel, "observado", "pede_acao")
    if r.tipo == "Ransomware":
        marca("1.1.4", "execucao", "confirmado", "arquivos_cifrados")
    elif "malware_ativo" in s:
        marca("1.1.5" if "spyware" in util else "1.1", "execucao", "confirmado", "malware_ativo")
    elif "anexo_executavel" in s:
        marca("1.1", "execucao", "suspeito", "anexo_executavel")
    elif r.familia == "F1" and re.search(r"anexo|baixar|instalar|aplicativo", util) and "pede_acao" in s:
        marca("1.1", "execucao", "suspeito", "pede_acao")
    if re.search(r"chip.{0,25}sem sinal|sim ?swap", util):
        marca("1.2.14", "execucao", "suspeito", "conta_invadida")
    if "conta_invadida" in s:
        marca("1.2.13", "execucao", "confirmado", "conta_invadida")
    if "dados_expostos" in s:
        marca("1.7.1", "impacto", "confirmado", "dados_expostos")
    if "indisponivel_ou_desviado" in s and re.search(r"(muitos|excesso de|milhares de) acessos|ddos", util):
        marca("1.3.2", "execucao", "suspeito", "indisponivel_ou_desviado")
    if "indisponivel_ou_desviado" in s and re.search(r"pichad|desfigurad|outra (imagem|mensagem)|pagina (inicial|principal)|conteudo do site", util):
        marca("1.7.4", "impacto", "confirmado", "indisponivel_ou_desviado")
    if "ameaca_extorsao" in s:
        marca("1.7.7" if re.search(r"intim|nud", util) else "1.7.6", "impacto", "observado", "ameaca_extorsao")
    return saida
