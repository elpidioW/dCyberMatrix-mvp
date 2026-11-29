"""Busca por semelhança (embeddings) nas referências instrucionais. Opcional; roda em CPU, na máquina do serviço.

Modelo: MiniLM multilíngue, que aproxima relato em português de textos em inglês. Serve **só** para o bloco
`base_de_apoio.sugestoes_por_semelhanca`: não altera ações, normas, selos nem justificativas. O serviço nunca baixa o
modelo (`local_files_only`): o download é feito por `ferramentas/gerar_indice.py`.
"""

import hashlib
import os
import threading
from functools import lru_cache
from pathlib import Path

from . import conteudo, rag

MODELO = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
INDICE = conteudo.PIPELINE / "dados" / "indice_minilm.npz"
ORIGEM = "semelhança de texto (MiniLM, não validada)"


class Indisponivel(RuntimeError):
    pass


def pasta_dos_modelos() -> str:
    return os.environ.get("PIPELINE_MODELOS_DIR") or str(Path.home() / ".cache" / "dcybermatrix" / "modelos")


def textos_indexados() -> dict[str, str]:
    """Referências instrucionais com algo a comparar: trecho ou, sem ele, o título (quem não tem nenhum fica de fora)."""
    saida = {}
    for i, d in rag.base()["docs"].items():
        if d["camada"] == "instrucional" and (d.get("texto") or d.get("titulo")):
            saida[i] = " ".join(x for x in (d.get("titulo"), d.get("texto")) if x)
    return saida


def assinatura(textos: dict[str, str]) -> str:
    """Muda quando a base muda: um índice desatualizado não é usado."""
    h = hashlib.sha256(MODELO.encode())
    for i in sorted(textos):
        h.update(f"{i}\0{textos[i]}\0".encode())
    return h.hexdigest()


def codificador(somente_local: bool = True):
    try:
        from fastembed import TextEmbedding
    except ImportError as exc:
        raise Indisponivel("biblioteca fastembed não instalada (requirements-embeddings.txt)") from exc
    try:
        return TextEmbedding(MODELO, cache_dir=pasta_dos_modelos(), local_files_only=somente_local)
    except Exception as exc:  # noqa: BLE001
        raise Indisponivel(f"modelo não encontrado em {pasta_dos_modelos()} (rode ferramentas/gerar_indice.py)") from exc


_trava = threading.Lock()


@lru_cache(maxsize=1)
def _carregar():
    try:
        import numpy as np
    except ImportError as exc:
        raise Indisponivel("numpy não instalado (requirements-embeddings.txt)") from exc
    if not INDICE.exists():
        raise Indisponivel("índice ausente (rode ferramentas/gerar_indice.py)")
    dados = np.load(INDICE, allow_pickle=False)
    if str(dados["assinatura"]) != assinatura(textos_indexados()):
        raise Indisponivel("índice desatualizado em relação à base (rode ferramentas/gerar_indice.py)")
    return np, [str(i) for i in dados["ids"]], dados["vetores"], codificador()


def estado() -> str:
    try:
        _carregar()
        return "ok"
    except Indisponivel as exc:
        return str(exc)


def sugerir(consulta: str, excluir: set[str], software: bool, quantos: int = 5) -> list[dict]:
    """As referências mais parecidas com a consulta, no máximo duas por fonte. Sem limiar de nota: não foi calibrado."""
    np, ids, vetores, modelo = _carregar()
    with _trava:
        q = np.asarray(next(iter(modelo.embed([consulta[:4000]]))), dtype="float32")
    notas = vetores @ (q / (np.linalg.norm(q) or 1.0))
    docs = rag.base()["docs"]
    por_fonte: dict[str, int] = {}
    saida = []
    for k in np.argsort(-notas, kind="stable"):
        i = ids[k]
        ref = docs[i]["ref"]
        if i in excluir or (not software and ref in rag.FONTES_DE_SOFTWARE) or por_fonte.get(ref, 0) >= 2:
            continue
        por_fonte[ref] = por_fonte.get(ref, 0) + 1
        saida.append(rag.documento(i, "", ORIGEM))
        if len(saida) == quantos:
            break
    return saida
