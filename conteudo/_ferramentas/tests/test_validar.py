"""O conteúdo versionado passa no validador e cada defeito injetado é detectado."""
import copy

import pytest

import validar


@pytest.fixture(scope="module")
def docs():
    carregados, erros = validar.carregar_conteudo()
    assert erros == []
    return carregados


def test_conteudo_valido(docs):
    assert validar.validar(docs) == []


def test_main_sai_com_zero():
    assert validar.main([]) == 0


def test_inject_defects_sai_com_zero():
    assert validar.main(["--inject-defects"]) == 0


@pytest.mark.parametrize("nome,mutar", validar._defeitos(), ids=[n for n, _ in validar._defeitos()])
def test_cada_defeito_e_detectado(docs, nome, mutar):
    copia = copy.deepcopy(docs)
    mutar(copia)
    assert validar.validar(copia), f"defeito não detectado: {nome}"


def test_familias_f0_a_f8(docs):
    codigos = sorted(f["codigo"] for f in docs["taxonomia/taxonomia.json"]["familias"])
    assert codigos == [f"F{i}" for i in range(9)]


def test_norma_fora_dos_referenciais_exige_verificar(docs):
    for n in docs["normas/normas.json"]["normas"]:
        if not n["nos_referenciais"]:
            assert n["verificar"], n["id"]
