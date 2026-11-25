"""Põe conteudo/_ferramentas no caminho de importação dos testes."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
