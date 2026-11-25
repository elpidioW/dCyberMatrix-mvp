"""A referência do score não pode usar ponto flutuante nem round()."""
import ast
from pathlib import Path

import referencia_score

FONTE = Path(referencia_score.__file__).read_text(encoding="utf-8")
ARVORE = ast.parse(FONTE)


def nomes_chamados():
    for no in ast.walk(ARVORE):
        if isinstance(no, ast.Call) and isinstance(no.func, ast.Name):
            yield no.func.id


def test_sem_float():
    assert "float" not in set(nomes_chamados())


def test_sem_round():
    assert "round" not in set(nomes_chamados())


def test_sem_literal_de_ponto_flutuante():
    literais = [no.value for no in ast.walk(ARVORE)
                if isinstance(no, ast.Constant) and isinstance(no.value, float)]
    assert literais == []


def test_arredondamento_meio_para_cima():
    assert "ROUND_HALF_UP" in FONTE
    modos = {"ROUND_HALF_EVEN", "ROUND_HALF_DOWN", "ROUND_DOWN", "ROUND_CEILING", "ROUND_FLOOR", "ROUND_UP"}
    assert not any(m in FONTE for m in modos)
