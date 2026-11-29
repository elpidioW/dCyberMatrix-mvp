"""Contrato v0.1 em código (ver docs/contrato-pipeline.md). Entrada e saída passam por estes modelos."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CONTRATO = "0.1"
Familia = Literal["F0", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8"]
Estagio = Literal["E0", "E1", "E2", "E3", "E4"]
Dimensao = Literal["confidencialidade", "integridade", "disponibilidade", "financeiro", "dados_pessoais"]
Piso = Literal["ransomware_ativo", "vazamento_sensivel_confirmado", "perda_financeira_em_andamento"]
Resultado = Literal["ameaca", "sem_ameaca", "inconclusivo"]
Papel = Literal["vetor", "execucao", "impacto"]
Situacao = Literal["confirmado", "observado", "suspeito"]


class Estrito(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- entrada ----------
class Contexto(Estrito):
    meio_pagamento: str | None = Field(None, max_length=40)
    setor: str | None = Field(None, max_length=80)
    trata_dados_pessoais: bool | None = None


class RespostaTriagem(Estrito):
    id: str = Field(max_length=40)
    resposta: str = Field(max_length=500)


class EntradaAnalisar(Estrito):
    contrato: Literal["0.1"] = CONTRATO
    protocolo: str = Field(min_length=1, max_length=60, pattern=r"^[A-Za-z0-9._-]+$")
    relato: str = Field(min_length=1, max_length=8000)
    contexto: Contexto = Field(default_factory=Contexto)
    respostas_triagem: list[RespostaTriagem] = Field(default_factory=list, max_length=5)


# ---------- saída ----------
class Sinal(Estrito):
    sinal: str
    trecho: str
    fonte: Literal["regra", "modelo"]


class Deteccao(Estrito):
    resultado: Resultado
    incidente_confirmado: bool | None  # None quando inconclusivo
    confianca: str
    origem_da_confianca: str
    sinais: list[Sinal]


class Fatores(Estrito):
    I: int = Field(ge=0, le=4)
    E: int = Field(ge=0, le=4)
    D: int = Field(ge=0, le=4)
    A: int = Field(ge=0, le=4)
    U: int = Field(ge=0, le=4)


class TipoIdentificado(Estrito):
    id: str
    papel: Papel
    situacao: Situacao
    evidencia: str


class Abstencao(Estrito):
    condicoes: list[Literal["A1", "A2", "A3", "A4", "A5", "A6"]]
    hipoteses: list[Familia]
    pergunta_esclarecimento: str


class Classificacao(Estrito):
    estado: Literal["classificado", "inconclusivo"]
    familia: Familia | None
    tipo: str | None
    estagio: Estagio | None
    dimensoes_impacto: list[Dimensao]
    fatores: Fatores | None
    condicoes_piso: list[Piso]
    tipos_identificados: list[TipoIdentificado]
    abstencao: Abstencao | None


class Pergunta(Estrito):
    id: str
    texto: str


class Meta(Estrito):
    motor: Literal["regras", "modelo", "regras+modelo"]
    modelo: str | None
    taxonomia: str
    tempo_ms: int
    avisos: list[str]


class Mascaramento(Estrito):
    aplicado: bool
    tipos: list[str]


class SaidaAnalisar(Estrito):
    contrato: Literal["0.1"] = CONTRATO
    protocolo: str
    relato_mascarado: str
    mascaramento: Mascaramento
    deteccao: Deteccao
    classificacao: Classificacao
    perguntas: list[Pergunta]
    meta: Meta


# ---------- /v1/recomendar ----------
Selo = Literal["aplica_se", "pode_se_aplicar", "contexto"]
Faixa = Literal["baixo", "moderado", "alto", "critico"]


class Score(Estrito):
    valor: int = Field(ge=0, le=100)
    faixa: Faixa


class EntradaRecomendar(Estrito):
    contrato: Literal["0.1"] = CONTRATO
    protocolo: str = Field(min_length=1, max_length=60, pattern=r"^[A-Za-z0-9._-]+$")
    relato_mascarado: str = Field(min_length=1, max_length=8000)
    classificacao: Classificacao
    score: Score | None = None  # caso inconclusivo não tem score
    contexto: Contexto = Field(default_factory=Contexto)


class Documento(Estrito):
    doc_id: str
    camada: Literal["legal", "instrucional"]
    fonte: str
    dispositivo: str
    idioma: Literal["pt", "en"]
    titulo: str | None
    trecho: str | None  # None quando a licença só permite identificador e título
    url: str | None
    origem: str
    revisao: str
    licenca: str | None  # None na camada legal (ato oficial)
    credito: str | None  # deve acompanhar o trecho quando ele for exibido


class Justificativa(Estrito):
    texto: str
    citacoes: list[str]
    origem: Literal["modelo"] = "modelo"


class CondicaoAvaliada(Estrito):
    situacao: Literal["vale", "nao_vale", "nao_sei"]
    trecho: str | None  # trecho do relato que sustenta "vale" ou "nao_vale"


class Acao(Estrito):
    catalogo_id: str
    horizonte: Literal["contingencia", "intervencao", "depois", "prevencao"]
    ordem: int
    texto: str
    porque: str | None
    condicao: str | None
    quem_executa: str | None
    prazo: str | None
    como_verificar: str | None
    irreversivel: bool
    verificar: bool
    normas: list[str]
    apoio: list[Documento]
    justificativa: Justificativa | None
    origem: Literal["regra", "modelo", "ambos"] = "regra"
    condicao_avaliada: CondicaoAvaliada | None = None  # só no modo reconciliada


class NaoFaca(Estrito):
    catalogo_id: str
    texto: str


class Enquadramento(Estrito):
    norma_id: str
    registro_id: str | None  # None: a norma não está no corpus
    nome: str
    resumo: str
    selo: Selo
    motivo: str
    verificar: bool
    trechos: list[Documento]


class BaseDeApoio(Estrito):
    aviso: str
    leitura_complementar: list[Documento]
    referencias_instrucionais: list[Documento]
    sugestoes_por_semelhanca: list[Documento] = Field(default_factory=list)


class Sinalizacao(Estrito):
    tipo: Literal["primeira_acao_divergente", "ordem_alterada", "acao_acrescentada", "sugestao_recusada", "modelo_sugere_remover"]
    catalogo_id: str | None
    detalhe: str


class MetaRecomendar(Estrito):
    motor: Literal["regras", "regras+modelo"]
    modelo: str | None
    catalogo: str
    base: str
    tempo_ms: int
    avisos: list[str]
    modo: Literal["regras", "reconciliada"] = "regras"  # o modo que de fato montou o plano
    embeddings: str | None = None  # modelo usado nas sugestões por semelhança


class SaidaRecomendar(Estrito):
    contrato: Literal["0.1"] = CONTRATO
    protocolo: str
    playbook: str | None
    variante: str | None
    motivo_do_plano: str
    acoes: list[Acao]
    nao_faca: list[NaoFaca]
    enquadramento: list[Enquadramento]
    base_de_apoio: BaseDeApoio
    escalonar: bool
    sinalizacoes: list[Sinalizacao] = Field(default_factory=list)  # para revisão; vazio no modo regras
    meta: MetaRecomendar
