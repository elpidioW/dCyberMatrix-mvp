"""Propriedades do questionário Assess que a proposta de 24/11 afirma."""
import json

import validar

QUEST = json.loads((validar.CONTEUDO / "assess" / "questionario.json").read_text(encoding="utf-8"))
PERGUNTAS = {q["id"]: q for q in QUEST["perguntas"]}
TRIAGEM = next(c for c in QUEST["camadas"] if c["id"] == 1)["perguntas"]


def test_vinte_e_cinco_perguntas_peso_total_50():
    assert len(PERGUNTAS) == 25
    assert sum(q["peso"] for q in PERGUNTAS.values()) == 50


def test_criticas_sao_inventario_duas_etapas_e_backup_testado():
    assert sorted(q for q, p in PERGUNTAS.items() if p["critica"]) == ["Q05", "Q09", "Q23"]


def test_familias_das_criticas_conforme_24_11():
    assert PERGUNTAS["Q05"]["familias"] == ["F2", "F3", "F5", "F6"]
    assert PERGUNTAS["Q09"]["familias"] == ["F1", "F3", "F7"]
    assert PERGUNTAS["Q23"]["familias"] == ["F2"]


def test_triagem_tem_11_perguntas_cobre_as_seis_funcoes_e_as_criticas():
    assert len(TRIAGEM) == 11
    assert {PERGUNTAS[q]["funcao"] for q in TRIAGEM} == {"GV", "ID", "PR", "DE", "RS", "RC"}
    assert {"Q05", "Q09", "Q23"} <= set(TRIAGEM)


def test_peso_3_nos_controles_citados_em_24_11():
    # verificação em duas etapas, backup automático, backup testado, inventário, confirmação de pagamento
    assert all(PERGUNTAS[q]["peso"] == 3 for q in ("Q09", "Q14", "Q23", "Q05", "Q04"))


def test_campos_obrigatorios_para_o_calculo_do_m():
    for q in PERGUNTAS.values():
        for campo in ("id", "funcao", "peso", "critica", "familias", "lacuna", "acoes"):
            assert campo in q, (q["id"], campo)
