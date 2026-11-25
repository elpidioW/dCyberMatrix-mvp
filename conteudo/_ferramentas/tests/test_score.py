"""Testes unitários da regra do score e do fator M (referencia_score.py).

Os testes de M usam perguntas sintéticas para isolar cada regra; os casos com
as 25 perguntas reais ficam em score/casos-teste.json e são conferidos pelo
validador.
"""
import json
from decimal import Decimal

import pytest

import referencia_score as ref

FATORES_SENHA = {"I": 3, "E": 3, "D": 2, "A": 1, "U": 3}


@pytest.fixture(scope="module")
def regra():
    doc = json.loads((ref.CONTEUDO / "score" / "regra-score.json").read_text(encoding="utf-8"))
    return ref.carregar_regra(doc)


def score(regra, fatores, M="1.00", familia="F1", condicoes=()):
    return ref.calcular_score(regra, familia=familia, fatores=fatores, M=M, condicoes=condicoes)


def vetor(i, e, d, a, u):
    return {"I": i, "E": e, "D": d, "A": a, "U": u}


# ------------------------------------------------------------ score

@pytest.mark.parametrize("fatores,M,cond,final,faixa", [
    (vetor(2, 1, 0, 1, 1), "1.00", [], 28, "baixo"),
    (vetor(3, 3, 2, 1, 3), "1.15", [], 72, "alto"),
    (vetor(3, 4, 1, 2, 4), "1.00", ["perda_financeira_em_andamento"], 70, "alto"),
    (vetor(4, 4, 4, 3, 4), "1.00", ["ransomware_ativo"], 96, "critico"),
])
def test_quatro_casos_do_roadmap(regra, fatores, M, cond, final, faixa):
    r = score(regra, fatores, M, condicoes=cond)
    assert (r["final"], r["faixa"]) == (final, faixa)


def test_arredondamento_meio_para_cima(regra):
    assert score(regra, vetor(2, 1, 0, 1, 1))["bruto"] == "27.5"
    assert score(regra, vetor(2, 1, 0, 1, 1))["final"] == 28
    r = score(regra, FATORES_SENHA)
    assert r["bruto"] == "62.5"
    assert r["final"] == 63  # round() do Python daria 62


def test_valores_exatos_que_o_float_erra(regra):
    assert score(regra, vetor(3, 1, 2, 1, 1), "1.10")["final"] == 50  # float: 49,4999…
    assert score(regra, vetor(1, 2, 4, 2, 4))["final"] == 58  # float: 57,4999…


@pytest.mark.parametrize("valor,faixa", [
    (0, "baixo"), (29, "baixo"), (30, "moderado"), (54, "moderado"),
    (55, "alto"), (79, "alto"), (80, "critico"), (100, "critico"),
])
def test_bordas_das_faixas(regra, valor, faixa):
    assert ref.faixa_de(regra, valor) == faixa


def test_faixa_fora_de_0_a_100(regra):
    with pytest.raises(ref.EntradaInvalida):
        ref.faixa_de(regra, 101)


@pytest.mark.parametrize("condicao,minimo", [
    ("ransomware_ativo", 80),
    ("vazamento_sensivel_confirmado", 70),
    ("perda_financeira_em_andamento", 60),
])
def test_cada_piso_sobe_o_score(regra, condicao, minimo):
    r = score(regra, vetor(1, 1, 0, 1, 1), familia="F2", condicoes=[condicao])
    assert r["arredondado"] < minimo
    assert r["final"] == minimo
    assert r["piso_efetivo"] == condicao


def test_piso_nao_baixa_score_maior(regra):
    r = score(regra, vetor(4, 4, 4, 3, 4), familia="F2", condicoes=["ransomware_ativo"])
    assert r["final"] == 96
    assert r["piso_efetivo"] is None


def test_dois_pisos_vale_o_maior(regra):
    r = score(regra, vetor(1, 1, 0, 1, 1), familia="F2",
              condicoes=["perda_financeira_em_andamento", "ransomware_ativo"])
    assert r["final"] == 80


def test_teto_de_f0(regra):
    r = score(regra, vetor(0, 1, 2, 2, 2), familia="F0")
    assert r["arredondado"] == 29
    assert r["final"] == 15
    assert r["teto_familia_aplicado"] is True


def test_teto_de_f0_vem_depois_do_piso(regra):
    r = score(regra, vetor(0, 1, 0, 0, 0), familia="F0", condicoes=["perda_financeira_em_andamento"])
    assert r["final"] == 15


def test_teto_nao_vale_para_outras_familias(regra):
    assert score(regra, vetor(0, 1, 2, 2, 2), familia="F1")["final"] == 29


def test_limite_de_100(regra):
    r = score(regra, vetor(4, 4, 4, 4, 4), "1.15", familia="F2")
    assert r["bruto"] == "115"
    assert r["final"] == 100
    assert r["limite_aplicado"] is True


def test_m_multiplica_antes_de_arredondar(regra):
    assert score(regra, vetor(2, 1, 0, 1, 1), "1.10")["bruto"] == "30.25"


