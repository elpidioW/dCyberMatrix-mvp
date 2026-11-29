"""Orquestra: mascarar -> regras -> (modelo) -> reconciliar -> montar a saída do contrato."""

import re
import time

from . import conteudo, modelo, regras
from .contrato import (Abstencao, Classificacao, Deteccao, EntradaAnalisar, Fatores, Mascaramento, Meta, Pergunta,
                       SaidaAnalisar, Sinal, TipoIdentificado)
from .mascaramento import mascarar

PERGUNTA_PADRAO = "O que aconteceu depois: alguém clicou, informou senha ou código, instalou algo ou fez um pagamento?"


def _normal(t: str) -> str:
    return " ".join(regras.dobrar(t).split())


def _do_modelo(s: modelo.SaidaModelo, texto: str, avisos: list[str]) -> regras.Leitura:
    """Converte a resposta do modelo, descartando o que não se sustenta no relato."""
    base = _normal(texto)

    def literal(trecho: str) -> bool:
        t = _normal(trecho).strip(" .\"'")
        return len(t) >= 4 and t in base

    r = regras.Leitura(resultado=s.resultado, familia=s.familia, estagio=s.estagio, tipo=s.tipo, confianca=s.confianca)
    r.sinais = [(x.sinal[:120], x.trecho) for x in s.sinais if literal(x.trecho)]
    if len(r.sinais) < len(s.sinais):
        avisos.append(f"modelo: {len(s.sinais) - len(r.sinais)} sinal(is) sem trecho no relato, descartado(s)")
    validos = conteudo.tipos()
    descartados = 0
    for t in s.tipos_identificados:
        if t.id in validos and literal(t.evidencia) and all(x["id"] != t.id for x in r.tipos):
            r.tipos.append(t.model_dump())
        else:
            descartados += 1
    if descartados:
        avisos.append(f"modelo: {descartados} tipo(s) com id inválido, repetido ou sem trecho no relato, descartado(s)")
    if r.tipo:  # `tipo` é o nome; o modelo às vezes devolve o id da categoria
        r.tipo = conteudo.tipos().get(r.tipo.strip(), r.tipo)[:80]
    r.dimensoes = sorted(set(s.dimensoes_impacto))
    r.pisos = sorted(set(s.condicoes_piso))

    # coerência
    if r.resultado == "sem_ameaca":
        r.familia, r.estagio = "F0", "E0"
    if r.familia == "F0" and r.resultado == "ameaca":
        r.resultado = "sem_ameaca"
    if r.resultado == "inconclusivo":
        r.familia, r.estagio, r.tipo = None, None, None
        r.fatores, r.pisos = {}, []
        r.abstencao = {"condicoes": ["A3"], "hipoteses": [s.familia] if s.familia != "F0" else [],
                       "pergunta": s.pergunta_esclarecimento or PERGUNTA_PADRAO}
        return r
    if r.familia == "F0":
        r.fatores, r.pisos = {"I": 0, "E": 0, "D": 0, "A": 0, "U": 0}, []
    else:
        r.fatores = {"I": s.fatores.I, "E": int(r.estagio[1]), "D": s.fatores.D, "A": s.fatores.A, "U": s.fatores.U}  # E = estágio
    return r


def _inconclusivo(base: regras.Leitura, condicoes, hipoteses, confianca, pergunta=PERGUNTA_PADRAO) -> regras.Leitura:
    return regras.Leitura(resultado="inconclusivo", confianca=confianca, sinais=base.sinais, tipos=base.tipos,
                          abstencao={"condicoes": condicoes, "hipoteses": hipoteses, "pergunta": pergunta},
                          pede_acao=base.pede_acao, injecao=base.injecao)


