#!/usr/bin/env python3
"""Cálculo de referência do score de risco e do fator M.

Serve para conferir números: os casos de teste e o conjunto-ouro são gerados e
conferidos por este código. Não é o motor do back (que é em TypeScript); é a
referência contra a qual o motor do back deve ser testado.

Regras de implementação (conferidas por teste):
- toda a aritmética é feita com decimal.Decimal, a partir de textos;
- arredondamento sempre meio para cima (ROUND_HALF_UP) via quantize;
- proibido float, round() e qualquer literal de ponto flutuante neste arquivo.

Uso:
    python conteudo/_ferramentas/referencia_score.py --regenerar
        recalcula o campo "esperado" de score/casos-teste.json e de
        conjunto-ouro/relatos.json a partir das entradas.
"""
from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Iterable, Mapping

CONTEUDO = Path(__file__).resolve().parents[1]
FATORES = ("I", "E", "D", "A", "U")
FUNCOES = ("GV", "ID", "PR", "DE", "RS", "RC")
INTEIRO = Decimal("1")
CENTESIMO = Decimal("0.01")
CEM = Decimal("100")


class EntradaInvalida(ValueError):
    """Entrada fora do contrato (fator fora de 0–4, M fora da faixa, float etc.)."""


def dec(valor: Any) -> Decimal:
    """Converte texto em Decimal. Recusa float para que nenhum erro binário entre na conta."""
    if not isinstance(valor, (str, Decimal)):
        raise EntradaInvalida(f"número decimal deve vir como texto, não {type(valor).__name__}: {valor!r}")
    return Decimal(valor)


def arredonda(valor: Decimal, passo: Decimal) -> Decimal:
    return valor.quantize(passo, rounding=ROUND_HALF_UP)


def texto(valor: Decimal) -> str:
    """Decimal exato em texto, sem zeros à direita nem notação científica."""
    normal = valor.normalize()
    return format(normal, "f") if normal != 0 else "0"


def texto2(valor: Decimal) -> str:
    return format(arredonda(valor, CENTESIMO), "f")


# ---------------------------------------------------------------- regra

@dataclass(frozen=True)
class ParametrosM:
    base: Decimal
    coeficiente: Decimal
    minimo: Decimal
    maximo: Decimal
    sem_formulario: Decimal
    cobertura_minima: int
    validade_dias: int
    piso_lacuna: Decimal
    piso_so_familias_ligadas: bool
    limiar_camada_2: Decimal


@dataclass(frozen=True)
class Regra:
    pesos: Mapping[str, Decimal]
    escala: Decimal
    pisos: Mapping[str, int]
    teto_familia: str
    teto_maximo: int
    limite: int
    faixas: tuple[tuple[str, int, int], ...]
    ordem: tuple[str, ...]
    m: ParametrosM


def carregar_regra(doc: Mapping[str, Any]) -> Regra:
    fm = doc["fator_m"]
    return Regra(
        pesos={f["id"]: dec(f["peso"]) for f in doc["fatores"]},
        escala=dec(doc["multiplicador_escala"]),
        pisos={p["condicao"]: int(p["minimo"]) for p in doc["pisos"]},
        teto_familia=doc["teto_familia"]["familia"],
        teto_maximo=int(doc["teto_familia"]["maximo"]),
        limite=int(doc["limite_maximo"]),
        faixas=tuple((f["id"], int(f["minimo"]), int(f["maximo"])) for f in doc["faixas"]),
        ordem=tuple(doc["ordem_calculo"]),
        m=ParametrosM(
            base=dec(fm["base"]),
            coeficiente=dec(fm["coeficiente"]),
            minimo=dec(fm["minimo"]),
            maximo=dec(fm["maximo"]),
            sem_formulario=dec(fm["sem_formulario"]),
            cobertura_minima=int(fm["cobertura_minima_percentual"]),
            validade_dias=int(fm["validade_dias"]),
            piso_lacuna=dec(fm["piso_lacuna_critica"]),
            piso_so_familias_ligadas=bool(fm["piso_so_nas_familias_ligadas"]),
            limiar_camada_2=dec(fm["limiar_camada_2"]),
        ),
    )


def faixa_de(regra: Regra, score: int) -> str:
    for nome, minimo, maximo in regra.faixas:
        if minimo <= score <= maximo:
            return nome
    raise EntradaInvalida(f"score {score} fora de todas as faixas")


# ---------------------------------------------------------------- score