@pytest.mark.parametrize("M", [1.15, 1, True, None])
def test_m_que_nao_e_texto_e_recusado(regra, M):
    with pytest.raises(ref.EntradaInvalida):
        score(regra, FATORES_SENHA, M)


@pytest.mark.parametrize("M", ["0.89", "1.16"])
def test_m_fora_da_faixa_e_recusado(regra, M):
    with pytest.raises(ref.EntradaInvalida):
        score(regra, FATORES_SENHA, M)


@pytest.mark.parametrize("fatores", [
    vetor(5, 0, 0, 0, 0), vetor(-1, 0, 0, 0, 0), vetor(True, 0, 0, 0, 0),
    {"I": 1, "E": 1, "D": 1, "A": 1}, {"I": 1, "E": 1, "D": 1, "A": 1, "U": "1"},
])
def test_fator_invalido_e_recusado(regra, fatores):
    with pytest.raises(ref.EntradaInvalida):
        score(regra, fatores)


def test_condicao_desconhecida_e_recusada(regra):
    with pytest.raises(ref.EntradaInvalida):
        score(regra, FATORES_SENHA, condicoes=["sequestro_de_dados"])


# ------------------------------------------------------------ fator M

def perguntas_simples(n=5, critica=None, familias_critica=("F2",), na=None):
    """n perguntas de peso 1, função PR; opcionalmente uma crítica e uma que admite 'Não se aplica'."""
    qs = []
    for i in range(1, n + 1):
        qid = f"Q{i:02d}"
        qs.append({
            "id": qid, "funcao": "PR", "peso": 1,
            "critica": qid == critica,
            "familias": list(familias_critica) if qid == critica else ["F1"],
            "admite_nao_se_aplica": qid == na,
        })
    return qs


def form(respostas, idade=0, apresentadas=None):
    f = {"idade_dias": idade, "respostas": respostas}
    if apresentadas:
        f["apresentadas"] = apresentadas
    return f


@pytest.mark.parametrize("niveis,m,M", [
    ([0, 0, 0, 0, 0], "0.00", "1.15"),
    ([4, 4, 0, 0, 0], "0.40", "1.05"),
    ([4, 4, 4, 0, 0], "0.60", "1.00"),
    ([4, 4, 4, 4, 0], "0.80", "0.95"),
    ([4, 4, 4, 4, 4], "1.00", "0.90"),
])
def test_fronteiras_de_m(regra, niveis, m, M):
    resp = {f"Q{i:02d}": n for i, n in enumerate(niveis, 1)}
    r = ref.calcular_M(regra, perguntas_simples(), form(resp), "F1")
    assert (r["m"], r["M"], r["motivo"]) == (m, M, "calculado")


def test_arredondamento_de_m_que_o_float_erra(regra):
    qs = [{"id": "Q01", "funcao": "RC", "peso": 3, "critica": False, "familias": ["F2"]},
          {"id": "Q02", "funcao": "PR", "peso": 47, "critica": False, "familias": ["F1"]}]
    r = ref.calcular_M(regra, qs, form({"Q01": "nao_sei", "Q02": 4}), "F1")
    assert r["m"] == "0.94"
    assert r["M"] == "0.92"  # 0,915 exato; em float, 0,91499… daria 0,91


def test_m_nao_e_arredondado_antes_de_calcular_M(regra):
    # m = 78/125 = 0,624 -> M = 1,15 − 0,156 = 0,994 -> 0,99.
    # Se m fosse arredondado antes (0,62), M seria 0,995 -> 1,00.
    qs = [{"id": "Q01", "funcao": "PR", "peso": 78, "critica": False, "familias": []},
          {"id": "Q02", "funcao": "PR", "peso": 47, "critica": False, "familias": []}]
    r = ref.calcular_M(regra, qs, form({"Q01": 4, "Q02": 0}), "F1")
    assert r["m"] == "0.62"
    assert r["M"] == "0.99"


def test_nao_sei_conta_como_respondida_e_vale_zero(regra):
    resp = {"Q01": "nao_sei", "Q02": 4, "Q03": 4, "Q04": 4, "Q05": 4}
    r = ref.calcular_M(regra, perguntas_simples(), form(resp), "F1")
    assert r["respondidas"] == 5
    assert r["m"] == "0.80"


def test_nao_se_aplica_sai_da_conta(regra):
    resp = {"Q01": "nao_se_aplica", "Q02": 4, "Q03": 4, "Q04": 4, "Q05": 4}
    r = ref.calcular_M(regra, perguntas_simples(na="Q01"), form(resp), "F1")
    assert (r["aplicaveis"], r["m"], r["M"]) == (4, "1.00", "0.90")


def test_nao_se_aplica_so_onde_e_admitido(regra):
    resp = {"Q01": "nao_se_aplica", "Q02": 4, "Q03": 4, "Q04": 4, "Q05": 4}
    with pytest.raises(ref.EntradaInvalida):
        ref.calcular_M(regra, perguntas_simples(), form(resp), "F1")


