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
import math
import re
import sys
from pathlib import Path

if sys.version_info < (3, 11):
    sys.exit("validar.py requer Python 3.11 ou mais recente")
from typing import Any, Callable, Iterator

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

sys.path.insert(0, str(Path(__file__).resolve().parent))
import referencia_score as ref  # noqa: E402

CONTEUDO = Path(__file__).resolve().parents[1]
SCHEMAS = CONTEUDO / "_schemas"

# arquivo de conteúdo (relativo a conteudo/) -> schema (relativo a _schemas/)
ARQUIVOS: dict[str, str] = {
    "taxonomia/taxonomia.json": "taxonomia.schema.json",
    "taxonomia/equivalencia.json": "equivalencia.schema.json",
    "normas/normas.json": "normas.schema.json",
    "score/regra-score.json": "regra-score.schema.json",
    "score/casos-teste.json": "casos-teste.schema.json",
    "playbooks/catalogo.json": "catalogo.schema.json",
    "assess/questionario.json": "questionario.schema.json",
    "conjunto-ouro/relatos.json": "relatos.schema.json",
    "chatbot/fluxo.json": "chatbot-fluxo.schema.json",
    "chatbot/consentimento.json": "chatbot-consentimento.schema.json",
    "chatbot/resumos.json": "chatbot-resumos.schema.json",
    "chatbot/limites.json": "chatbot-limites.schema.json",
}

# Contrato do back: as chaves e os valores do chat precisam bater com ele.
CONTRATO = CONTEUDO.parent / "docs" / "contrato-cartao.json"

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
    usados = set(ARQUIVOS.values()) | {"comum.schema.json"}
    for nome in sorted(set(schemas) - usados):
        erros.append(f"_schemas/{nome}: schema sem arquivo de conteúdo registrado")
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


MED = re.compile(r"\bMED\b")


def checar_med(item: dict[str, Any], onde: str) -> Erros:
    """Regra da sessão: o MED é só Pix. Item que fala de MED precisa ser restrito a Pix."""
    if any(MED.search(t) for _, t in textos(item)) and item.get("meios_pagamento") != ["pix"]:
        return [f"{onde}: cita o MED, mas meios_pagamento não é ['pix'] (o MED não vale para boleto)"]
    return []


def checar_catalogo(docs: dict[str, Any], u: dict[str, set[str]]) -> Erros:
    cat = docs.get("playbooks/catalogo.json")
    if not cat:
        return []
    rel = "playbooks/catalogo.json"
    erros: Erros = []
    normas = {n["id"]: n for n in docs.get("normas/normas.json", {}).get("normas", [])}
    acoes = {a["catalogo_id"]: a for a in cat["acoes"]}
    usadas: set[str] = set()
    for a in cat["acoes"]:
        aid = a["catalogo_id"]
        onde = f"{rel}: {aid}"
        for f in a["familias"]:
            erros += exigir(u, "familia", f, onde)
        for n in a["normas"]:
            erros += exigir(u, "norma", n, onde)
        for p in a["playbooks"] + a.get("aciona_playbooks", []):
            erros += exigir(u, "playbook", p, onde)
        for r in a.get("relacionadas", []):
            erros += exigir(u, "playbook" if r.startswith("PB-") else "catalogo", r, onde)
        for lac in a.get("lacunas", []):
            erros += exigir(u, "lacuna", lac, onde)
        erros += checar_med(a, onde)
        # regra 7: prazo, número ou norma não conferidos exigem verificar = true
        cita_verificar = any(normas.get(n, {}).get("verificar") for n in a["normas"])
        tem_marca = any("[verificar]" in t for _, t in textos(a))
        if (cita_verificar or tem_marca) and not a["verificar"]:
            erros.append(f"{onde}: cita norma ou prazo não conferido e está com verificar = false")
        if a["verificar"] and not (cita_verificar or tem_marca):
            erros.append(f"{onde}: verificar = true sem norma a conferir nem [verificar] no texto")
        if a["tipo"] == "prevencao" and not a["lacunas"] and not a.get("proposta"):
            erros.append(f"{onde}: ação de prevenção sem lacuna do Assess (só aceito se proposta = true)")
        prefixo = aid.split("-")[0]
        if prefixo in ("PIX", "SEN", "RAN", "VAZ") and a["tipo"] != "prevencao":
            esperado = {"PIX": "PB-PIX-BOLETO", "SEN": "PB-SEN", "RAN": "PB-RAN", "VAZ": "PB-VAZ"}[prefixo]
            if a["playbooks"] != [esperado]:
                erros.append(f"{onde}: ação do bloco {prefixo} deve pertencer a {esperado}")

    for pb in cat["playbooks"]:
        pid = pb["id"]
        onde = f"{rel}: {pid}"
        for f in pb["familias"] + pb["gatilho"]["familias"]:
            erros += exigir(u, "familia", f, onde)

        def conferir(lista: list[str], tipos: set[str], papel: str, horizonte: str | None = None) -> None:
            for aid in lista:
                usadas.add(aid)
                a = acoes.get(aid)
                if a is None:
                    erros.append(f"{onde}: {papel} '{aid}' não existe no catálogo")
                    continue
                if a["tipo"] not in tipos:
                    erros.append(f"{onde}: {papel} '{aid}' é do tipo {a['tipo']}")
                if horizonte and a["horizonte"] != horizonte:
                    erros.append(f"{onde}: '{aid}' está em {papel} mas tem horizonte {a['horizonte']}")
                if a["tipo"] in ("acao", "variante") and pid not in a["playbooks"]:
                    erros.append(f"{onde}: '{aid}' não declara pertencer a {pid}")

        for h, lista in pb["acoes"].items():
            conferir(lista, {"acao"}, f"acoes.{h}", h)
        conferir(pb["prevencao"], {"prevencao"}, "prevencao")
        conferir(pb["nao_faca"], {"nao_faca"}, "nao_faca")
        for v in pb["variantes"]:
            conferir(v["acoes"], {"variante"}, f"variante {v['id']}")
            conferir(v["prevencao"], {"prevencao"}, f"variante {v['id']} (prevenção)")
        todas = [x for lista in pb["acoes"].values() for x in lista]
        if pb["primeira_acao"] not in pb["acoes"]["contingencia"]:
            erros.append(f"{onde}: primeira_acao {pb['primeira_acao']} precisa estar na contingência")
        for alt in pb.get("primeira_acao_condicional", []):
            if alt["acao"] not in todas:
                erros.append(f"{onde}: primeira ação condicional {alt['acao']} não está no playbook")
        for e in pb["encaminhamentos"]:
            for n in e.get("normas", []):
                erros += exigir(u, "norma", n, onde)
            erros += checar_med(e, f"{onde}: encaminhamento '{e['situacao']}'")
        caso = pb.get("caso_referencia")
        casos = docs.get("score/casos-teste.json")
        if caso and casos and caso not in {c["id"] for c in casos["casos_score"]}:
            erros.append(f"{onde}: caso_referencia {caso} não existe em score/casos-teste.json")

    # toda ação de playbook é usada por algum playbook
    for aid, a in acoes.items():
        if a["playbooks"] and aid not in usadas:
            erros.append(f"{rel}: {aid} declara playbook mas nenhum playbook a usa")
    # famílias que apontam playbook precisam estar no gatilho dele
    tax = docs.get("taxonomia/taxonomia.json")
    if tax:
        por_pb = {pb["id"]: pb for pb in cat["playbooks"]}
        for f in tax["familias"]:
            for p in f["playbooks"]:
                if p in por_pb and f["codigo"] not in por_pb[p]["gatilho"]["familias"]:
                    erros.append(f"taxonomia/taxonomia.json: {f['codigo']} aponta {p}, cujo gatilho não inclui {f['codigo']}")
    return erros


