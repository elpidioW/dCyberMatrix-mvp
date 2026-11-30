#!/usr/bin/env python3
"""Mede a pipeline no conjunto-ouro. Por padrão só o `dev` (o único que pode ser usado para ajustar).

Os casos de outro conjunto são descartados na leitura. `--medir-teste` mede o `teste` e mostra **apenas totais**
(sem ids, rótulos ou textos), para ser usado só com a pipeline congelada.

Uso (a partir de pipeline/):  python avaliar.py [--motor regras|modelo|auto] [--medir-teste] [--detalhes]
"""

import argparse
import csv
import json
import re
import sys
import time
from collections import Counter
from dataclasses import replace
from pathlib import Path

from app import config as configuracao
from app import conteudo, recomendacao, servico
from app.contrato import Abstencao, Classificacao, EntradaAnalisar, EntradaRecomendar, Fatores

sys.path.insert(0, str(conteudo.CONTEUDO / "_ferramentas"))
import referencia_score as ref  # noqa: E402  - cálculo de referência do score (não é o motor do back)


def casos(conjunto: str) -> list[dict]:
    todos = json.loads((conteudo.CONTEUDO / "conjunto-ouro" / "relatos.json").read_text(encoding="utf-8"))["relatos"]
    return [c for c in todos if c["conjunto"] == conjunto]


def comparar(caso: dict, saida, regra) -> dict:
    g, c, d = caso["rotulos"], saida.classificacao, saida.deteccao
    acima = d.resultado == "ameaca" and float(d.confianca) >= conteudo.limiar()
    r = {"deteccao": ("acima_do_limiar" if acima else "abaixo_do_limiar") == g["deteccao"],
         "estado": c.estado == g["estado"]}
    if g["estado"] == "classificado":
        r["familia"] = c.familia == g["familia"]
        r["estagio"] = c.estagio == g["estagio"]
        for f in "IEDAU":
            r[f"fator_{f}"] = c.fatores is not None and getattr(c.fatores, f) == g["fatores"][f]
        valor = None
        if c.fatores is not None:  # usa o M do rótulo: mede só a classificação
            valor = ref.calcular_score(regra, familia=c.familia, fatores=c.fatores.model_dump(), M=g["M"],
                                       condicoes=c.condicoes_piso)["final"]
        faixa = caso["esperado"]["faixa_aceita"]
        r["score_na_faixa"] = valor is not None and faixa[0] <= valor <= faixa[1]
    # aproximação do erro grave que dá para automatizar: ameaça declarada como sem ameaça
    r["ameaca_dita_segura"] = g["familia"] not in (None, "F0") and d.resultado == "sem_ameaca"
    return r


def classificacao_do_gabarito(g: dict) -> Classificacao:
    ok = g["estado"] == "classificado"
    abst = None if ok else Abstencao(condicoes=g.get("condicoes_abstencao") or ["A3"], hipoteses=[h[:2] for h in g.get("hipoteses") or [] if re.match(r"F[0-8]\b", h)],  # no gabarito: "F1 (explicação)" ou texto livre
                                     pergunta_esclarecimento=g.get("pergunta_esclarecimento") or "?")
    return Classificacao(estado=g["estado"], familia=g.get("familia") if ok else None, tipo=g.get("tipo") if ok else None,
                         estagio=g.get("estagio") if ok else None, dimensoes_impacto=g.get("dimensoes_impacto") or [] if ok else [],
                         fatores=Fatores(**g["fatores"]) if ok else None, condicoes_piso=g.get("condicoes_piso") or [] if ok else [],
                         tipos_identificados=[], abstencao=abst)


