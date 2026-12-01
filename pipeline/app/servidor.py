"""Servidor HTTP da pipeline (biblioteca padrão). Não grava nem registra o texto dos relatos.

Uso (a partir de pipeline/):  python -m app.servidor
"""

import json
import logging
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from pydantic import ValidationError

from . import config as configuracao
from . import conteudo, modelo, recomendacao, semantica, servico
from .contrato import CONTRATO, EntradaAnalisar, EntradaRecomendar

LIMITE_CORPO = 64 * 1024
log = logging.getLogger("pipeline")


class ServidorIPv6(ThreadingHTTPServer):
    """Escuta em IPv6 e também em IPv4 (pilha dupla). Usado quando PIPELINE_HOST é um endereço IPv6, como "::"."""

    address_family = socket.AF_INET6

    def server_bind(self) -> None:
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


def criar(config) -> ThreadingHTTPServer:
    class Tratador(BaseHTTPRequestHandler):
        server_version = "dcybermatrix-pipeline"

        def _responder(self, status: int, corpo: dict) -> None:
            dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(dados)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(dados)

        def _erro(self, status: int, codigo: str, mensagem: str, campos=None) -> None:
            erro = {"codigo": codigo, "mensagem": mensagem}
            if campos:
                erro["campos"] = campos
            self._responder(status, {"contrato": CONTRATO, "erro": erro})

        def do_GET(self):  # noqa: N802
            if self.path != "/v1/saude":
                return self._erro(404, "nao_encontrado", "rota inexistente")
            estado = {"ok": None, "detalhe": "motor por regras"}
            if config.motor != "regras":
                ok, detalhe = modelo.disponivel(config)
                estado = {"ok": ok, "detalhe": detalhe}
            self._responder(200, {"contrato": CONTRATO, "motor": config.motor, "modelo": {"nome": config.modelo, **estado},
                                  "recomendacao": config.recomendacao,
                                  "embeddings": semantica.estado() if config.embeddings else "desligado",
                                  "conteudo": {"taxonomia": conteudo.taxonomia()["versao"], "regra_score": conteudo.regra_score()["versao"]}})

        def do_POST(self):  # noqa: N802
            rotas = {"/v1/analisar": (EntradaAnalisar, servico.analisar),
                     "/v1/recomendar": (EntradaRecomendar, recomendacao.recomendar)}
            if self.path not in rotas:
                return self._erro(404, "nao_encontrado", "rota inexistente")
            try:
                tamanho = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                tamanho = -1
            if not 0 < tamanho <= LIMITE_CORPO:
                return self._erro(400, "corpo_invalido", "corpo ausente ou maior que 64 KB")
            try:
                dados = json.loads(self.rfile.read(tamanho).decode("utf-8"))
                modelo_entrada, executar = rotas[self.path]
                entrada = modelo_entrada.model_validate(dados)
            except ValidationError as exc:  # só os nomes dos campos: nunca o valor recebido
                campos = sorted({".".join(str(p) for p in e["loc"]) + ": " + e["type"] for e in exc.errors()})
                return self._erro(400, "entrada_invalida", "entrada fora do contrato", campos)
            except (UnicodeDecodeError, json.JSONDecodeError):
                return self._erro(400, "corpo_invalido", "JSON inválido")
            if not any(c.isalpha() for c in getattr(entrada, "relato", getattr(entrada, "relato_mascarado", ""))):
                return self._erro(422, "relato_ilegivel", "relato vazio ou sem texto")
            try:
                saida = executar(entrada, config)
            except Exception as exc:  # noqa: BLE001
                log.error("falha em %s: %s", self.path, type(exc).__name__)  # sem mensagem: poderia conter o relato
                return self._erro(500, "falha_interna", "falha interna")
            log.info("%s motor=%s tempo_ms=%d", self.path, saida.meta.motor, saida.meta.tempo_ms)
            self._responder(200, saida.model_dump(mode="json"))

        def log_message(self, *_):  # o log padrão é substituído pelo acima
            pass

    if ":" in config.host:
        try:
            return ServidorIPv6((config.host, config.porta), Tratador)
        except OSError:  # máquina sem IPv6: segue só em IPv4
            if config.host != "::":
                raise
            log.warning("IPv6 indisponível: escutando só em IPv4 (0.0.0.0)")
            return ThreadingHTTPServer(("0.0.0.0", config.porta), Tratador)
    return ThreadingHTTPServer((config.host, config.porta), Tratador)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    config = configuracao.carregar()
    servidor = criar(config)
    host, porta = servidor.server_address[:2]
    log.info("pipeline em %s porta %d (motor=%s, modelo=%s, recomendacao=%s, embeddings=%s)", host, porta,
             config.motor, config.modelo, config.recomendacao, semantica.estado() if config.embeddings else "desligado")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