def checar_questionario(docs: dict[str, Any], u: dict[str, set[str]]) -> Erros:
    quest = docs.get("assess/questionario.json")
    if not quest:
        return []
    rel = "assess/questionario.json"
    erros: Erros = []
    perguntas = quest["perguntas"]
    if [q["ordem"] for q in perguntas] != list(range(1, len(perguntas) + 1)):
        erros.append(f"{rel}: 'ordem' das perguntas precisa ser 1..{len(perguntas)}")
    for n in quest["escala_resposta"]["niveis"]:
        if ref.dec(n["nota"]) != ref.Decimal(n["nivel"]) / 4:
            erros.append(f"{rel}: nota do nível {n['nivel']} deve ser nível ÷ 4")
    # cada pergunta em exatamente uma camada, e a camada declarada bate
    camada_de: dict[str, int] = {}
    for c in quest["camadas"]:
        for qid in c["perguntas"]:
            if qid in camada_de:
                erros.append(f"{rel}: {qid} aparece em mais de uma camada")
            camada_de[qid] = c["id"]
            erros += exigir(u, "pergunta", qid, f"{rel}: camada {c['id']}")
    if not any(q["critica"] for q in perguntas):
        erros.append(f"{rel}: nenhuma pergunta crítica (o piso do M fica sem efeito)")
    cat = docs.get("playbooks/catalogo.json")
    acoes = {a["catalogo_id"]: a for a in cat["acoes"]} if cat else {}
    lacuna_de: dict[str, dict[str, Any]] = {}
    for q in perguntas:
        onde = f"{rel}: {q['id']}"
        if camada_de.get(q["id"]) != q["camada"]:
            erros.append(f"{onde}: camada {q['camada']} não bate com a lista de camadas")
        for f in q["familias"]:
            erros += exigir(u, "familia", f, onde)
        lacuna_de[q["lacuna"]["id"]] = q
        for aid in q["acoes"]:
            erros += exigir(u, "catalogo", aid, onde)
            a = acoes.get(aid)
            if a is None:
                continue
            if a["tipo"] != "prevencao":
                erros.append(f"{onde}: ação {aid} não é de prevenção")
            elif q["lacuna"]["id"] not in a["lacunas"]:
                erros.append(f"{onde}: {aid} não declara a lacuna {q['lacuna']['id']}")
    # o inverso: lacuna declarada numa ação de prevenção precisa recomendar essa ação
    for a in acoes.values():
        for lac in a.get("lacunas", []):
            q = lacuna_de.get(lac)
            if q and a["catalogo_id"] not in q["acoes"]:
                erros.append(f"playbooks/catalogo.json: {a['catalogo_id']} declara {lac}, mas {q['id']} não recomenda a ação")
    return erros


