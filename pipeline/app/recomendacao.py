"""/v1/recomendar: ações por regra (selecao), fundamentação pelo RAG (rag) e justificativa opcional do modelo."""

import re
import time

from . import conteudo, modelo, rag, selecao
from .contrato import (Acao, BaseDeApoio, Documento, Enquadramento, EntradaRecomendar, Justificativa, MetaRecomendar,
                       NaoFaca, SaidaRecomendar)
from .mascaramento import mascarar

AVISO_APOIO = ("Apoio à revisão, não é enquadramento: vem de dicionários em rascunho, ligados por palavras-chave e não validados "
               "por jurista. Não exibir como norma aplicável.")
DADOS_PESSOAIS = ("LGPD-ART48", "ANPD-RES15")  # comunicação de incidente: só com dado pessoal no caso
SETORIAIS = {"CMN-4893-2021": r"financ|banc|pagament|cooperativa de cr|fintech", "ANATEL-RES740-2020": r"telecom|internet|provedor"}
SO_CONTEXTO = ("CP-", "LEI-", "MARCO-CIVIL", "DEC-", "ANPD-RES4", "ANPD-RES2")
COM_JUSTIFICATIVA = 3


def normas_por_id() -> dict:
    return {n["id"]: n for n in conteudo._ler(conteudo.CONTEUDO / "normas" / "normas.json")["normas"]}


def _selo(norma: dict, tem_dados: bool, incidente: bool) -> tuple[str, str]:
    i = norma["id"]
    if i.startswith(SO_CONTEXTO):
        return "contexto", "ajuda a entender o caso; não gera obrigação direta para a empresa por si só"
    if i == "LGPD-ART46" and tem_dados and not norma["verificar"]:
        return "aplica_se", "o caso envolve dados pessoais e a lei exige medidas de segurança de quem os trata"
    if i.startswith(DADOS_PESSOAIS):
        quando = "há incidente confirmado com dados pessoais" if incidente else "há dados pessoais em jogo, sem incidente confirmado"
        return "pode_se_aplicar", f"{quando}; a comunicação depende de risco ou dano relevante, a avaliar"
    return "pode_se_aplicar", "relacionada ao tipo de incidente; depende de fatos a confirmar"


def enquadrar(entrada: EntradaRecomendar, ids_acoes: list[str], consulta: str, avisos: list[str]) -> list[Enquadramento]:
    c = entrada.classificacao
    if c.estado == "inconclusivo" or c.familia == "F0":
        return []
    catalogo, normas = selecao.catalogo(), normas_por_id()
    familia = next(f for f in conteudo.taxonomia()["familias"] if f["codigo"] == c.familia)
    candidatas = list(familia["normas"])
    for i in ids_acoes:
        candidatas += catalogo["por_id"][i].get("normas", [])
    tem_dados = "dados_pessoais" in c.dimensoes_impacto
    incidente = c.estagio in ("E3", "E4")
    setor = (entrada.contexto.setor or "").lower()
    saida = []
    for nid in dict.fromkeys(candidatas):
        n = normas.get(nid)
        if n is None:
            avisos.append(f"norma {nid} citada no conteúdo e ausente de normas.json")
            continue
        if nid.startswith(DADOS_PESSOAIS) and not tem_dados:
            continue
        if nid in SETORIAIS and not re.search(SETORIAIS[nid], setor):
            continue
        selo, motivo = _selo(n, tem_dados, incidente)
        alvo = rag.base()["normas_mvp"].get(nid)
        trechos = [Documento(**rag.documento(d, consulta, "norma citada pelo conteúdo curado")) for d in rag.artigos_da_norma(nid, consulta)]
        saida.append(Enquadramento(norma_id=nid, registro_id=alvo["registro_id"] if alvo else None, nome=n["nome"], resumo=n["resumo"],
                                   selo=selo, motivo=motivo, verificar=n["verificar"], trechos=trechos))
    ordem = {"aplica_se": 0, "pode_se_aplicar": 1, "contexto": 2}
    return sorted(saida, key=lambda e: ordem[e.selo])


def fontes_da_acao(acao: Acao, enquadramento: list[Enquadramento]) -> dict[str, str]:
    """{doc_id: texto} que o modelo pode usar para justificar esta ação."""
    fontes = {}
    por_norma = {e.norma_id: e for e in enquadramento}
    for nid in acao.normas:
        for d in (por_norma[nid].trechos if nid in por_norma else []):
            fontes[d.doc_id] = f"{d.fonte}, {d.dispositivo}: {d.trecho}"
    for d in acao.apoio:
        if d.trecho and len(fontes) < 4:
            fontes[d.doc_id] = f"{d.fonte} {d.dispositivo}: {d.trecho}"
    if not fontes:  # sem fonte própria: o dever geral de segurança, quando está no enquadramento
        for e in enquadramento:
            if e.norma_id == "LGPD-ART46":
                for d in e.trechos:
                    fontes[d.doc_id] = f"{d.fonte}, {d.dispositivo}: {d.trecho}"
    return fontes


