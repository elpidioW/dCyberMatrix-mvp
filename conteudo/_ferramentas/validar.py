#!/usr/bin/env python3
"""Validador do conteúdo curado do dCyberMatrix.

Uso:
    python conteudo/_ferramentas/validar.py                   # valida tudo
    python conteudo/_ferramentas/validar.py --inject-defects  # prova que as validações falham quando devem

Sai com código 0 quando não há erro e 1 quando há. Nenhuma chamada de rede:
os schemas se referenciam por $id e são resolvidos a partir de conteudo/_schemas/.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path
from typing import Any, Callable, Iterator

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

CONTEUDO = Path(__file__).resolve().parents[1]
SCHEMAS = CONTEUDO / "_schemas"

# arquivo de conteúdo (relativo a conteudo/) -> schema (relativo a _schemas/)
ARQUIVOS: dict[str, str] = {
    "taxonomia/taxonomia.json": "taxonomia.schema.json",
    "taxonomia/equivalencia.json": "equivalencia.schema.json",
    "normas/normas.json": "normas.schema.json",
}

# Padrões de id procurados dentro de qualquer texto. Um id citado em texto
# também precisa existir (ex.: "siga o PB-SEN" exige o playbook PB-SEN).
PADROES_TEXTO = {
    "familia": re.compile(r"\bF[0-9]\b"),
    "playbook": re.compile(r"\bPB-[A-Z]+(?:-[A-Z]+)*\b"),
    "catalogo": re.compile(r"\b(?:(?:PIX|SEN|RAN|VAZ)-[CIVN][0-9]{2}|GER-N?[0-9]{2}|PV-[0-9]{2})\b"),
    "pergunta": re.compile(r"\bQ[0-9]{2}\b"),
    "lacuna": re.compile(r"\bL[0-9]{2}\b"),
}
# Campos cujo texto é fala simulada do usuário: não são varridos atrás de ids.
CAMPOS_SEM_VARREDURA = {"relato"}

Erros = list[str]
AVISOS: set[str] = set()


# ---------------------------------------------------------------- carga

def ler_texto(caminho: Path) -> tuple[str | None, Erros]:
    """Lê um arquivo exigindo UTF-8 sem BOM e fim de linha LF."""
    erros: Erros = []
    bruto = caminho.read_bytes()
    if bruto.startswith(b"\xef\xbb\xbf"):
        erros.append(f"{caminho.name}: começa com BOM; use UTF-8 sem BOM")
    if b"\r" in bruto:
        erros.append(f"{caminho.name}: contém CR; use fim de linha LF")
    try:
        return bruto.decode("utf-8"), erros
    except UnicodeDecodeError as exc:
        return None, erros + [f"{caminho.name}: não é UTF-8 ({exc})"]


def carregar_conteudo(raiz: Path = CONTEUDO) -> tuple[dict[str, Any], Erros]:
    docs: dict[str, Any] = {}
    erros: Erros = []
    for rel in ARQUIVOS:
        caminho = raiz / rel
        if not caminho.exists():
            erros.append(f"{rel}: arquivo obrigatório ausente")
            continue
        texto, e = ler_texto(caminho)
        erros += [f"{rel}: {x.split(': ', 1)[1]}" for x in e]
        if texto is None:
            continue
        try:
            docs[rel] = json.loads(texto)
        except json.JSONDecodeError as exc:
            erros.append(f"{rel}: JSON inválido ({exc})")
    # nenhum JSON fora do registro: todo arquivo de conteúdo precisa de schema
    for caminho in sorted(raiz.rglob("*.json")):
        rel = caminho.relative_to(raiz).as_posix()
        if rel.startswith("_schemas/") or rel in ARQUIVOS:
            continue
        erros.append(f"{rel}: JSON sem schema registrado em validar.py (ARQUIVOS)")
    return docs, erros


def carregar_schemas() -> tuple[dict[str, Any], Registry, Erros]:
    schemas: dict[str, Any] = {}
    erros: Erros = []
    registro = Registry()
    for caminho in sorted(SCHEMAS.glob("*.schema.json")):
        texto, e = ler_texto(caminho)
        erros += e
        if texto is None:
            continue
        schema = json.loads(texto)
        Draft202012Validator.check_schema(schema)
        schemas[caminho.name] = schema
        recurso = Resource.from_contents(schema)
        registro = registro.with_resource(schema["$id"], recurso)
    return schemas, registro, erros


# ---------------------------------------------------------------- schemas

def checar_schemas(docs: dict[str, Any]) -> Erros:
    schemas, registro, erros = carregar_schemas()
    for rel, nome_schema in ARQUIVOS.items():
        if rel not in docs:
            continue
        if nome_schema not in schemas:
            erros.append(f"{rel}: schema {nome_schema} não encontrado em _schemas/")
            continue
        validador = Draft202012Validator(schemas[nome_schema], registry=registro)
        for erro in sorted(validador.iter_errors(docs[rel]), key=lambda e: list(e.absolute_path)):
            caminho = "/".join(str(p) for p in erro.absolute_path) or "(raiz)"
            erros.append(f"{rel}: schema: {caminho}: {erro.message}")
    return erros


# ---------------------------------------------------------------- referências

def textos(no: Any, caminho: str = "") -> Iterator[tuple[str, str]]:
    """Percorre todos os textos de um documento, devolvendo (caminho, texto)."""
    if isinstance(no, dict):
        for chave, valor in no.items():
            if chave in CAMPOS_SEM_VARREDURA:
                continue
            yield from textos(valor, f"{caminho}/{chave}")
    elif isinstance(no, list):
        for i, valor in enumerate(no):
            yield from textos(valor, f"{caminho}/{i}")
    elif isinstance(no, str):
        yield caminho, no


def duplicados(ids: list[str]) -> set[str]:
    vistos: set[str] = set()
    return {i for i in ids if i in vistos or vistos.add(i)}


def universo_de_ids(docs: dict[str, Any]) -> tuple[dict[str, set[str]], Erros]:
    """Coleta os ids definidos em cada arquivo. Id repetido é erro."""
    erros: Erros = []
    listas: dict[str, list[str]] = {
        "familia": [], "norma": [], "playbook": [], "catalogo": [], "pergunta": [], "lacuna": [],
    }
    tax = docs.get("taxonomia/taxonomia.json")
    if tax:
        listas["familia"] = [f["codigo"] for f in tax["familias"]]
    normas = docs.get("normas/normas.json")
    if normas:
        listas["norma"] = [n["id"] for n in normas["normas"]]
    cat = docs.get("playbooks/catalogo.json")
    if cat:
        listas["playbook"] = [p["id"] for p in cat["playbooks"]]
        listas["catalogo"] = [a["catalogo_id"] for a in cat["acoes"]]
    quest = docs.get("assess/questionario.json")
    if quest:
        listas["pergunta"] = [q["id"] for q in quest["perguntas"]]
        listas["lacuna"] = [q["lacuna"]["id"] for q in quest["perguntas"]]
    for tipo, ids in listas.items():
        for d in sorted(duplicados(ids)):
            erros.append(f"id repetido ({tipo}): {d}")
    universo = {tipo: set(ids) for tipo, ids in listas.items()}
    origem = {
        "familia": "taxonomia/taxonomia.json", "norma": "normas/normas.json",
        "playbook": "playbooks/catalogo.json", "catalogo": "playbooks/catalogo.json",
        "pergunta": "assess/questionario.json", "lacuna": "assess/questionario.json",
    }
    universo["_registrados"] = {t for t, arq in origem.items() if arq in ARQUIVOS}
    # tipos cuja fonte ainda não foi carregada não podem ser conferidos
    universo["_carregados"] = {
        t for t, presente in {
            "familia": tax, "norma": normas, "playbook": cat, "catalogo": cat,
            "pergunta": quest, "lacuna": quest,
        }.items() if presente
    }
    return universo, erros


def exigir(universo: dict[str, set[str]], tipo: str, valor: str | None, onde: str) -> Erros:
    if valor is None:
        return []
    if tipo not in universo["_carregados"]:
        if tipo in universo["_registrados"]:
            return [f"{onde}: {tipo} '{valor}' citado, mas o arquivo que define esse tipo não foi carregado"]
        AVISOS.add(f"{tipo}: referências não conferidas (arquivo ainda não registrado em ARQUIVOS)")
        return []
    if valor not in universo[tipo]:
        return [f"{onde}: {tipo} '{valor}' não existe"]
    return []


def checar_ids_em_texto(docs: dict[str, Any], universo: dict[str, set[str]]) -> Erros:
    erros: Erros = []
    for rel, doc in docs.items():
        for caminho, texto in textos(doc):
            for tipo, padrao in PADROES_TEXTO.items():
                for achado in padrao.findall(texto):
                    erros += exigir(universo, tipo, achado, f"{rel}:{caminho}")
    return erros


def checar_taxonomia(docs: dict[str, Any], u: dict[str, set[str]]) -> Erros:
    tax = docs.get("taxonomia/taxonomia.json")
    if not tax:
        return []
    erros: Erros = []
    rel = "taxonomia/taxonomia.json"
    codigos = [f["codigo"] for f in tax["familias"]]
    if sorted(codigos) != [f"F{i}" for i in range(9)]:
        erros.append(f"{rel}: as famílias devem ser exatamente F0 a F8 (achado: {sorted(codigos)})")
    estagios = [(e["codigo"], e["valor"]) for e in tax["estagios"]]
    if estagios != [(f"E{i}", i) for i in range(5)]:
        erros.append(f"{rel}: estágios devem ser E0..E4 com valor igual ao número")
    ordens = [r["ordem"] for r in tax["regras_desempate"]]
    if ordens != list(range(1, len(ordens) + 1)):
        erros.append(f"{rel}: regras_desempate fora de ordem")
    for f in tax["familias"]:
        onde = f"{rel}: família {f['codigo']}"
        for n in f["normas"]:
            erros += exigir(u, "norma", n, onde)
        for p in f["playbooks"]:
            erros += exigir(u, "playbook", p, onde)
        for fr in f["fronteiras"]:
            if fr["familia"] == f["codigo"]:
                erros.append(f"{onde}: fronteira aponta para a própria família")
    if any(f["normas"] for f in tax["familias"] if f["codigo"] == "F0"):
        erros.append(f"{rel}: F0 não cita norma")
    for n in tax["normas_de_contexto"]:
        erros += exigir(u, "norma", n, f"{rel}: normas_de_contexto")
    for a in tax["abstencao"]["acoes_permitidas"]:
        erros += exigir(u, "catalogo", a, f"{rel}: abstencao")
    return erros


def checar_normas(docs: dict[str, Any]) -> Erros:
    normas = docs.get("normas/normas.json")
    if not normas:
        return []
    erros: Erros = []
    rel = "normas/normas.json"
    por_id = {n["id"]: n for n in normas["normas"]}
    # regras da sessão: art. 41 da LGPD e tudo o que envolve o MED ficam com verificar
    obrigatorias = {"LGPD-ART41": "LGPD art. 41", "BCB-PIX-MED": "MED"}
    for nid, nome in obrigatorias.items():
        if nid in por_id and not por_id[nid]["verificar"]:
            erros.append(f"{rel}: {nome} ({nid}) precisa de verificar = true")
    for n in normas["normas"]:
        if re.search(r"\bMED\b", n["resumo"] + n["nome"]) and n.get("meios_pagamento") != ["pix"]:
            erros.append(f"{rel}: {n['id']} trata do MED e precisa de meios_pagamento = ['pix']")
        if "[verificar]" in n["resumo"] and not n["verificar"]:
            erros.append(f"{rel}: {n['id']} tem [verificar] no texto e verificar = false")
    return erros


def checar_referencias(docs: dict[str, Any]) -> Erros:
    universo, erros = universo_de_ids(docs)
    erros += checar_ids_em_texto(docs, universo)
    erros += checar_taxonomia(docs, universo)
    erros += checar_normas(docs)
    return erros


# ---------------------------------------------------------------- execução

CHECAGENS: list[Callable[[dict[str, Any]], Erros]] = [checar_schemas, checar_referencias]


def validar(docs: dict[str, Any]) -> Erros:
    erros: Erros = []
    for checagem in CHECAGENS:
        erros += checagem(docs)
    return erros


def validar_tudo(raiz: Path = CONTEUDO) -> Erros:
    docs, erros = carregar_conteudo(raiz)
    return erros + validar(docs)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--inject-defects", action="store_true",
                        help="injeta defeitos conhecidos e confere que cada um é detectado")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    if args.inject_defects:
        return injetar_defeitos()

    erros = validar_tudo()
    if erros:
        print(f"FALHOU: {len(erros)} erro(s)")
        for e in erros:
            print(f"  - {e}")
        return 1
    for aviso in sorted(AVISOS):
        print(f"aviso: {aviso}")
    print(f"OK: {len(ARQUIVOS)} arquivos validados, referências cruzadas conferidas.")
    return 0


# ---------------------------------------------------------------- defeitos injetados

def _defeitos() -> list[tuple[str, Callable[[dict[str, Any]], None]]]:
    def familia_inexistente(d: dict[str, Any]) -> None:
        d["taxonomia/taxonomia.json"]["familias"][0]["fronteiras"][0]["quando"] += " (ver F9)"

    def norma_inexistente(d: dict[str, Any]) -> None:
        d["taxonomia/taxonomia.json"]["familias"][0]["normas"].append("LGPD-ART999")

    def norma_sem_verificar(d: dict[str, Any]) -> None:
        for n in d["normas/normas.json"]["normas"]:
            if not n["nos_referenciais"]:
                n["verificar"] = False
                return

    return [
        ("família F9 citada em texto", familia_inexistente),
        ("norma inexistente citada pela família", norma_inexistente),
        ("norma fora dos Referenciais sem verificar", norma_sem_verificar),
    ]


def injetar_defeitos() -> int:
    docs, erros = carregar_conteudo()
    base = erros + validar(docs)
    if base:
        print("O conteúdo precisa estar válido antes de injetar defeitos:")
        for e in base:
            print(f"  - {e}")
        return 1
    falhas = 0
    for nome, mutar in _defeitos():
        copia = copy.deepcopy(docs)
        mutar(copia)
        achados = validar(copia)
        if achados:
            print(f"detectado: {nome} -> {achados[0]}")
        else:
            print(f"NÃO DETECTADO: {nome}")
            falhas += 1
    if falhas:
        print(f"FALHOU: {falhas} defeito(s) não detectado(s)")
        return 1
    print("OK: todos os defeitos injetados foram detectados.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
