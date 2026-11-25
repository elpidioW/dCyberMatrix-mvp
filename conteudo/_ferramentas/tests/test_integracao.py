"""Validação de ponta a ponta: linha de comando, arquivos em disco e regeneração."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

import referencia_score as ref
import validar

FERRAMENTAS = Path(validar.__file__).resolve().parent
VALIDAR = FERRAMENTAS / "validar.py"


def rodar(*args, cwd=None):
    return subprocess.run([sys.executable, str(VALIDAR), *args], capture_output=True, text=True,
                          encoding="utf-8", cwd=cwd, timeout=120)


def test_linha_de_comando_sai_com_zero_de_qualquer_pasta(tmp_path):
    r = rodar(cwd=tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert r.stdout.startswith("OK:")
    assert "aviso" not in r.stdout


def test_linha_de_comando_inject_defects(tmp_path):
    r = rodar("--inject-defects", cwd=tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "NÃO DETECTADO" not in r.stdout


def test_os_tres_defeitos_pedidos_estao_cobertos():
    nomes = " | ".join(n for n, _ in validar._defeitos())
    assert "inexistente" in nomes          # id quebrado
    assert "peso" in nomes                 # peso errado
    assert "float" in nomes                # float no lugar de Decimal


@pytest.fixture()
def copia(tmp_path):
    destino = tmp_path / "conteudo"
    shutil.copytree(validar.CONTEUDO, destino, ignore=shutil.ignore_patterns("_ferramentas", "__pycache__"))
    return destino


def test_arquivo_quebrado_em_disco_faz_falhar(copia):
    caminho = copia / "score" / "regra-score.json"
    doc = json.loads(caminho.read_text(encoding="utf-8"))
    doc["fatores"][0]["peso"] = "0.40"
    caminho.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    assert validar.validar_tudo(copia)


def test_arquivo_ausente_faz_falhar(copia):
    (copia / "playbooks" / "catalogo.json").unlink()
    assert any("ausente" in e for e in validar.validar_tudo(copia))


def test_json_invalido_faz_falhar(copia):
    (copia / "taxonomia" / "taxonomia.json").write_text("{ não é json", encoding="utf-8", newline="\n")
    assert any("JSON inválido" in e for e in validar.validar_tudo(copia))


def test_regenerar_nao_muda_o_que_esta_versionado(copia, monkeypatch):
    antes = {p: p.read_bytes() for p in copia.rglob("*.json")}
    monkeypatch.setattr(ref, "CONTEUDO", copia)
    ref.regenerar()
    depois = {p: p.read_bytes() for p in copia.rglob("*.json")}
    mudaram = [p.name for p in antes if antes[p] != depois[p]]
    assert mudaram == [], f"rode referencia_score.py --regenerar e versione: {mudaram}"


def test_nenhum_aviso_pendente():
    validar.AVISOS.clear()
    assert validar.validar_tudo() == []
    assert validar.AVISOS == set()
