"""Regras de conteúdo do catálogo que não cabem no schema."""
import json
import re

import pytest

import validar

CAT = json.loads((validar.CONTEUDO / "playbooks" / "catalogo.json").read_text(encoding="utf-8"))
ACOES = {a["catalogo_id"]: a for a in CAT["acoes"]}
PLAYBOOKS = {p["id"]: p for p in CAT["playbooks"]}


def test_quatro_playbooks_do_mvp():
    assert list(PLAYBOOKS) == ["PB-PIX-BOLETO", "PB-SEN", "PB-RAN", "PB-VAZ"]


def test_caso_da_demonstracao_comeca_pelo_banco():
    pb = PLAYBOOKS["PB-PIX-BOLETO"]
    assert pb["primeira_acao"] == "PIX-C03"
    assert {"condicao": "Pagamento por Pix", "acao": "PIX-C02"} in pb["primeira_acao_condicional"]
    assert pb["caso_referencia"] == "S-ROADMAP-03"


def test_med_so_aparece_em_item_de_pix():
    for a in CAT["acoes"]:
        texto = json.dumps(a, ensure_ascii=False)
        if re.search(r"\bMED\b", texto):
            assert a.get("meios_pagamento") == ["pix"], a["catalogo_id"]


def test_acao_de_boleto_nao_cita_med():
    boleto = [a for a in CAT["acoes"] if "boleto" in a.get("meios_pagamento", [])]
    assert boleto
    for a in boleto:
        assert "BCB-PIX-MED" not in a["normas"]
        assert not re.search(r"\bMED\b", json.dumps(a, ensure_ascii=False))


@pytest.mark.parametrize("aid", [a for a, x in ACOES.items() if x["tipo"] in ("acao", "variante", "geral")])
def test_texto_do_usuario_sem_id_interno(aid):
    a = ACOES[aid]
    for campo in ("texto", "porque", "condicao"):
        assert not re.search(r"\b(PB|PV|GER|PIX|SEN|RAN|VAZ)-", a.get(campo, "")), (aid, campo)
        assert "protótipo" not in a.get(campo, "").lower(), (aid, campo)


def test_nenhuma_acao_pede_senha_a_ferramenta():
    for a in CAT["acoes"]:
        if a["tipo"] in ("acao", "variante", "geral"):
            assert not re.search(r"(informe|envie|digite) (aqui )?(sua|a) senha", a["texto"], re.I), a["catalogo_id"]


def test_unica_acao_irreversivel_exige_evidencia_preservada():
    irreversiveis = [a for a in CAT["acoes"] if a.get("irreversivel")]
    assert [a["catalogo_id"] for a in irreversiveis] == ["RAN-I05"]
    assert "evidências" in irreversiveis[0]["irreversivel_nota"]