def medir_recomendacao(conjunto: str, cfg, do_gabarito: bool, detalhes: bool, linhas: list | None = None) -> None:
    primeiras, achadas, esperadas, geradas, recusadas, tempos = [], 0, 0, 0, 0, []
    sinais, origens, condicoes, reconciliados, falhas = Counter(), Counter(), Counter(), 0, 0
    for caso in casos(conjunto):
        g = caso["rotulos"]
        if do_gabarito:
            classificacao, relato = classificacao_do_gabarito(g), caso["relato"]
        else:
            a = servico.analisar(EntradaAnalisar(protocolo=caso["id"], relato=caso["relato"]), cfg)
            classificacao, relato = a.classificacao, a.relato_mascarado
        inicio = time.monotonic()
        r = recomendacao.recomendar(EntradaRecomendar(protocolo=caso["id"], relato_mascarado=relato, classificacao=classificacao), cfg)
        tempos.append(time.monotonic() - inicio)
        sinais.update(x.tipo for x in r.sinalizacoes)
        origens.update(x.origem for x in r.acoes)
        condicoes.update(x.condicao_avaliada.situacao for x in r.acoes if x.condicao_avaliada)
        reconciliados += r.meta.modo == "reconciliada"
        falhas += any("só pelas regras" in x for x in r.meta.avisos)
        if linhas is not None and conjunto == "dev":
            motivo = {x.catalogo_id: x.tipo for x in r.sinalizacoes if x.catalogo_id}
            for x in r.acoes:
                linhas.append({"caso": caso["id"], "catalogo_id": x.catalogo_id, "origem": x.origem, "horizonte": x.horizonte,
                               "ordem": x.ordem, "sinalizacao": motivo.get(x.catalogo_id, ""), "texto": x.texto, "esperada_ou_proibida": ""})
        aceitas = {g["primeira_acao"], *(g.get("primeiras_acoes_aceitas") or [])}
        primeira = r.acoes[0].catalogo_id if r.acoes else None
        primeiras.append(primeira in aceitas)
        normas = {e.norma_id for e in r.enquadramento}
        esperadas += len(g.get("normas") or [])
        achadas += len(normas & set(g.get("normas") or []))
        geradas += sum(a.justificativa is not None for a in r.acoes)
        recusadas += sum("recusada" in x for x in r.meta.avisos)
        if detalhes and conjunto == "dev" and primeira not in aceitas:
            print(f"  {caso['id']}: primeira ação {primeira}, aceitas {sorted(aceitas)} | plano {r.playbook or 'geral'} ({r.motivo_do_plano})")
    tempos.sort()
    origem = "classificação do gabarito (mede a seleção)" if do_gabarito else "ponta a ponta (classificação da pipeline)"
    print(f"recomendação, {origem}: conjunto={conjunto} motor={cfg.motor}")
    print(f"  primeira ação aceita {sum(primeiras)}/{len(primeiras)} | normas do gabarito presentes {achadas}/{esperadas}")
    if cfg.recomendacao == "reconciliada":
        print(f"  reconciliação: {reconciliados} caso(s) combinados, {falhas} só com regra por falha do modelo | ações por origem {dict(origens)}")
        print(f"  sinalizações {dict(sinais)} | condições avaliadas {dict(condicoes)}")
    if cfg.motor != "regras":
        print(f"  justificativas aceitas {geradas}, recusadas pela validação {recusadas} | tempo mediano {tempos[len(tempos) // 2]:.1f}s")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--motor", choices=configuracao.MOTORES, default="regras")
    ap.add_argument("--medir-teste", action="store_true")
    ap.add_argument("--detalhes", action="store_true", help="por caso (só no dev)")
    ap.add_argument("--recomendacao", action="store_true", help="mede /v1/recomendar em vez da classificação")
    ap.add_argument("--planilha", type=Path, help="com --recomendacao: grava as ações do dev em CSV para a equipe anotar")
    a = ap.parse_args()
    cfg = replace(configuracao.carregar(), motor=a.motor)
    conjunto = "teste" if a.medir_teste else "dev"
    regra = ref.carregar_regra(conteudo.regra_score())
    if a.recomendacao:
        medir_recomendacao(conjunto, replace(cfg, motor="regras"), True, a.detalhes)
        linhas: list = []
        medir_recomendacao(conjunto, cfg, False, a.detalhes, linhas if a.planilha else None)
        if a.planilha and linhas:
            with a.planilha.open("w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=list(linhas[0]))
                w.writeheader()
                w.writerows(linhas)
            print(f"planilha para anotação: {a.planilha} ({len(linhas)} linhas, só dev)")
        return 0

    resultados, tempos, sem_modelo = [], [], 0
    for caso in casos(conjunto):
        contexto = EntradaAnalisar(protocolo=caso["id"], relato=caso["relato"])
        inicio = time.monotonic()
        saida = servico.analisar(contexto, cfg)
        tempos.append(time.monotonic() - inicio)
        sem_modelo += any("modelo indisponível" in x for x in saida.meta.avisos)
        r = comparar(caso, saida, regra)
        resultados.append(r)
        if a.detalhes and conjunto == "dev":
            g, c = caso["rotulos"], saida.classificacao
            erros = [k for k, v in r.items() if (v is False and k != "ameaca_dita_segura") or (v and k == "ameaca_dita_segura")]
            print(f"{caso['id']}: esperado {g['familia'] or 'inconclusivo'}/{g.get('estagio') or '-'} {g.get('fatores') or ''} | "
                  f"obtido {c.familia or 'inconclusivo'}/{c.estagio or '-'} {c.fatores.model_dump() if c.fatores else ''} "
                  f"conf {saida.deteccao.confianca} | erros: {', '.join(erros) or 'nenhum'}")

    print(f"\nconjunto={conjunto} motor={a.motor} casos={len(resultados)}")
    chaves = ["deteccao", "estado", "familia", "estagio", "fator_I", "fator_E", "fator_D", "fator_A", "fator_U", "score_na_faixa"]
    for k in chaves:
        vals = [r[k] for r in resultados if k in r]
        if vals:
            print(f"  {k:15} {sum(vals):2}/{len(vals):<2}")
    print(f"  ameaça dita segura: {sum(r['ameaca_dita_segura'] for r in resultados)}")
    tempos.sort()
    print(f"  tempo por caso: mediana {tempos[len(tempos) // 2]:.2f}s, máximo {tempos[-1]:.2f}s")
    if sem_modelo:
        print(f"  ATENÇÃO: em {sem_modelo} caso(s) o modelo não respondeu e valeram só as regras")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
