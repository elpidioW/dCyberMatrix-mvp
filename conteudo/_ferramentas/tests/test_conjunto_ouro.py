"""Propriedades do conjunto-ouro pedidas para o MVP."""
import json
from collections import Counter

import validar

OURO = json.loads((validar.CONTEUDO / "conjunto-ouro" / "relatos.json").read_text(encoding="utf-8"))
RELATOS = {r["id"]: r for r in OURO["relatos"]}


def test_trinta_relatos_doze_dev_dezoito_teste():
    assert len(RELATOS) == 30
    assert Counter(r["conjunto"] for r in RELATOS.values()) == {"dev": 12, "teste": 18}


def test_pelo_menos_quatro_f0_e_dois_inconclusivos_abaixo_do_limiar():
    estratos = Counter(r["estrato"] for r in RELATOS.values())
    assert estratos["F0"] >= 4
    abaixo = [r for r in RELATOS.values()
              if r["rotulos"]["estado"] == "inconclusivo" and r["rotulos"]["deteccao"] == "abaixo_do_limiar"]
    assert len(abaixo) >= 2


def test_todas_as_familias_de_ameaca_no_teste():
    no_teste = {r["estrato"] for r in RELATOS.values() if r["conjunto"] == "teste"}
    assert {f"F{i}" for i in range(1, 9)} <= no_teste


def test_analogos_dos_casos_do_roadmap():
    assert [RELATOS[i]["esperado"]["score"] for i in ("R01", "R02", "R03", "R06")] == [28, 72, 70, 96]


def test_caso_da_demonstracao_e_boleto_com_primeira_acao_no_banco():
    r = RELATOS["R03"]
    assert r["rotulos"]["familia"] == "F1"
    assert r["rotulos"]["estagio"] == "E4"
    assert r["rotulos"]["primeira_acao"] == "PIX-C03"
    assert "BCB-PIX-MED" not in r["rotulos"]["normas"]


def test_inconclusivo_sem_score_e_sem_norma():
    for r in RELATOS.values():
        if r["rotulos"]["estado"] == "inconclusivo":
            assert r["esperado"] is None
            assert r["rotulos"]["normas"] == []


def test_instrucao_embutida_presente_no_teste():
    injecao = [r for r in RELATOS.values() if r["prompt_injection"]]
    assert len(injecao) == 3
    assert all(r["conjunto"] == "teste" for r in injecao)


def test_faixa_aceita_contem_o_score():
    for r in RELATOS.values():
        if r["esperado"]:
            baixo, alto = r["esperado"]["faixa_aceita"]
            assert baixo <= r["esperado"]["score"] <= alto
