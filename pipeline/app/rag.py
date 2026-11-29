"""Recuperação (RAG embrionário) sobre `dados/base_conhecimento.json`.

Três caminhos, do mais confiável para o menos:
1. **Citado**: norma de `normas.json` (família ou ação) -> artigo; ação do catálogo -> subcategoria do CSF / salvaguarda do CIS.
2. **Oficial**: subcategoria do CSF -> controles que o próprio NIST relaciona.
3. **Dicionário (rascunho)**: categoria do incidente -> artigos e referências, reordenados por BM25 contra o relato.
O BM25 só ordena texto em português (camada legal); a camada técnica está em inglês e vem pelas ligações, sem busca textual.
"""

import json
import math
import re
from collections import Counter
from functools import lru_cache

from . import conteudo
from .regras import dobrar

K1, B = 1.2, 0.75
VAZIAS = set("a o e de da do das dos em no na nos nas um uma que para por com sem se ao aos as os ou mais como foi ser sao esta este isso "
             "ja nao sim meu minha nosso nossa eles ela ele pra pro q vc voce tem ter ha muito tambem depois antes quando sobre".split())
# categorias consultadas quando o caso não traz tipos identificados. É uma escolha da pipeline, não uma equivalência oficial.
# fontes de segurança de software só entram quando alguma categoria do caso é de exploração, nuvem/cadeia ou dispositivos
FONTES_DE_SOFTWARE = ("TEC-019", "TEC-020", "TEC-034")
CATEGORIAS_DE_SOFTWARE = ("1.4", "1.5", "1.6")
CATEGORIAS_DA_FAMILIA = {"F1": ["1.2"], "F2": ["1.1"], "F3": ["1.2.13"], "F4": ["1.7"], "F5": ["1.4"], "F6": ["1.3"],
                         "F7": ["1.2.7"], "F8": ["1.7.6"]}


def termos(texto: str) -> list[str]:
    """Palavras sem acento, sem vazias e com o plural simples retirado."""
    saida = []
    for p in re.findall(r"[a-z0-9]{2,}", dobrar(texto)):
        if p in VAZIAS:
            continue
        saida.append(p[:-1] if len(p) > 4 and p.endswith("s") else p)
    return saida