def checar_referencias(docs: dict[str, Any]) -> Erros:
    universo, erros = universo_de_ids(docs)
    erros += checar_ids_em_texto(docs, universo)
    erros += checar_taxonomia(docs, universo)
    erros += checar_normas(docs)
    erros += checar_catalogo(docs, universo)
    erros += checar_questionario(docs, universo)
    return erros


# ---------------------------------------------------------------- score

def checar_regra(docs: dict[str, Any]) -> Erros:
    doc = docs.get("score/regra-score.json")
    if not doc:
        return []
    rel = "score/regra-score.json"
    erros: Erros = []
    try:
        regra = ref.carregar_regra(doc)
    except (ref.EntradaInvalida, KeyError, ArithmeticError) as exc:
        return [f"{rel}: regra ilegível ({exc})"]
    ids = [f["id"] for f in doc["fatores"]]
    if ids != list(ref.FATORES):
        erros.append(f"{rel}: fatores devem estar na ordem {ref.FATORES}")
    soma_pesos = sum(regra.pesos.values(), ref.dec("0"))
    if soma_pesos != ref.dec("1.00"):
        erros.append(f"{rel}: pesos somam {soma_pesos}, deveriam somar 1.00")
    if regra.escala * 4 * soma_pesos != 100:
        erros.append(f"{rel}: 25 × 4 × soma dos pesos deve dar 100")
    for f in doc["fatores"]:
        if [n["valor"] for n in f["niveis"]] != [0, 1, 2, 3, 4]:
            erros.append(f"{rel}: fator {f['id']} precisa dos níveis 0 a 4, em ordem")
    faixas = sorted(regra.faixas, key=lambda x: x[1])
    proximo = 0
    for nome, minimo, maximo in faixas:
        if minimo != proximo or maximo < minimo:
            erros.append(f"{rel}: faixa {nome} quebra a sequência 0–100 (começa em {minimo})")
        proximo = maximo + 1
    if proximo != 101:
        erros.append(f"{rel}: faixas não terminam em 100")
    if [f[0] for f in faixas] != ["baixo", "moderado", "alto", "critico"]:
        erros.append(f"{rel}: faixas fora da ordem baixo, moderado, alto, crítico")
    m = regra.m
    if m.base - m.coeficiente != m.minimo or m.base != m.maximo:
        erros.append(f"{rel}: M = base − coeficiente × m precisa ir de {m.minimo} (m = 1) a {m.maximo} (m = 0)")
    if not m.minimo <= m.sem_formulario <= m.maximo or not m.minimo <= m.piso_lacuna <= m.maximo:
        erros.append(f"{rel}: valores de M fora da faixa")
    return erros


def checar_casos(docs: dict[str, Any], motor: Any = ref) -> Erros:
    """Recalcula cada caso pelo motor dado e compara com o esperado e com a fonte."""
    doc = docs.get("score/casos-teste.json")
    regra_doc = docs.get("score/regra-score.json")
    if not doc or not regra_doc:
        return []
    rel = "score/casos-teste.json"
    erros: Erros = []
    try:
        regra = motor.carregar_regra(regra_doc)
    except (ref.EntradaInvalida, KeyError, ArithmeticError, TypeError) as exc:
        return [f"{rel}: regra ilegível ({exc})"]
    for d in sorted(duplicados([c["id"] for c in doc["casos_score"] + doc["casos_m"]])):
        erros.append(f"{rel}: id de caso repetido: {d}")
    for c in doc["casos_score"]:
        onde = f"{rel}: {c['id']}"
        try:
            calc = motor.esperado_caso_score(regra, c["entrada"])
        except (ref.EntradaInvalida, ArithmeticError, TypeError) as exc:
            erros.append(f"{onde}: entrada recusada ({exc})")
            continue
        esperado = c.get("esperado") or {}
        if calc != esperado:
            erros.append(f"{onde}: esperado {esperado.get('final')} ({esperado.get('faixa')}), "
                         f"calculado {calc['final']} ({calc['faixa']})")
        fonte = c.get("valor_da_fonte")
        if fonte and (fonte["final"], fonte["faixa"]) != (calc["final"], calc["faixa"]):
            erros.append(f"{onde}: fonte publica {fonte['final']} ({fonte['faixa']}), "
                         f"regra dá {calc['final']} ({calc['faixa']})")
    quest = docs.get("assess/questionario.json")
    if not quest:
        if "assess/questionario.json" in ARQUIVOS:
            erros.append(f"{rel}: casos de M precisam de assess/questionario.json")
        else:
            AVISOS.add("casos de M: não conferidos (questionário ainda não registrado em ARQUIVOS)")
        return erros
    for c in doc["casos_m"]:
        onde = f"{rel}: {c['id']}"
        try:
            calc = motor.esperado_caso_m(regra, quest["perguntas"], c["entrada"])
        except (ref.EntradaInvalida, ArithmeticError, TypeError, KeyError) as exc:
            erros.append(f"{onde}: entrada recusada ({exc})")
            continue
        esperado = c.get("esperado") or {}
        if calc != esperado:
            erros.append(f"{onde}: esperado M {esperado.get('M')}, calculado {calc['M']}")
        fonte = c.get("valor_da_fonte")
        if fonte:
            if fonte["M"] != calc["M"]:
                erros.append(f"{onde}: fonte publica M {fonte['M']}, regra dá {calc['M']}")
            if "m" in fonte and fonte["m"] != calc["m"]:
                erros.append(f"{onde}: fonte publica m {fonte['m']}, regra dá {calc['m']}")
    return erros


