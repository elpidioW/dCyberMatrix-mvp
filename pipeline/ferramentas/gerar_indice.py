#!/usr/bin/env python3
"""Baixa o MiniLM (se preciso) e gera `dados/indice_minilm.npz`. Rodar de novo sempre que a base do RAG mudar.

O índice guarda só identificadores e vetores, sem texto. O modelo fica fora do repositório
(PIPELINE_MODELOS_DIR, padrão ~/.cache/dcybermatrix/modelos).

Uso (a partir de pipeline/):  python ferramentas/gerar_indice.py
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import numpy as np  # noqa: E402

from app import semantica  # noqa: E402


def main() -> int:
    textos = semantica.textos_indexados()
    ids = sorted(textos)
    modelo = semantica.codificador(somente_local=False)
    inicio = time.monotonic()
    v = np.asarray(list(modelo.embed([textos[i] for i in ids], batch_size=16)), dtype="float32")
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    np.savez_compressed(semantica.INDICE, ids=np.asarray(ids), vetores=v, assinatura=np.asarray(semantica.assinatura(textos)))
    print(f"{len(ids)} referências indexadas em {time.monotonic() - inicio:.0f}s | {semantica.INDICE.name} "
          f"{semantica.INDICE.stat().st_size / 1e6:.1f} MB | modelo em {semantica.pasta_dos_modelos()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