def calcular_score(
    regra: Regra,
    *,
    familia: str,
    fatores: Mapping[str, int],
    M: Any,
    condicoes: Iterable[str] = (),
) -> dict[str, Any]:
    """Score na ordem: fórmula, arredondamento, pisos, teto da família, limite."""
    if sorted(fatores) != sorted(FATORES):
        raise EntradaInvalida(f"fatores devem ser exatamente {FATORES}: {sorted(fatores)}")
    for nome, valor in fatores.items():
        if isinstance(valor, bool) or not isinstance(valor, int) or not 0 <= valor <= 4:
            raise EntradaInvalida(f"fator {nome} deve ser inteiro de 0 a 4: {valor!r}")
    m_mult = dec(M)
    if not regra.m.minimo <= m_mult <= regra.m.maximo:
        raise EntradaInvalida(f"M {M} fora da faixa {regra.m.minimo}–{regra.m.maximo}")
    condicoes = list(condicoes)
    desconhecidas = set(condicoes) - set(regra.pisos)
    if desconhecidas:
        raise EntradaInvalida(f"condições de piso desconhecidas: {sorted(desconhecidas)}")

    soma = sum((regra.pesos[f] * Decimal(fatores[f]) for f in FATORES), Decimal("0"))
    bruto = regra.escala * soma * m_mult
    valor = bruto
    resultado: dict[str, Any] = {"soma_ponderada": texto(soma), "bruto": texto(bruto)}
    piso_efetivo = None
    teto_aplicado = False
    limite_aplicado = False
    for etapa in regra.ordem:
        if etapa == "formula":
            continue
        if etapa == "arredondamento":
            valor = arredonda(valor, INTEIRO)
            resultado["arredondado"] = int(valor)
        elif etapa == "pisos":
            for condicao in condicoes:
                minimo = Decimal(regra.pisos[condicao])
                if minimo > valor:
                    valor = minimo
                    piso_efetivo = condicao
        elif etapa == "teto_familia":
            if familia == regra.teto_familia and valor > regra.teto_maximo:
                valor = Decimal(regra.teto_maximo)
                teto_aplicado = True
        elif etapa == "limite_maximo":
            if valor > regra.limite:
                valor = Decimal(regra.limite)
                limite_aplicado = True
        else:
            raise EntradaInvalida(f"etapa de cálculo desconhecida: {etapa}")
    final = int(valor)
    resultado.update({
        "pisos_acionados": sorted(condicoes),
        "piso_efetivo": piso_efetivo,
        "teto_familia_aplicado": teto_aplicado,
        "limite_aplicado": limite_aplicado,
        "final": final,
        "faixa": faixa_de(regra, final),
    })
    return resultado


# ---------------------------------------------------------------- fator M

def calcular_M(
    regra: Regra,
    perguntas: Iterable[Mapping[str, Any]],
    formulario: Mapping[str, Any] | None,
    familia: str,
) -> dict[str, Any]:
    """Fator M de uma organização para um incidente da família dada.

    formulario: None (sem formulário) ou
        {"idade_dias": int, "apresentadas": [ids] (ausente = todas),
         "respostas": {id: 0..4 | "nao_sei" | "nao_se_aplica"}}
    Pergunta apresentada e ausente de "respostas" conta como não respondida.
    """
    p = regra.m
    por_id = {q["id"]: q for q in perguntas}

    def neutro(motivo: str, **extra: Any) -> dict[str, Any]:
        return {"M": texto2(p.sem_formulario), "motivo": motivo, "m": None,
                "aplicaveis": extra.get("aplicaveis", 0), "respondidas": extra.get("respondidas", 0),
                "niveis_funcao": None, "lacunas_criticas": extra.get("lacunas", []),
                "piso_aplicado_por": [], "camada_2_liberada": False}

    if formulario is None:
        return neutro("sem_formulario")
    if int(formulario["idade_dias"]) > p.validade_dias:
        return neutro("vencido")

    apresentadas = formulario.get("apresentadas") or list(por_id)
    respostas = formulario.get("respostas", {})
    for qid in list(apresentadas) + list(respostas):
        if qid not in por_id:
            raise EntradaInvalida(f"pergunta desconhecida: {qid}")
    for qid, r in respostas.items():
        if qid not in apresentadas:
            raise EntradaInvalida(f"resposta para pergunta não apresentada: {qid}")
        valido = r in ("nao_sei", "nao_se_aplica") or (
            isinstance(r, int) and not isinstance(r, bool) and 0 <= r <= 4)
        if not valido:
            raise EntradaInvalida(f"resposta inválida em {qid}: {r!r}")
        if r == "nao_se_aplica" and not por_id[qid].get("admite_nao_se_aplica", False):
            raise EntradaInvalida(f"{qid} não admite 'Não se aplica'")

    aplicaveis = [q for q in apresentadas if respostas.get(q) != "nao_se_aplica"]
    respondidas = [q for q in aplicaveis if q in respostas]
    lacunas = sorted(
        q for q in respondidas
        if por_id[q]["critica"] and (respostas[q] == "nao_sei" or respostas[q] <= 1)
    )
    # cobertura em inteiros: respondidas / aplicáveis >= mínimo / 100
    if not aplicaveis or len(respondidas) * 100 < p.cobertura_minima * len(aplicaveis):
        return neutro("cobertura_insuficiente", aplicaveis=len(aplicaveis),
                      respondidas=len(respondidas), lacunas=lacunas)

    def nota(q: str) -> Decimal:
        r = respostas[q]
        return Decimal("0") if r == "nao_sei" else Decimal(r) / Decimal("4")

    def media(ids: list[str]) -> Decimal | None:
        peso_total = sum((Decimal(por_id[q]["peso"]) for q in ids), Decimal("0"))
        if peso_total == 0:
            return None
        return sum((Decimal(por_id[q]["peso"]) * nota(q) for q in ids), Decimal("0")) / peso_total

    m = media(respondidas)
    M = arredonda(p.base - p.coeficiente * m, CENTESIMO)
    piso_por = [
        q for q in lacunas
        if not p.piso_so_familias_ligadas or familia in por_id[q]["familias"]
    ]
    if piso_por and M < p.piso_lacuna:
        M = p.piso_lacuna
    if not p.minimo <= M <= p.maximo:
        raise EntradaInvalida(f"M calculado {M} fora da faixa")

    niveis = {}
    for funcao in FUNCOES:
        valor = media([q for q in respondidas if por_id[q]["funcao"] == funcao])
        niveis[funcao] = None if valor is None else texto2(valor)
    return {
        "M": texto2(M),
        "motivo": "calculado",
        "m": texto2(m),
        "aplicaveis": len(aplicaveis),
        "respondidas": len(respondidas),
        "niveis_funcao": niveis,
        "lacunas_criticas": lacunas,
        "piso_aplicado_por": piso_por,
        "camada_2_liberada": m >= p.limiar_camada_2,
    }


