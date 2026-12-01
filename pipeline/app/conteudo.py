"""Leitura do conteúdo curado (conteudo/) e da lista de tipos (dados/tipos.json). Somente leitura."""

import json
from functools import lru_cache
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
CONTEUDO = PIPELINE.parent / "conteudo"


def _ler(caminho: Path):
    return json.loads(caminho.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def taxonomia() -> dict:
    return _ler(CONTEUDO / "taxonomia" / "taxonomia.json")


@lru_cache(maxsize=1)
def regra_score() -> dict:
    return _ler(CONTEUDO / "score" / "regra-score.json")


@lru_cache(maxsize=1)
def tipos() -> dict[str, str]:
    """{id: rótulo} das 103 categorias."""
    return {t["id"]: t["rotulo"] for t in _ler(PIPELINE / "dados" / "tipos.json")["tipos"]}


def limiar() -> float:
    return float(taxonomia()["abstencao"]["limiar_confianca"])