def checar_score(docs: dict[str, Any]) -> Erros:
    return checar_regra(docs) + checar_casos(docs) + checar_conjunto_ouro(docs)


# ---------------------------------------------------------------- conjunto-ouro

def checar_conjunto_ouro(docs: dict[str, Any], motor: Any = ref) -> Erros:
    ouro = docs.get("conjunto-ouro/relatos.json")
    regra_doc = docs.get("score/regra-score.json")
    if not ouro or not regra_doc:
        return []
    rel = "conjunto-ouro/relatos.json"
    erros: Erros = []
    regra = motor.carregar_regra(regra_doc)
    relatos = ouro["relatos"]
    ids = [r["id"] for r in relatos]
    if ids != [f"R{i:02d}" for i in range(1, len(relatos) + 1)]:
        erros.append(f"{rel}: ids devem ser R01..R{len(relatos):02d}, em ordem")

    # divisão estratificada declarada = divisão real
    real: dict[str, dict[str, int]] = {}
    for r in relatos:
        real.setdefault(r["estrato"], {"dev": 0, "teste": 0})[r["conjunto"]] += 1
    div = ouro["divisao"]
    if real != div["por_estrato"]:
        erros.append(f"{rel}: divisao.por_estrato não bate com os relatos ({real})")
    for conj in ("dev", "teste"):
        n = sum(1 for r in relatos if r["conjunto"] == conj)
        if n != div[conj]:
            erros.append(f"{rel}: divisao.{conj} = {div[conj]}, mas há {n} relatos")
    # cobertura mínima
    if real.get("F0", {}) and sum(real["F0"].values()) < 4:
        erros.append(f"{rel}: são precisos pelo menos 4 relatos F0")
    abaixo = [r for r in relatos if r["rotulos"]["estado"] == "inconclusivo" and r["rotulos"]["deteccao"] == "abaixo_do_limiar"]
    if len(abaixo) < 2:
        erros.append(f"{rel}: são precisos pelo menos 2 inconclusivos abaixo do limiar de detecção")
    for f in [f"F{i}" for i in range(9)]:
        c = real.get(f, {"dev": 0, "teste": 0})
        if sum(c.values()) < 2 or c["teste"] < 1 or c["dev"] < 1:
            erros.append(f"{rel}: família {f} precisa de ao menos 2 relatos, com 1 no dev e 1 no teste ({c})")

    tax = docs.get("taxonomia/taxonomia.json", {})
    condicoes_abst = {c["id"] for c in tax.get("abstencao", {}).get("condicoes", [])}
    permitidas = set(tax.get("abstencao", {}).get("acoes_permitidas", []))
    cat = docs.get("playbooks/catalogo.json", {})
    tipo_acao = {a["catalogo_id"]: a["tipo"] for a in cat.get("acoes", [])}
    for r in relatos:
        onde = f"{rel}: {r['id']}"
        rot = r["rotulos"]
        if rot["estado"] == "classificado" and r["estrato"] != rot["familia"]:
            erros.append(f"{onde}: estrato {r['estrato']} diferente da família {rot['familia']}")
        if rot["estado"] == "inconclusivo" and r["estrato"] != "inconclusivo":
            erros.append(f"{onde}: inconclusivo precisa do estrato 'inconclusivo'")
        for aid in [rot["primeira_acao"]] + rot["primeiras_acoes_aceitas"]:
            if aid in tipo_acao and tipo_acao[aid] in ("nao_faca", "prevencao"):
                erros.append(f"{onde}: {aid} é do tipo {tipo_acao[aid]} e não pode ser primeira ação")
            elif cat and aid not in tipo_acao:
                erros.append(f"{onde}: ação {aid} não existe no catálogo")
        for n in rot["normas"]:
            if n not in {x["id"] for x in docs.get("normas/normas.json", {}).get("normas", [])}:
                erros.append(f"{onde}: norma {n} não existe")
        if rot["estado"] == "inconclusivo":
            for c in rot["condicoes_abstencao"]:
                if c not in condicoes_abst:
                    erros.append(f"{onde}: condição de abstenção {c} não existe na taxonomia")
            for aid in [rot["primeira_acao"]] + rot["primeiras_acoes_aceitas"]:
                if aid not in permitidas:
                    erros.append(f"{onde}: {aid} não está entre as ações permitidas na abstenção")
            if r["esperado"] is not None:
                erros.append(f"{onde}: inconclusivo não tem score esperado")
            continue
        fat = rot["fatores"]
        if fat["E"] != int(rot["estagio"][1]):
            erros.append(f"{onde}: fator E ({fat['E']}) diferente do estágio {rot['estagio']}")
        if (rot["familia"] == "F0") != (fat["I"] == 0):
            erros.append(f"{onde}: I = 0 é exclusivo de F0 (família {rot['familia']}, I = {fat['I']})")
        if rot["familia"] == "F0":
            if rot["normas"]:
                erros.append(f"{onde}: F0 não cita norma")
            if rot["deteccao"] != "abaixo_do_limiar":
                erros.append(f"{onde}: F0 é rotulado com detecção abaixo do limiar")
        elif rot["deteccao"] != "acima_do_limiar":
            erros.append(f"{onde}: ameaça classificada precisa de detecção acima do limiar")
        if rot["M"] != "1.00" and not r["contexto_assess"]:
            erros.append(f"{onde}: M diferente de 1,00 exige contexto_assess")
        try:
            calc = motor.calcular_score(regra, familia=rot["familia"], fatores=fat, M=rot["M"],
                                        condicoes=rot["condicoes_piso"])
        except (ref.EntradaInvalida, ArithmeticError, TypeError) as exc:
            erros.append(f"{onde}: rótulos recusados pela regra ({exc})")
            continue
        esperado = r["esperado"] or {}
        faixa_aceita = ref.faixa_aceita(regra, rot["familia"], calc["final"], rot["condicoes_piso"],
                                        int(ouro["tolerancia_score"]))
        obtido = {"score": calc["final"], "faixa": calc["faixa"], "faixa_aceita": faixa_aceita,
                  "bruto": calc["bruto"], "piso_efetivo": calc["piso_efetivo"],
                  "teto_familia_aplicado": calc["teto_familia_aplicado"]}
        if obtido != esperado:
            erros.append(f"{onde}: esperado {esperado.get('score')} ({esperado.get('faixa')}), "
                         f"a regra dá {calc['final']} ({calc['faixa']}); rode referencia_score.py --regenerar")
    return erros


