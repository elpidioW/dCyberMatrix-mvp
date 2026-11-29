"""Configuração por variáveis de ambiente. Nenhum endereço de servidor fica fixo no código."""

import os
from dataclasses import dataclass

MOTORES = ("auto", "regras", "modelo")


@dataclass(frozen=True)
class Config:
    ollama_host: str | None
    modelo: str
    motor: str
    host: str
    porta: int
    tempo_limite_s: float


def carregar() -> Config:
    motor = os.environ.get("PIPELINE_MOTOR", "auto")
    if motor not in MOTORES:
        raise SystemExit(f"PIPELINE_MOTOR deve ser um de {MOTORES}")
    return Config(
        ollama_host=os.environ.get("OLLAMA_HOST") or None,
        modelo=os.environ.get("PIPELINE_MODELO", "gemma2:9b"),
        motor=motor,
        host=os.environ.get("PIPELINE_HOST", "127.0.0.1"),
        porta=int(os.environ.get("PIPELINE_PORTA", "8770")),
        tempo_limite_s=float(os.environ.get("PIPELINE_TEMPO_LIMITE", "120")),
    )
