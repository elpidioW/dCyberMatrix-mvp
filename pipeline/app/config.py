"""Configuração por variáveis de ambiente. Nenhum endereço de servidor fica fixo no código."""

import os
from dataclasses import dataclass

MOTORES = ("auto", "regras", "modelo")
MODOS_RECOMENDACAO = ("regras", "reconciliada")


@dataclass(frozen=True)
class Config:
    ollama_host: str | None
    modelo: str
    motor: str
    host: str
    porta: int
    tempo_limite_s: float
    recomendacao: str = "regras"
    embeddings: bool = False


def carregar() -> Config:
    motor = os.environ.get("PIPELINE_MOTOR", "auto")
    if motor not in MOTORES:
        raise SystemExit(f"PIPELINE_MOTOR deve ser um de {MOTORES}")
    modo = os.environ.get("PIPELINE_RECOMENDACAO", "regras")
    if modo not in MODOS_RECOMENDACAO:
        raise SystemExit(f"PIPELINE_RECOMENDACAO deve ser um de {MODOS_RECOMENDACAO}")
    embeddings = os.environ.get("PIPELINE_EMBEDDINGS", "desligado")
    if embeddings not in ("ligado", "desligado"):
        raise SystemExit("PIPELINE_EMBEDDINGS deve ser ligado ou desligado")
    return Config(
        recomendacao=modo,
        embeddings=embeddings == "ligado",
        ollama_host=os.environ.get("OLLAMA_HOST") or None,
        modelo=os.environ.get("PIPELINE_MODELO", "gemma2:9b"),
        motor=motor,
        host=os.environ.get("PIPELINE_HOST", "127.0.0.1"),
        porta=int(os.environ.get("PIPELINE_PORTA", "8770")),
        tempo_limite_s=float(os.environ.get("PIPELINE_TEMPO_LIMITE", "120")),
    )