def test_piso_da_lacuna_critica_so_na_familia_ligada(regra):
    qs = perguntas_simples(critica="Q01", familias_critica=("F2",))
    resp = {"Q01": 1, "Q02": 4, "Q03": 4, "Q04": 4, "Q05": 4}
    ligada = ref.calcular_M(regra, qs, form(resp), "F2")
    outra = ref.calcular_M(regra, qs, form(resp), "F1")
    assert ligada["M"] == "1.05" and ligada["piso_aplicado_por"] == ["Q01"]
    assert outra["M"] == "0.94" and outra["piso_aplicado_por"] == []
    assert outra["lacunas_criticas"] == ["Q01"]


@pytest.mark.parametrize("resposta,lacuna", [(0, True), (1, True), ("nao_sei", True), (2, False)])
def test_o_que_conta_como_lacuna_critica(regra, resposta, lacuna):
    qs = perguntas_simples(critica="Q01", familias_critica=("F1",))
    resp = {"Q01": resposta, "Q02": 4, "Q03": 4, "Q04": 4, "Q05": 4}
    r = ref.calcular_M(regra, qs, form(resp), "F1")
    assert (r["lacunas_criticas"] == ["Q01"]) is lacuna


def test_piso_nao_baixa_M_maior(regra):
    qs = perguntas_simples(critica="Q01", familias_critica=("F1",))
    r = ref.calcular_M(regra, qs, form({f"Q{i:02d}": 0 for i in range(1, 6)}), "F1")
    assert r["M"] == "1.15"


def test_cobertura_80_exatos_calcula_e_79_nao(regra):
    qs = perguntas_simples(n=25, na="Q01")
    vinte = {f"Q{i:02d}": 4 for i in range(1, 21)}
    r80 = ref.calcular_M(regra, qs, form(vinte), "F1")
    assert (r80["respondidas"], r80["aplicaveis"], r80["motivo"]) == (20, 25, "calculado")
    dezenove = dict({"Q01": "nao_se_aplica"}, **{f"Q{i:02d}": 4 for i in range(2, 21)})
    r79 = ref.calcular_M(regra, qs, form(dezenove), "F1")
    assert (r79["respondidas"], r79["aplicaveis"]) == (19, 24)
    assert (r79["motivo"], r79["M"]) == ("cobertura_insuficiente", "1.00")


@pytest.mark.parametrize("idade,motivo,M", [(0, "calculado", "0.90"), (180, "calculado", "0.90"), (181, "vencido", "1.00")])
def test_validade_de_180_dias(regra, idade, motivo, M):
    resp = {f"Q{i:02d}": 4 for i in range(1, 6)}
    r = ref.calcular_M(regra, perguntas_simples(), form(resp, idade=idade), "F1")
    assert (r["motivo"], r["M"]) == (motivo, M)


def test_sem_formulario(regra):
    r = ref.calcular_M(regra, perguntas_simples(), None, "F1")
    assert (r["motivo"], r["M"], r["m"]) == ("sem_formulario", "1.00", None)


def test_so_as_apresentadas_entram_na_conta(regra):
    r = ref.calcular_M(regra, perguntas_simples(), form({"Q01": 4, "Q02": 0}, apresentadas=["Q01", "Q02"]), "F1")
    assert (r["aplicaveis"], r["m"], r["M"]) == (2, "0.50", "1.03")


def test_camada_2_liberada_a_partir_de_040(regra):
    def m_de(niveis):
        resp = {f"Q{i:02d}": n for i, n in enumerate(niveis, 1)}
        return ref.calcular_M(regra, perguntas_simples(), form(resp), "F1")["camada_2_liberada"]
    assert m_de([4, 4, 0, 0, 0]) is True   # 0,40
    assert m_de([4, 3, 0, 0, 0]) is False  # 0,35


def test_niveis_por_funcao(regra):
    qs = [{"id": "Q01", "funcao": "GV", "peso": 2, "critica": False, "familias": []},
          {"id": "Q02", "funcao": "PR", "peso": 1, "critica": False, "familias": []}]
    r = ref.calcular_M(regra, qs, form({"Q01": 2, "Q02": 4}), "F1")
    assert r["niveis_funcao"]["GV"] == "0.50"
    assert r["niveis_funcao"]["PR"] == "1.00"
    assert r["niveis_funcao"]["RC"] is None


@pytest.mark.parametrize("resp", [{"Q01": 5}, {"Q01": -1}, {"Q01": "sim"}, {"Q01": 2.0}, {"Q99": 4}])
def test_resposta_invalida_e_recusada(regra, resp):
    with pytest.raises(ref.EntradaInvalida):
        ref.calcular_M(regra, perguntas_simples(), form(resp), "F1")


def test_dec_recusa_float():
    with pytest.raises(ref.EntradaInvalida):
        ref.dec(0.1)
    assert ref.dec("0.1") == Decimal("0.1")
