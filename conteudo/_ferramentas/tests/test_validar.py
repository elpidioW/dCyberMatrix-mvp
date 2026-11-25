"""O conteúdo versionado passa no validador e cada defeito injetado é detectado."""
import copy

import pytest

import validar

DEFEITOS = validar._defeitos()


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


@pytest.mark.parametrize("nome,verificar", DEFEITOS, ids=[n for n, _ in DEFEITOS])
def test_cada_defeito_e_detectado(docs, nome, verificar):
    assert verificar(copy.deepcopy(docs)), f"defeito não detectado: {nome}"


def test_defeitos_nao_alteram_o_original(docs):
    antes = copy.deepcopy(docs)
    for _, verificar in DEFEITOS:
        verificar(copy.deepcopy(docs))
    assert docs == antes


def test_familias_f0_a_f8(docs):
    codigos = sorted(f["codigo"] for f in docs["taxonomia/taxonomia.json"]["familias"])
    assert codigos == [f"F{i}" for i in range(9)]


def test_norma_fora_dos_referenciais_exige_verificar(docs):
    for n in docs["normas/normas.json"]["normas"]:
        if not n["nos_referenciais"]:
            assert n["verificar"], n["id"]


def test_json_sem_schema_e_erro(tmp_path):
    for rel in validar.ARQUIVOS:
        destino = tmp_path / rel
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes((validar.CONTEUDO / rel).read_bytes())
    (tmp_path / "solto.json").write_text("{}\n", encoding="utf-8")
    _, erros = validar.carregar_conteudo(tmp_path)
    assert any("solto.json" in e for e in erros)


def test_crlf_e_bom_sao_erros(tmp_path):
    arquivo = tmp_path / "x.json"
    arquivo.write_bytes(b"\xef\xbb\xbf{}\r\n")
    _, erros = validar.ler_texto(arquivo)
    assert any("BOM" in e for e in erros)
    assert any("CR" in e for e in erros)