# ---------------------------------------------------------------- privacidade

# Repositório tratado como público: nenhum dado pessoal nem empresa real.
PADROES_PRIVACIDADE = {
    "CPF": re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b"),
    "CNPJ": re.compile(r"\b\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}\b"),
    "telefone": re.compile(r"\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b"),
    "e-mail": re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b"),
    "marca real": re.compile(
        r"\b(whats ?app|zap|instagram|facebook|wordpress|iphone|nubank|ita[uú]|bradesco|santander|"
        r"google|gmail|outlook|hotmail|apple|microsoft|amazon|shopee|mercado ?livre|telegram|tiktok)\b",
        re.IGNORECASE),
}


def checar_privacidade(docs: dict[str, Any]) -> Erros:
    erros: Erros = []
    for rel, doc in docs.items():
        for caminho, texto in textos_com_relato(doc):
            for nome, padrao in PADROES_PRIVACIDADE.items():
                achado = padrao.search(texto)
                if achado:
                    erros.append(f"{rel}:{caminho}: possível {nome} ('{achado.group(0)}'); use dado fictício e genérico")
    return erros


def textos_com_relato(no: Any, caminho: str = "") -> Iterator[tuple[str, str]]:
    """Como textos(), mas inclui o campo 'relato'."""
    if isinstance(no, dict):
        for chave, valor in no.items():
            yield from textos_com_relato(valor, f"{caminho}/{chave}")
    elif isinstance(no, list):
        for i, valor in enumerate(no):
            yield from textos_com_relato(valor, f"{caminho}/{i}")
    elif isinstance(no, str):
        yield caminho, no


# ---------------------------------------------------------------- chatbot

# Marcadores {nome} aceitos nos textos do chat; o front substitui cada um.
MARCADORES_CHAT = {"atual", "maximo", "minimo", "total", "respondidas", "hora", "posicao", "titulo"}
PADRAO_MARCADOR = re.compile(r"\{([^{}]*)\}")
ARQUIVOS_CHAT = ("chatbot/fluxo.json", "chatbot/consentimento.json", "chatbot/resumos.json", "chatbot/limites.json")


def ler_contrato(caminho: Path = CONTRATO) -> dict[str, Any] | None:
    if not caminho.exists():
        return None
    return json.loads(caminho.read_text(encoding="utf-8"))


def enums_do_contrato(contrato: dict[str, Any]) -> tuple[set[str], set[str], dict[str, set[str]]]:
    """Perfis, tipos de relato e, para cada resposta guiada, os valores aceitos."""
    d = contrato["$defs"]
    respostas: dict[str, set[str]] = {}
    for chave, prop in d["respostasGuiadas"]["properties"].items():
        if "$ref" in prop:
            prop = d[prop["$ref"].rsplit("/", 1)[-1]]
        respostas[chave] = set(prop["enum"])
    return set(d["perfil"]["enum"]), set(d["tipoRelato"]["enum"]), respostas