# ---------------------------------------------------------------- regeneração

def ler_json(rel: str) -> Any:
    return json.loads((CONTEUDO / rel).read_text(encoding="utf-8"))


def gravar_json(rel: str, doc: Any) -> None:
    texto_json = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    (CONTEUDO / rel).write_text(texto_json, encoding="utf-8", newline="\n")


def esperado_caso_score(regra: Regra, entrada: Mapping[str, Any]) -> dict[str, Any]:
    return calcular_score(regra, familia=entrada["familia"], fatores=entrada["fatores"],
                          M=entrada["M"], condicoes=entrada.get("condicoes", []))


def esperado_caso_m(regra: Regra, perguntas: list[Mapping[str, Any]], entrada: Mapping[str, Any]) -> dict[str, Any]:
    return calcular_M(regra, perguntas, entrada["formulario"], entrada["familia"])


def faixa_aceita(regra: Regra, familia: str, score: int, condicoes: Iterable[str], tolerancia: int) -> list[int]:
    """Faixa aceita do conjunto-ouro: score ± tolerância, respeitando pisos e limites.

    Na família com teto (F0) qualquer valor até o teto é aceito, como no rascunho de 16/11.
    """
    baixo = max([0, score - tolerancia] + [regra.pisos[c] for c in condicoes])
    alto = min(regra.limite, score + tolerancia)
    if familia == regra.teto_familia:
        alto = regra.teto_maximo
    return [min(baixo, score), max(alto, score)]


def regenerar() -> list[str]:
    alterados = []
    regra = carregar_regra(ler_json("score/regra-score.json"))
    casos_rel = "score/casos-teste.json"
    if (CONTEUDO / casos_rel).exists():
        casos = ler_json(casos_rel)
        for c in casos["casos_score"]:
            c["esperado"] = esperado_caso_score(regra, c["entrada"])
        quest_rel = "assess/questionario.json"
        if (CONTEUDO / quest_rel).exists():
            perguntas = ler_json(quest_rel)["perguntas"]
            for c in casos["casos_m"]:
                c["esperado"] = esperado_caso_m(regra, perguntas, c["entrada"])
        gravar_json(casos_rel, casos)
        alterados.append(casos_rel)
    ouro_rel = "conjunto-ouro/relatos.json"
    if (CONTEUDO / ouro_rel).exists():
        ouro = ler_json(ouro_rel)
        tolerancia = int(ouro["tolerancia_score"])
        for r in ouro["relatos"]:
            rot = r["rotulos"]
            if rot["estado"] != "classificado":
                r["esperado"] = None
                continue
            calc = calcular_score(regra, familia=rot["familia"], fatores=rot["fatores"],
                                  M=rot["M"], condicoes=rot["condicoes_piso"])
            r["esperado"] = {
                "score": calc["final"],
                "faixa": calc["faixa"],
                "faixa_aceita": faixa_aceita(regra, rot["familia"], calc["final"],
                                             rot["condicoes_piso"], tolerancia),
                "bruto": calc["bruto"],
                "piso_efetivo": calc["piso_efetivo"],
                "teto_familia_aplicado": calc["teto_familia_aplicado"],
            }
        gravar_json(ouro_rel, ouro)
        alterados.append(ouro_rel)
    return alterados


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Cálculo de referência do score e do fator M")
    parser.add_argument("--regenerar", action="store_true",
                        help="recalcula os campos 'esperado' dos casos de teste e do conjunto-ouro")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if args.regenerar:
        for rel in regenerar():
            print(f"regenerado: {rel}")
        return 0
    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