def reconciliar(rg: regras.Leitura, md: regras.Leitura, avisos: list[str]) -> regras.Leitura:
    """Combina os dois motores. Evidência afirmada no relato (regra forte) prevalece (R1); divergência baixa a confiança."""
    if md.familia == "F3" and rg.familia == "F1" and "senha_informada" in rg.achados and "conta_invadida" not in rg.achados:
        avisos.append("R3: senha informada sem acesso de terceiro confirmado é F1, não F3")
        md.familia, md.estagio, md.fatores = "F1", rg.estagio, {**md.fatores, "E": int(rg.estagio[1])}
    if md.familia and md.familia == rg.familia:
        r = md
        r.confianca = min(0.95, max(rg.confianca, md.confianca) + 0.05)
        r.pisos = sorted(set(md.pisos) | set(rg.pisos))
        if md.estagio != rg.estagio:
            avisos.append(f"estágio diverge: regras {rg.estagio}, modelo {md.estagio}; mantido o das regras")
            r.estagio, r.fatores = rg.estagio, {**md.fatores, "E": int(rg.estagio[1])}
            r.confianca -= 0.1
        vistos = {t["id"] for t in r.tipos}
        r.tipos += [t for t in rg.tipos if t["id"] not in vistos]
    elif rg.forca == "forte":
        r = rg
        avisos.append(f"família diverge: regras {rg.familia} (evidência afirmada), modelo {md.familia}; mantidas as regras")
        r.confianca = min(r.confianca, 0.7)
    elif rg.familia is None and md.familia:
        r = md
        r.confianca = min(md.confianca, 0.75)  # só o modelo sustenta
        r.pisos = list(md.pisos)
    elif md.familia is None and rg.familia and rg.forca in ("forte", "media"):
        r = rg
        r.confianca = min(r.confianca, 0.7 if rg.forca == "forte" else 0.62)
        avisos.append(f"modelo inconclusivo; mantidas as regras ({rg.familia}, evidência {rg.forca})")
    elif md.familia is None:
        r = _inconclusivo(rg, (md.abstencao or {}).get("condicoes", ["A3"]), [rg.familia] if rg.familia else [], 0.45,
                          (md.abstencao or {}).get("pergunta", PERGUNTA_PADRAO))
    elif rg.forca == "fraca":
        r = md
        r.confianca = min(md.confianca, 0.65)
        avisos.append(f"família diverge: regras {rg.familia} (sinal fraco), modelo {md.familia}; mantido o modelo")
    else:
        avisos.append(f"família diverge: regras {rg.familia}, modelo {md.familia}")
        r = _inconclusivo(rg, ["A2"], sorted({rg.familia, md.familia}), 0.5)
        if rg.resultado == "ameaca" and md.resultado == "ameaca":  # os dois veem ameaça: só a família fica em aberto
            r.resultado, r.confianca = "ameaca", min(rg.confianca, md.confianca)
            r.incidente = True if min(rg.estagio, md.estagio) >= "E3" else None
    r.sinais = rg.sinais + [s for s in md.sinais if s not in rg.sinais]
    r.pede_acao, r.injecao, r.achados, r.util = rg.pede_acao, rg.injecao, rg.achados, rg.util
    return r


def guardas(r: regras.Leitura, rg: regras.Leitura, avisos: list[str]) -> regras.Leitura:
    """R8 e limiar: valem para qualquer motor."""
    if r.familia == "F0" and (rg.pede_acao or rg.familia not in (None, "F0")):
        avisos.append("R8: há pedido de ação ou sinal de ameaça; F0 trocado por inconclusivo")
        return _inconclusivo(r, ["A1"], sorted({"F0", rg.familia or "F1"}), min(r.confianca, 0.5))
    if r.familia and r.familia != "F0" and r.confianca < conteudo.limiar():
        return _inconclusivo(r, ["A1"], [r.familia], r.confianca)
    return r