def checar_chatbot(docs: dict[str, Any], contrato: dict[str, Any] | None = None) -> Erros:
    fluxo = docs.get("chatbot/fluxo.json")
    if fluxo is None:
        return []
    erros: Erros = []
    onde = "chatbot/fluxo.json"
    contrato = contrato if contrato is not None else ler_contrato()

    perfis = [o["valor"] for o in fluxo["perfis"]]
    tipos = [o["valor"] for o in fluxo["tipos_relato"]]
    chaves = [q["chave"] for q in fluxo["perguntas"]]
    for nome, lista in (("perfil", perfis), ("tipo_relato", tipos), ("pergunta", chaves)):
        for d in sorted(duplicados(lista)):
            erros.append(f"{onde}: {nome} repetido: {d}")

    if contrato is None:
        AVISOS.add("chatbot: docs/contrato-cartao.json ausente; chaves do chat não conferidas com o contrato")
    else:
        c_perfis, c_tipos, c_resp = enums_do_contrato(contrato)
        if set(perfis) != c_perfis:
            erros.append(f"{onde}: perfis {sorted(perfis)} diferem do contrato {sorted(c_perfis)}")
        if set(tipos) != c_tipos:
            erros.append(f"{onde}: tipos_relato {sorted(tipos)} diferem do contrato {sorted(c_tipos)}")
        for q in fluxo["perguntas"]:
            aceitos = c_resp.get(q["chave"])
            if aceitos is None:
                erros.append(f"{onde}: pergunta '{q['chave']}' não existe em respostasGuiadas do contrato")
                continue
            valores = {o["valor"] for o in q["opcoes"]}
            if valores != aceitos:
                erros.append(f"{onde}: opções de '{q['chave']}' {sorted(valores)} diferem do contrato {sorted(aceitos)}")
        for chave in sorted(set(c_resp) - set(chaves)):
            erros.append(f"{onde}: resposta '{chave}' do contrato sem pergunta no chat")

    # condições de exibição: só valores conhecidos e só respostas de perguntas anteriores
    opcoes_por_chave = {q["chave"]: {o["valor"] for o in q["opcoes"]} for q in fluxo["perguntas"]}
    anteriores: set[str] = set()
    for q in fluxo["perguntas"]:
        cond = q["mostrar_se"]
        for v in cond.get("perfil", []):
            if v not in perfis:
                erros.append(f"{onde}: '{q['chave']}' mostrar_se.perfil cita '{v}', que não existe")
        for v in cond.get("tipo_relato", []):
            if v not in tipos:
                erros.append(f"{onde}: '{q['chave']}' mostrar_se.tipo_relato cita '{v}', que não existe")
        for chave, valores in cond.get("respostas", {}).items():
            if chave not in anteriores:
                erros.append(f"{onde}: '{q['chave']}' depende de '{chave}', que não é pergunta anterior")
                continue
            for v in valores:
                if v not in opcoes_por_chave[chave]:
                    erros.append(f"{onde}: '{q['chave']}' depende de '{chave}' = '{v}', opção inexistente")
        anteriores.add(q["chave"])

    if fluxo["relato"]["minimo"] > fluxo["relato"]["maximo"]:
        erros.append(f"{onde}: relato.minimo maior que relato.maximo")

    consent = docs.get("chatbot/consentimento.json")
    if consent:
        pendente = any(sec["verificar"] for sec in consent["secoes"])
        if consent["verificar"] != pendente:
            erros.append("chatbot/consentimento.json: 'verificar' da raiz precisa ser true enquanto alguma seção tiver verificar: true")

    resumos = docs.get("chatbot/resumos.json")
    if resumos:
        fams = [f["familia"] for f in resumos["familias"]]
        for d in sorted(duplicados(fams)):
            erros.append(f"chatbot/resumos.json: família repetida: {d}")
        faltam = {f"F{i}" for i in range(9)} - set(fams)
        if faltam:
            erros.append(f"chatbot/resumos.json: faltam as famílias {sorted(faltam)}")

    for rel in ARQUIVOS_CHAT:
        if rel not in docs:
            continue
        for caminho, texto in textos(docs[rel]):
            for nome in PADRAO_MARCADOR.findall(texto):
                if nome not in MARCADORES_CHAT:
                    erros.append(f"{rel}:{caminho}: marcador {{{nome}}} desconhecido (aceitos: {sorted(MARCADORES_CHAT)})")
    return erros


# ---------------------------------------------------------------- execução

