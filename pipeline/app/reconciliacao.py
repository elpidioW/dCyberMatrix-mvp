"""Reconciliação da recomendação (modo `reconciliada`): a regra e o modelo propõem; este módulo combina, com travas.

A combinação é **assimétrica**, porque errar numa recomendação pode causar dano:
- nenhuma ação da regra é removida; se o modelo achar que não se aplica, isso vira sinalização;
- o modelo só acrescenta ações de um conjunto fechado do catálogo, com um trecho literal do relato como evidência,
  no máximo MAX_ACRESCIMOS, no fim do horizonte delas, e nunca uma ação irreversível;
- a primeira ação é sempre a da regra; dentro de cada horizonte, o modelo pode trocar a ordem **entre as ações que ele
  também escolheu** (as demais não mudam de lugar);
- a `condicao` em texto livre só recebe "vale" ou "nao_vale" com trecho literal do relato; sem isso, "nao_sei";
- `nao_faca`, enquadramento legal e escalonamento não passam pelo modelo;
- caso inconclusivo ou sem ameaça (F0) não vai ao modelo.
"""

from . import conteudo, selecao
from .contrato import Classificacao
from .regras import literal

MAX_ACRESCIMOS = 3
ORDEM_HORIZONTES = ("contingencia", "intervencao", "depois", "prevencao")
FORA_DAS_CANDIDATAS = {"GER-04", "GER-05", "GER-06"}  # esclarecimento, "nada a fazer" e "fora de escopo": só pela regra


def aplicavel(c: Classificacao) -> bool:
    return c.estado == "classificado" and c.familia != "F0"


def horizonte_de(acao: dict) -> str:
    return acao.get("horizonte") or "contingencia"


def candidatas(c: Classificacao, meio: str | None, plano: dict) -> list[str]:
    """O conjunto fechado oferecido ao modelo: ações do catálogo compatíveis com a família e o meio, mais as do plano."""
    da_regra = [i for i, _ in plano["acoes"]]
    saida = list(da_regra)
    for a in selecao.catalogo()["acoes"]:
        i = a["catalogo_id"]
        if i in saida or a["tipo"] == "nao_faca" or i in FORA_DAS_CANDIDATAS or a.get("irreversivel"):
            continue
        if a.get("familias") and c.familia not in a["familias"]:
            continue
        if not a.get("familias") and a["tipo"] != "geral":
            continue
        if a.get("meios_pagamento") and meio not in a["meios_pagamento"]:
            continue
        saida.append(i)
    return saida


def reconciliar(plano: dict, proposta, relato: str, permitidas: list[str]) -> dict:
    """{'acoes': [(id, horizonte, origem)], 'condicoes': {id: (situacao, trecho|None)}, 'sinalizacoes': [(tipo, id, detalhe)]}."""
    catalogo = selecao.catalogo()["por_id"]
    sinais: list[tuple[str, str | None, str]] = []
    da_regra = [i for i, _ in plano["acoes"]]
    escolhidas: dict[str, str] = {}  # id -> evidência, na ordem de prioridade dada pelo modelo
    for item in proposta.selecionadas:
        escolhidas.setdefault(item.catalogo_id, item.evidencia)

    if escolhidas and da_regra and next(iter(escolhidas)) != da_regra[0]:
        sinais.append(("primeira_acao_divergente", next(iter(escolhidas)),
                       f"o modelo começaria por esta ação; mantida a da regra ({da_regra[0]})"))

    # ações da regra: todas ficam; troca de ordem só entre as que o modelo também escolheu, no mesmo horizonte
    acoes = [(i, h) for i, h in plano["acoes"]]
    posicao_modelo = {i: n for n, i in enumerate(escolhidas)}
    for horizonte in ORDEM_HORIZONTES:
        posicoes = [n for n, (i, h) in enumerate(acoes) if h == horizonte and i in posicao_modelo and n != 0]
        antes = [acoes[n] for n in posicoes]
        depois = sorted(antes, key=lambda x: posicao_modelo[x[0]])
        if depois != antes:
            for n, x in zip(posicoes, depois):
                acoes[n] = x
            sinais.append(("ordem_alterada", None, f"horizonte {horizonte}: ordem das ações em comum segue a do modelo"))
    finais = [(i, h, "ambos" if i in escolhidas else "regra") for i, h in acoes]

    # acréscimos do modelo
    aceitos = 0
    for i, evidencia in escolhidas.items():
        if i in da_regra:
            continue
        motivo = None
        if i not in permitidas or i not in catalogo:
            motivo = "fora das ações permitidas para este caso"
        elif catalogo[i].get("irreversivel"):
            motivo = "ação irreversível não pode ser acrescentada pelo modelo"
        elif not literal(evidencia, relato):
            motivo = "sem trecho do relato que a sustente"
        elif aceitos >= MAX_ACRESCIMOS:
            motivo = f"limite de {MAX_ACRESCIMOS} acréscimos"
        if motivo:
            sinais.append(("sugestao_recusada", i, motivo))
            continue
        horizonte = horizonte_de(catalogo[i])
        grau = ORDEM_HORIZONTES.index(horizonte)
        # depois da última ação do mesmo horizonte ou de um anterior, e nunca antes da primeira ação da regra
        destino = max([n + 1 for n, (_, h, _) in enumerate(finais) if ORDEM_HORIZONTES.index(h) <= grau] + [min(1, len(finais))])
        finais.insert(destino, (i, horizonte, "modelo"))
        sinais.append(("acao_acrescentada", i, f"evidência no relato: {evidencia}"))
        aceitos += 1

    presentes = {i for i, _, _ in finais}
    for item in proposta.nao_se_aplicam:
        if item.catalogo_id in da_regra:
            sinais.append(("modelo_sugere_remover", item.catalogo_id, f"mantida; justificativa do modelo não validada: {item.motivo[:200]}"))

    condicoes: dict[str, tuple[str, str | None]] = {i: ("nao_sei", None) for i in presentes if catalogo[i].get("condicao")}
    for item in proposta.condicoes:
        if item.catalogo_id in condicoes and item.situacao != "nao_sei" and literal(item.trecho or "", relato):
            condicoes[item.catalogo_id] = (item.situacao, item.trecho)
    return {"acoes": finais, "condicoes": condicoes, "sinalizacoes": sinais}


def resumo_do_caso(c: Classificacao) -> str:
    familia = next(f for f in conteudo.taxonomia()["familias"] if f["codigo"] == c.familia)
    return (f"família {c.familia} ({familia['nome']}), estágio {c.estagio}, tipo {c.tipo or 'não informado'}, "
            f"impacto em: {', '.join(c.dimensoes_impacto) or 'não informado'}")