def criterios_fixos(r: regras.Leitura, rg: regras.Leitura, avisos: list[str]) -> regras.Leitura:
    """Estágio mínimo pelo que o relato afirma e urgência pelo estágio valem sobre a resposta do modelo."""
    if not r.familia or r.familia == "F0":
        return r
    minimo = regras.estagio_minimo(rg.achados)
    if minimo and r.estagio < minimo:
        avisos.append(f"estágio elevado de {r.estagio} para {minimo}: o relato afirma a ação")
        r.estagio = minimo
    ransomware = "ransomware_ativo" in r.pisos or (r.familia == "F2" and "arquivos_cifrados" in rg.achados)
    r.fatores = {**r.fatores, "E": int(r.estagio[1]), "U": regras.urgencia(r.estagio, ransomware, rg.achados, rg.util)}
    return r


def perguntas_para(r: regras.Leitura, entrada: EntradaAnalisar) -> list[Pergunta]:
    """No máximo uma rodada (taxonomia.abstencao.comportamento): só pergunta se ainda não houve respostas."""
    if entrada.respostas_triagem or r.abstencao is None:
        return []
    return [Pergunta(id="T1", texto=r.abstencao["pergunta"])]


def analisar(entrada: EntradaAnalisar, config) -> SaidaAnalisar:
    inicio = time.monotonic()
    avisos: list[str] = []
    mascarado, tipos_mascarados = mascarar(entrada.relato)
    respostas = [mascarar(x.resposta)[0] for x in entrada.respostas_triagem]
    texto = ". ".join([mascarado.rstrip(" .")] + respostas) if respostas else mascarado

    rg = regras.classificar(texto, entrada.contexto.model_dump())
    if rg.injecao:
        avisos.append("o relato contém instrução dirigida ao sistema; o trecho foi ignorado pelas regras")
    r, motor, usado = rg, "regras", None
    if config.motor != "regras":
        try:
            saida, _ = modelo.classificar(texto, config)
            md = _do_modelo(saida, texto, avisos)
            r = md if config.motor == "modelo" else reconciliar(rg, md, avisos)
            motor, usado = ("modelo" if config.motor == "modelo" else "regras+modelo"), config.modelo
        except modelo.ModeloIndisponivel as exc:
            avisos.append(f"modelo indisponível ({exc}); resposta só com regras")
            r = rg
    r = guardas(r, rg, avisos)
    if motor != "regras":
        r = criterios_fixos(r, rg, avisos)

    classificado = r.abstencao is None
    origem = {"regras": "heurística das regras (não calibrada)",
              "modelo": "autoavaliação do modelo (não calibrada)",
              "regras+modelo": "concordância entre regras e modelo (não calibrada)"}[motor]
    sinais = [Sinal(sinal=s, trecho=t, fonte="regra" if (s, t) in rg.sinais else "modelo") for s, t in r.sinais][:8]
    abst = None
    if not classificado:
        a = r.abstencao
        abst = Abstencao(condicoes=a["condicoes"], hipoteses=a["hipoteses"], pergunta_esclarecimento=a["pergunta"])
    return SaidaAnalisar(
        protocolo=entrada.protocolo,
        relato_mascarado=mascarado,
        mascaramento=Mascaramento(aplicado=True, tipos=tipos_mascarados),
        deteccao=Deteccao(
            resultado=r.resultado,
            incidente_confirmado=(r.estagio in ("E3", "E4")) if classificado else r.incidente,
            confianca=f"{max(0.0, min(1.0, r.confianca)):.2f}",
            origem_da_confianca=origem,
            sinais=sinais),
        classificacao=Classificacao(
            estado="classificado" if classificado else "inconclusivo",
            familia=r.familia if classificado else None,
            tipo=r.tipo if classificado else None,
            estagio=r.estagio if classificado else None,
            dimensoes_impacto=r.dimensoes if classificado else [],
            fatores=Fatores(**r.fatores) if classificado else None,
            condicoes_piso=r.pisos if classificado else [],
            tipos_identificados=[TipoIdentificado(**t) for t in r.tipos],
            abstencao=abst),
        perguntas=perguntas_para(r, entrada),
        meta=Meta(motor=motor, modelo=usado, taxonomia=conteudo.taxonomia()["versao"],
                  tempo_ms=int((time.monotonic() - inicio) * 1000), avisos=avisos))