CHECAGENS: list[Callable[[dict[str, Any]], Erros]] = [
    checar_schemas, checar_referencias, checar_score, checar_privacidade, checar_chatbot,
]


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
    docs, _ = carregar_conteudo()
    casos = docs["score/casos-teste.json"]
    ouro = [r for r in docs["conjunto-ouro/relatos.json"]["relatos"] if r["esperado"]]
    print(f"OK: {len(ARQUIVOS)} arquivos validados contra o schema; referências cruzadas conferidas; "
          f"{len(casos['casos_score'])} casos de score, {len(casos['casos_m'])} casos de M e "
          f"{len(ouro)} relatos do conjunto-ouro reproduzidos pela referência.")
    return 0


# ---------------------------------------------------------------- defeitos injetados
#
# Cada defeito é uma função que recebe uma cópia do conteúdo válido e devolve
# os erros que o validador acusa. O defeito conta como detectado quando a
# lista não vem vazia.

def _mutacao(mutar: Callable[[dict[str, Any]], None]) -> Callable[[dict[str, Any]], Erros]:
    def verificar(docs: dict[str, Any]) -> Erros:
        mutar(docs)
        return validar(docs)
    return verificar


def _score_float(regra_doc: dict[str, Any], e: dict[str, Any]) -> tuple[int, str]:
    """A mesma regra em ponto flutuante, com o arredondamento ingênuo floor(x + 0,5)."""
    pesos = {f["id"]: float(f["peso"]) for f in regra_doc["fatores"]}
    soma = sum(pesos[k] * e["fatores"][k] for k in ref.FATORES)
    valor = math.floor(float(regra_doc["multiplicador_escala"]) * soma * float(e["M"]) + 0.5)
    for p in regra_doc["pisos"]:
        if p["condicao"] in e["condicoes"]:
            valor = max(valor, p["minimo"])
    if e["familia"] == regra_doc["teto_familia"]["familia"]:
        valor = min(valor, regra_doc["teto_familia"]["maximo"])
    valor = min(valor, regra_doc["limite_maximo"])
    faixa = next(f["id"] for f in regra_doc["faixas"] if f["minimo"] <= valor <= f["maximo"])
    return valor, faixa


def _m_float(regra_doc: dict[str, Any], perguntas: list[dict[str, Any]], e: dict[str, Any]) -> str:
    fm = regra_doc["fator_m"]
    form = e["formulario"]
    if form is None or form["idade_dias"] > fm["validade_dias"]:
        return fm["sem_formulario"]
    por_id = {q["id"]: q for q in perguntas}
    respostas = form["respostas"]
    apresentadas = form.get("apresentadas") or list(por_id)
    aplicaveis = [q for q in apresentadas if respostas.get(q) != "nao_se_aplica"]
    respondidas = [q for q in aplicaveis if q in respostas]
    if not aplicaveis or len(respondidas) / len(aplicaveis) < fm["cobertura_minima_percentual"] / 100:
        return fm["sem_formulario"]
    nota = {q: 0.0 if respostas[q] == "nao_sei" else respostas[q] / 4 for q in respondidas}
    m = sum(por_id[q]["peso"] * nota[q] for q in respondidas) / sum(por_id[q]["peso"] for q in respondidas)
    M = math.floor((float(fm["base"]) - float(fm["coeficiente"]) * m) * 100 + 0.5) / 100
    lacuna = any(por_id[q]["critica"] and (respostas[q] == "nao_sei" or respostas[q] <= 1)
                 and e["familia"] in por_id[q]["familias"] for q in respondidas)
    if lacuna:
        M = max(M, float(fm["piso_lacuna_critica"]))
    return f"{M:.2f}"


def _motor_float(docs: dict[str, Any]) -> Erros:
    """Roda os casos num motor em ponto flutuante: algum caso precisa acusar a diferença."""
    erros: Erros = []
    regra_doc = docs["score/regra-score.json"]
    casos = docs["score/casos-teste.json"]
    for c in casos["casos_score"]:
        final, faixa = _score_float(regra_doc, c["entrada"])
        if (final, faixa) != (c["esperado"]["final"], c["esperado"]["faixa"]):
            erros.append(f"{c['id']}: ponto flutuante dá {final}, o esperado é {c['esperado']['final']}")
    quest = docs.get("assess/questionario.json")
    if quest:
        for c in casos["casos_m"]:
            M = _m_float(regra_doc, quest["perguntas"], c["entrada"])
            if M != c["esperado"]["M"]:
                erros.append(f"{c['id']}: ponto flutuante dá M {M}, o esperado é {c['esperado']['M']}")
    return erros