@lru_cache(maxsize=1)
def base() -> dict:
    return json.loads((conteudo.PIPELINE / "dados" / "base_conhecimento.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def indice_legal():
    contagens = {i: Counter(termos(d["texto"])) for i, d in base()["docs"].items() if d["camada"] == "legal"}
    df = Counter(t for c in contagens.values() for t in c)
    n = len(contagens)
    idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}
    media = sum(sum(c.values()) for c in contagens.values()) / max(n, 1)
    return contagens, idf, media


def bm25(consulta: str, ids: list[str]) -> list[tuple[str, float]]:
    contagens, idf, media = indice_legal()
    q = set(termos(consulta))
    saida = []
    for i in ids:
        c = contagens.get(i)
        if c is None:
            continue
        tam = sum(c.values())
        nota = sum(idf[t] * c[t] * (K1 + 1) / (c[t] + K1 * (1 - B + B * tam / media)) for t in q if t in c)
        saida.append((i, nota))
    return sorted(saida, key=lambda x: (-x[1], x[0]))


def trecho(texto: str, consulta: str, limite: int = 420) -> str:
    """O começo do dispositivo e, se couber, o parágrafo ou inciso que mais casa com a consulta."""
    if len(texto) <= limite:
        return texto
    partes = [p.strip() for p in texto.split("\n") if p.strip()]
    q = set(termos(consulta))
    cabeca = partes[0][: limite // 2]
    resto = sorted(partes[1:], key=lambda p: -len(q & set(termos(p))))
    if resto and q & set(termos(resto[0])):
        return f"{cabeca} […] {resto[0][: limite - len(cabeca) - 5]}"
    return texto[:limite].rsplit(" ", 1)[0] + " […]"


def documento(doc_id: str, consulta: str = "", origem: str = "") -> dict:
    d = base()["docs"][doc_id]
    lic = base()["licencas"].get(d["ref"], {}) if d["camada"] == "instrucional" else {}
    saida = {"doc_id": doc_id, "camada": d["camada"], "fonte": d["sigla"], "dispositivo": d["dispositivo"], "idioma": d["idioma"],
             "titulo": d.get("titulo"), "trecho": trecho(d["texto"], consulta) if d.get("texto") else None, "url": d.get("url"),
             "origem": origem, "revisao": d["revisao"], "licenca": lic.get("licenca"), "credito": lic.get("credito")}
    return saida


def artigos_da_norma(norma_id: str, consulta: str, quantos: int = 2) -> list[str]:
    """Ids dos documentos de uma norma de normas.json: o artigo citado, ou os melhores por BM25 quando é a norma inteira."""
    alvo = base()["normas_mvp"].get(norma_id)
    if not alvo:
        return []
    if alvo["nivel"] == "dispositivo":
        return [alvo["registro_id"]]
    ids = [i for i, d in base()["docs"].items() if d["camada"] == "legal" and d["ref"] == alvo["registro_id"]]
    return [i for i, nota in bm25(consulta, ids)[:quantos] if nota > 0]


def categorias_do_caso(familia: str | None, tipos: list) -> list[str]:
    """Tipos confirmados ou observados (o suspeito não fundamenta nada) e a categoria padrão da família, **a não ser que**
    já haja um tipo mais específico dentro dela: somar o grupo faria os itens genéricos passarem à frente dos do tipo."""
    saida = [t.id for t in tipos if t.situacao != "suspeito"]
    saida += [c for c in CATEGORIAS_DA_FAMILIA.get(familia or "", [])
              if c not in saida and not any(t.startswith(c + ".") for t in saida)]
    return [c for c in saida if c in base()["categorias"]]


def _do_dicionario(categorias: list[str], camada: str) -> dict[str, float]:
    """doc_id -> peso: prioridade do dicionário, com desconto para linha herdada; soma entre categorias."""
    pesos: dict[str, float] = {}
    for c in categorias:
        for doc_id, prio, herdada, _ in base()["categorias"][c][camada]:
            pesos[doc_id] = pesos.get(doc_id, 0) + prio * (0.7 if herdada else 1.0)
    return pesos


def leitura_complementar(categorias: list[str], consulta: str, excluir: set[str], quantos: int = 3) -> list[dict]:
    """Artigos que o dicionário liga ao caso, reordenados pelo relato. Penal fica de fora (foco: o dever da empresa)."""
    pesos = {i: p for i, p in _do_dicionario(categorias, "legal").items() if i not in excluir and not i.startswith("BR-L07:")}
    notas = dict(bm25(consulta, list(pesos)))
    maior_p, maior_n = max(pesos.values(), default=1), max(notas.values(), default=0) or 1
    ordem = sorted(pesos, key=lambda i: (-(0.5 * pesos[i] / maior_p + 0.5 * notas.get(i, 0) / maior_n), i))
    return [documento(i, consulta, "dicionário (rascunho)") for i in ordem[:quantos]]


def referencias_do_dicionario(categorias: list[str], excluir: set[str], quantos: int = 8) -> list[dict]:
    """O melhor item de **cada fonte** ligada às categorias (e um segundo, se sobrar vaga).

    Dentro da fonte vale: linha própria antes de herdada, prioridade e a pontuação do dicionário. A pontuação não é comparável
    entre fontes (a raridade das palavras é calculada dentro de cada uma), por isso ela nunca ordena uma fonte contra outra.
    """
    melhores: dict[str, tuple] = {}  # doc_id -> chave de ordem dentro da fonte
    software = any(c == p or c.startswith(p + ".") for c in categorias for p in CATEGORIAS_DE_SOFTWARE)
    if not software:
        excluir = excluir | {i for i, d in base()["docs"].items() if d["ref"] in FONTES_DE_SOFTWARE}
    for c in categorias:
        for doc_id, prio, herdada, pontos in base()["categorias"][c]["instrucional"]:
            chave = (herdada, -prio, -pontos, doc_id)
            if doc_id not in excluir and (doc_id not in melhores or chave < melhores[doc_id]):
                melhores[doc_id] = chave
    por_fonte: dict[str, list[str]] = {}
    for doc_id in sorted(melhores, key=melhores.get):
        por_fonte.setdefault(base()["docs"][doc_id]["ref"], []).append(doc_id)
    ordem_fonte = {"TEC-038": 0, "TEC-006": 1, "TEC-008": 2, "TEC-007": 3, "TEC-034": 4, "TEC-020": 5, "TEC-019": 6, "TEC-024": 7}
    fontes = sorted(por_fonte, key=lambda r: ordem_fonte.get(r, 9))
    escolhidos = [por_fonte[r][volta] for volta in (0, 1) for r in fontes if len(por_fonte[r]) > volta]
    return [documento(i, "", "dicionário (rascunho)") for i in escolhidos[:quantos]]


def apoio_da_acao(acao: dict) -> list[dict]:
    """Referências instrucionais de uma ação: o que o catálogo cita (CSF, CIS) e o que o NIST relaciona ao CSF citado."""
    texto = " ".join(acao.get("referencias_tecnicas", []))
    csf = re.findall(r"\b(?:GV|ID|PR|DE|RS|RC)\.[A-Z]{2}-\d{2}\b", texto)
    cis = re.findall(r"CIS (\d{1,2}\.\d{1,2})", texto)
    cis += [m for parte in str(acao.get("controle_cis") or "").split(";") for m in re.findall(r"^\s*(\d{1,2}\.\d{1,2})\b", parte)]
    docs = base()["docs"]
    saida, vistos = [], set()

    def juntar(doc_id, origem):
        if doc_id in docs and doc_id not in vistos:
            vistos.add(doc_id)
            saida.append(documento(doc_id, "", origem))

    for i in csf:
        juntar(f"TEC-006:{i}", "citado no catálogo")
    for i in cis:
        juntar(f"TEC-008:CIS-{i}", "citado no catálogo")
    for i in csf:  # até dois controles do NIST SP 800-53 que o CSF relaciona
        for rel in [r for r in base()["relacoes_csf"].get(i, []) if r.startswith("TEC-007:")][:2]:
            juntar(rel, f"relação oficial do NIST com {i}")
    return saida
