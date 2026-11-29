"""Seleção das ações, **por regra**, a partir dos playbooks e do catálogo de `conteudo/`. O modelo não escolhe ação.

Segue `gatilho`, `primeira_acao`, `variantes`, `nao_faca` e `prevencao` de playbooks/catalogo.json e
`abstencao.acoes_permitidas` da taxonomia. Ação com `condicao` em texto livre é entregue com a condição visível:
a pipeline não tenta decidi-la. Onde o conteúdo não tem playbook (F5, F6, F8 e tentativas sem playbook), usa as
ações gerais; essa escolha é desta implementação e precisa ser validada.
"""

import json
from functools import lru_cache

from . import conteudo
from .contrato import Classificacao

HORIZONTES = ("contingencia", "intervencao", "depois")
MAX_PREVENCAO = 4


@lru_cache(maxsize=1)
def catalogo() -> dict:
    dados = json.loads((conteudo.CONTEUDO / "playbooks" / "catalogo.json").read_text(encoding="utf-8"))
    dados["por_id"] = {a["catalogo_id"]: a for a in dados["acoes"]}
    dados["pb"] = {p["id"]: p for p in dados["playbooks"]}
    return dados


def meio_de_pagamento(contexto_meio: str | None, relato: str) -> str | None:
    texto = f"{contexto_meio or ''} {relato}".lower()
    if contexto_meio:
        texto = contexto_meio.lower()
    for meio in ("boleto", "pix", "cartao", "cartão", "ted", "transferencia", "transferência"):
        if meio in texto:
            return meio.replace("ã", "a").replace("ê", "e")
    return None


def _ransomware(c: Classificacao) -> bool:
    return "ransomware_ativo" in c.condicoes_piso or (c.tipo or "").lower() == "ransomware" or \
        any(t.id == "1.1.4" and t.situacao != "suspeito" for t in c.tipos_identificados)


def escolher_playbook(c: Classificacao, meio: str | None) -> tuple[str | None, str | None]:
    """(id do playbook, id da variante). A ordem resolve quando mais de um gatilho vale."""
    f, e, dims = c.familia, c.estagio, set(c.dimensoes_impacto)
    confirmado = e in ("E3", "E4")
    if f == "F2" and confirmado:
        return "PB-RAN", None
    if f in ("F1", "F2", "F3", "F7") and e == "E4" and ("financeiro" in dims or f == "F7"):
        return "PB-PIX-BOLETO", None
    if (f == "F4" and confirmado) or (f == "F5" and confirmado and "dados_pessoais" in dims and "confidencialidade" in dims and e == "E4"):
        return "PB-VAZ", None
    if (f == "F1" and e == "E3") or (f == "F3" and confirmado):
        return "PB-SEN", None
    if f in ("F1", "F7") and e in ("E1", "E2") and meio in ("pix", "boleto"):
        return "PB-PIX-BOLETO", "sem-pagamento"
    if f == "F1" and e == "E2":
        return "PB-SEN", "so-clique"
    return None, None


def selecionar(c: Classificacao, meio: str | None) -> dict:
    """{'playbook', 'variante', 'acoes': [(id, horizonte)], 'nao_faca': [id], 'motivo'}."""
    cat = catalogo()
    gerais_nao_faca = ["GER-N01", "GER-N02", "GER-N03"]

    def pronto(ids_horizonte, playbook=None, variante=None, nao_faca=None, motivo=""):
        vistos, acoes = set(), []
        for i, h in ids_horizonte:
            a = cat["por_id"].get(i)
            if a is None or i in vistos or (a.get("meios_pagamento") and meio not in a["meios_pagamento"]):
                continue  # ação de um meio de pagamento específico só entra quando o meio é conhecido e é esse
            vistos.add(i)
            acoes.append((i, h))
        return {"playbook": playbook, "variante": variante, "acoes": acoes, "nao_faca": nao_faca or gerais_nao_faca, "motivo": motivo}

    if c.estado == "inconclusivo":
        permitidas = conteudo.taxonomia()["abstencao"]["acoes_permitidas"]
        hipoteses = set(c.abstencao.hipoteses if c.abstencao else [])
        ids = [i for i in permitidas if i != "GER-07" or hipoteses & {"F5", "F6"}]
        return pronto([(i, "contingencia") for i in ids], motivo="caso inconclusivo: só ações que valem para qualquer hipótese")
    if c.familia == "F0":
        return pronto([("GER-05", "contingencia")], motivo="sem ameaça identificada")

    pb_id, variante = escolher_playbook(c, meio)
    prevencao = [a["catalogo_id"] for a in cat["acoes"] if a["tipo"] == "prevencao" and c.familia in (a.get("familias") or [])]
    if pb_id:
        pb = cat["pb"][pb_id]
        if variante:
            v = next(v for v in pb["variantes"] if v["id"] == variante)
            ids = [(i, "contingencia") for i in v["acoes"]] + [("GER-02", "contingencia"), ("GER-03", "contingencia")]
            ids += [(i, "prevencao") for i in v["prevencao"][:MAX_PREVENCAO]]
            return pronto(ids, pb_id, variante, pb["nao_faca"], f"variante '{variante}' do playbook {pb_id}")
        ids = [(i, h) for h in HORIZONTES for i in pb["acoes"].get(h, [])]
        if pb_id == "PB-RAN" and not _ransomware(c):
            ids = [(i, h) for i, h in ids if i in ("RAN-C01", "RAN-C03")] + [("GER-03", "contingencia")]
            prev = prevencao
        else:
            prev = pb["prevencao"]
        primeira = pb["primeira_acao"]
        for cond in pb.get("primeira_acao_condicional", []):  # só a condição que a pipeline sabe verificar: meio Pix
            if "Pix" in cond["condicao"] and meio == "pix":
                primeira = cond["acao"]
        ids.sort(key=lambda x: x[0] != primeira)
        ids += [(i, "prevencao") for i in prev[:MAX_PREVENCAO]]
        return pronto(ids, pb_id, None, pb["nao_faca"], f"gatilho do playbook {pb_id} ({c.familia}, {c.estagio})")

    if c.familia in ("F5", "F6"):
        base_ids = ["GER-07", "GER-03"]
    elif c.familia == "F8":
        base_ids = ["GER-08", "GER-09", "GER-03"]
    else:
        base_ids = ["GER-01", "GER-02", "GER-03"]
    ids = [(i, "contingencia") for i in base_ids] + [(i, "prevencao") for i in prevencao[:MAX_PREVENCAO]]
    return pronto(ids, motivo=f"sem playbook para {c.familia} em {c.estagio}: ações gerais")