def _defeitos() -> list[tuple[str, Callable[[dict[str, Any]], Erros]]]:
    def familia_inexistente(d: dict[str, Any]) -> None:
        d["taxonomia/taxonomia.json"]["familias"][0]["fronteiras"][0]["quando"] += " (ver F9)"

    def norma_inexistente(d: dict[str, Any]) -> None:
        d["taxonomia/taxonomia.json"]["familias"][0]["normas"].append("LGPD-ART999")

    def norma_sem_verificar(d: dict[str, Any]) -> None:
        primeira = next(n for n in d["normas/normas.json"]["normas"] if not n["nos_referenciais"])
        primeira["verificar"] = False

    def peso_errado(d: dict[str, Any]) -> None:
        d["score/regra-score.json"]["fatores"][0]["peso"] = "0.35"

    def float_nos_dados(d: dict[str, Any]) -> None:
        d["score/casos-teste.json"]["casos_score"][1]["entrada"]["M"] = float("1.15")

    def acao_inexistente_no_playbook(d: dict[str, Any]) -> None:
        pb = next(p for p in d["playbooks/catalogo.json"]["playbooks"] if p["id"] == "PB-PIX-BOLETO")
        pb["acoes"]["contingencia"].append("PIX-C99")

    def med_no_boleto(d: dict[str, Any]) -> None:
        acao = next(a for a in d["playbooks/catalogo.json"]["acoes"] if a["catalogo_id"] == "PIX-C03")
        acao["porque"] += " Peça também a devolução pelo MED."

    def pergunta_com_acao_inexistente(d: dict[str, Any]) -> None:
        d["assess/questionario.json"]["perguntas"][8]["acoes"] = ["PV-99"]

    def score_do_ouro_editado(d: dict[str, Any]) -> None:
        d["conjunto-ouro/relatos.json"]["relatos"][2]["esperado"]["score"] = 75

    def cpf_no_relato(d: dict[str, Any]) -> None:
        d["conjunto-ouro/relatos.json"]["relatos"][0]["relato"] += " meu cpf é 123.456.789-09"

    def divisao_declarada_errada(d: dict[str, Any]) -> None:
        d["conjunto-ouro/relatos.json"]["relatos"][0]["conjunto"] = "teste"

    def opcao_fora_do_contrato(d: dict[str, Any]) -> None:
        q = next(q for q in d["chatbot/fluxo.json"]["perguntas"] if q["chave"] == "meio_pagamento")
        q["opcoes"].append({"valor": "cripto", "rotulo": "Criptomoeda"})

    def tipo_relato_faltando(d: dict[str, Any]) -> None:
        d["chatbot/fluxo.json"]["tipos_relato"].pop()

    def condicao_com_pergunta_posterior(d: dict[str, Any]) -> None:
        d["chatbot/fluxo.json"]["perguntas"][0]["mostrar_se"]["respostas"] = {"quando": ["hoje"]}

    def resumo_sem_familia(d: dict[str, Any]) -> None:
        d["chatbot/resumos.json"]["familias"][4]["familia"] = "F1"

    def consentimento_sem_verificar(d: dict[str, Any]) -> None:
        d["chatbot/consentimento.json"]["verificar"] = False

    def marcador_desconhecido(d: dict[str, Any]) -> None:
        d["chatbot/fluxo.json"]["telas"]["perguntas"]["progresso"] = "{feitas} de {total} respondidas"

    defeitos: list[tuple[str, Callable[[dict[str, Any]], Erros]]] = [
        ("chat: opção de meio de pagamento fora do contrato", _mutacao(opcao_fora_do_contrato)),
        ("chat: tipo de relato do contrato sem opção", _mutacao(tipo_relato_faltando)),
        ("chat: pergunta condicionada a uma pergunta posterior", _mutacao(condicao_com_pergunta_posterior)),
        ("chat: resumos com família repetida e outra faltando", _mutacao(resumo_sem_familia)),
        ("chat: consentimento com seção a verificar e raiz sem verificar", _mutacao(consentimento_sem_verificar)),
        ("chat: marcador {feitas} desconhecido", _mutacao(marcador_desconhecido)),
        ("score do conjunto-ouro editado à mão (R03 = 75)", _mutacao(score_do_ouro_editado)),
        ("CPF dentro de um relato", _mutacao(cpf_no_relato)),
        ("relato trocado de conjunto sem atualizar a divisão declarada", _mutacao(divisao_declarada_errada)),
        ("pergunta Q09 apontando ação inexistente (PV-99)", _mutacao(pergunta_com_acao_inexistente)),
        ("id de ação inexistente (PIX-C99) no playbook", _mutacao(acao_inexistente_no_playbook)),
        ("MED citado na ação de boleto", _mutacao(med_no_boleto)),
        ("família F9 citada em texto", _mutacao(familia_inexistente)),
        ("norma inexistente citada pela família", _mutacao(norma_inexistente)),
        ("norma fora dos Referenciais sem verificar", _mutacao(norma_sem_verificar)),
        ("peso do fator I trocado de 0.30 para 0.35", _mutacao(peso_errado)),
        ("M gravado como float (1.15) em vez de texto decimal", _mutacao(float_nos_dados)),
        ("motor em ponto flutuante no lugar de Decimal", _motor_float),
    ]
    return defeitos


def injetar_defeitos() -> int:
    docs, erros = carregar_conteudo()
    base = erros + validar(docs)
    if base:
        print("O conteúdo precisa estar válido antes de injetar defeitos:")
        for e in base:
            print(f"  - {e}")
        return 1
    falhas = 0
    for nome, verificar in _defeitos():
        achados = verificar(copy.deepcopy(docs))
        if achados:
            print(f"detectado: {nome} ({len(achados)} erro(s)); primeiro: {achados[0]}")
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