def validar_justificativa(texto: str, citacoes: list[str], fontes: dict[str, str]) -> str | None:
    """Motivo da recusa, ou None se pode ser usada."""
    if not citacoes or any(c not in fontes for c in citacoes):
        return "cita fonte que não foi fornecida"
    if not 20 <= len(texto) <= 500:
        return "tamanho fora do esperado"
    citado = " ".join(fontes[c] for c in citacoes)
    for n in re.findall(r"\bart(?:igo|\.)?\s*(\d+)", texto, flags=re.I):
        if not re.search(rf"\bArt\.?\s*{n}(?!\d)", citado):
            return "menciona artigo que não está nas fontes citadas"
    for n in re.findall(r"\b(?:lei|resolu[cç][aã]o|decreto)\D{0,25}?(\d{1,2}\.\d{3}|\d+/\d{4})", texto, flags=re.I):
        if n not in citado:
            return "menciona norma que não está nas fontes citadas"
    if re.search(r"`|\b(sudo|powershell|cmd|rm -|iptables)\b|https?://", texto, flags=re.I):
        return "contém comando ou endereço"
    if re.search(r"\b\d+\s*(horas?|dias?)\b", texto) and not any(p in citado for p in re.findall(r"\b\d+\s*(?:horas?|dias?)\b", texto)):
        return "menciona prazo que não está nas fontes citadas"
    return None


def justificar(acoes: list[Acao], enquadramento: list[Enquadramento], relato: str, config, avisos: list[str]) -> bool:
    pedidos = []
    for a in [a for a in acoes if a.horizonte != "prevencao"][:COM_JUSTIFICATIVA]:
        fontes = fontes_da_acao(a, enquadramento)
        if fontes:
            pedidos.append((a, fontes))
    if not pedidos:
        return False
    try:
        respostas = modelo.justificar(relato, [(a.catalogo_id, a.texto, f) for a, f in pedidos], config)
    except modelo.ModeloIndisponivel as exc:
        avisos.append(f"modelo indisponível ({exc}); plano entregue sem justificativas geradas")
        return False
    recusadas = 0
    for a, fontes in pedidos:
        item = respostas.get(a.catalogo_id)
        if item is None:
            continue
        motivo = validar_justificativa(item.justificativa.strip(), item.citacoes, fontes)
        if motivo:
            recusadas += 1
            avisos.append(f"justificativa de {a.catalogo_id} recusada: {motivo}")
        else:
            a.justificativa = Justificativa(texto=item.justificativa.strip(), citacoes=item.citacoes)
    return True


def recomendar(entrada: EntradaRecomendar, config) -> SaidaRecomendar:
    inicio = time.monotonic()
    avisos: list[str] = []
    relato, _ = mascarar(entrada.relato_mascarado)  # de novo, caso o chamador mande o texto original
    c = entrada.classificacao
    meio = selecao.meio_de_pagamento(entrada.contexto.meio_pagamento, relato)
    plano = selecao.selecionar(c, meio)
    catalogo = selecao.catalogo()
    consulta = " ".join([relato, c.tipo or ""] + [catalogo["por_id"][i]["texto"] for i, _ in plano["acoes"][:5]])
    enquadramento = enquadrar(entrada, [i for i, _ in plano["acoes"]], consulta, avisos)
    exibidas = {e.norma_id for e in enquadramento}

    acoes = []
    for ordem, (i, horizonte) in enumerate(plano["acoes"], 1):
        a = catalogo["por_id"][i]
        acoes.append(Acao(catalogo_id=i, horizonte=horizonte, ordem=ordem, texto=a["texto"], porque=a.get("porque") or a.get("motivo"),
                          condicao=a.get("condicao"), quem_executa=a.get("quem_executa"), prazo=a.get("prazo"),
                          como_verificar=a.get("como_verificar"), irreversivel=bool(a.get("irreversivel")), verificar=bool(a.get("verificar")),
                          normas=[n for n in a.get("normas", []) if n in exibidas],
                          apoio=[Documento(**d) for d in rag.apoio_da_acao(a)], justificativa=None))

    motor, usado = "regras", None
    if config.motor != "regras" and c.estado == "classificado" and c.familia != "F0":
        if justificar(acoes, enquadramento, relato, config, avisos):
            motor, usado = "regras+modelo", config.modelo

    complementar, referencias = [], []
    if c.estado == "classificado" and c.familia != "F0":
        categorias = rag.categorias_do_caso(c.familia, c.tipos_identificados)
        citados = {d.doc_id for e in enquadramento for d in e.trechos}
        complementar = [Documento(**d) for d in rag.leitura_complementar(categorias, consulta, citados)]
        referencias = [Documento(**d) for d in rag.referencias_do_dicionario(categorias, {d.doc_id for a in acoes for d in a.apoio})]

    valor = entrada.score.valor if entrada.score else None
    escalonar = valor is not None and (valor >= 80 or (valor >= 55 and "dados_pessoais" in c.dimensoes_impacto))
    return SaidaRecomendar(
        protocolo=entrada.protocolo, playbook=plano["playbook"], variante=plano["variante"], motivo_do_plano=plano["motivo"],
        acoes=acoes, nao_faca=[NaoFaca(catalogo_id=i, texto=catalogo["por_id"][i]["texto"]) for i in plano["nao_faca"]],
        enquadramento=enquadramento,
        base_de_apoio=BaseDeApoio(aviso=AVISO_APOIO, leitura_complementar=complementar, referencias_instrucionais=referencias),
        escalonar=escalonar,
        meta=MetaRecomendar(motor=motor, modelo=usado, catalogo=catalogo["versao"], base=rag.base()["versao"],
                            tempo_ms=int((time.monotonic() - inicio) * 1000), avisos=avisos))
