"""Mascaramento de dados pessoais ANTES de qualquer regra ou modelo.

Cobre o que tem formato reconhecível: e-mail (inclusive por extenso, "fulano arroba site ponto com"), CPF, CNPJ, cartão, RG, telefone, chave Pix aleatória, agência/conta,
parâmetros de URL e nomes introduzidos por frases como "meu nome é". **Não garante remover nomes soltos no texto**
nem endereços; o relato original não deve ser tratado como anônimo depois daqui.
Valores em reais e datas são preservados, porque pesam na classificação.
"""

import re


def _luhn(digitos: str) -> bool:
    soma = 0
    for i, c in enumerate(reversed(digitos)):
        n = int(c) * (2 if i % 2 else 1)
        soma += n - 9 if n > 9 else n
    return soma % 10 == 0


def _cartao(m: re.Match) -> str:
    digitos = re.sub(r"\D", "", m.group(0))
    return "[CARTAO]" if 13 <= len(digitos) <= 19 and _luhn(digitos) else m.group(0)


def _cnpj(m: re.Match) -> str:
    """Com barra, é CNPJ pelo formato; sem barra (só dígitos ou espaços), só se os dígitos verificadores conferem."""
    if "/" in m.group(0):
        return "[CNPJ]"
    d = [int(c) for c in re.sub(r"\D", "", m.group(0))]
    if len(set(d)) == 1:
        return m.group(0)
    for n in (12, 13):
        pesos = list(range(n - 7, 1, -1)) + list(range(9, 1, -1))
        resto = sum(a * b for a, b in zip(d, pesos)) % 11
        if d[n] != (0 if resto < 2 else 11 - resto):
            return m.group(0)
    return "[CNPJ]"


def _url(m: re.Match) -> str:
    """Mantém esquema, domínio e caminho (úteis para a análise); remove usuário embutido e parâmetros."""
    url = re.sub(r"(://)[^/@\s]+@", r"\1[USUARIO]@", m.group(0))
    return re.sub(r"([?#]).+$", r"\1[PARAMETROS]", url)


# e-mail escrito por extenso: "joana arroba exemplo ponto com", "joana (at) exemplo [dot] com", "joana @ exemplo . com".
# "at" e "dot" só entre parênteses ou colchetes; o ponto com espaços precisa de espaço dos dois lados, para não engolir a
# palavra depois do fim de uma frase ("...exemplo.com. Depois").
_ARROBA = r"(?:\s*@\s*|\s*[(\[{]\s*(?:at|arroba)\s*[)\]}]\s*|\s+arroba\s+)"
_PONTO = r"(?:\.|\s+\.\s+|\s*[(\[{]\s*(?:dot|ponto)\s*[)\]}]\s*|\s+ponto\s+)"
EMAIL_POR_EXTENSO = re.compile(rf"(?<![\w.+-])[\w+-]+(?:{_PONTO}[\w+-]+)*{_ARROBA}[\w-]+(?:{_PONTO}[\w-]+)+", re.I)

# a ordem importa: o mais específico primeiro
REGRAS = [
    ("url", re.compile(r"https?://[^\s<>\"']+", re.I), _url),
    ("email", re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[EMAIL]"),
    ("email", EMAIL_POR_EXTENSO, "[EMAIL]"),
    ("chave_pix", re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I), "[CHAVE_PIX]"),
    ("cnpj", re.compile(r"(?<!\d)\d{2}[. ]?\d{3}[. ]?\d{3}[/ ]?\d{4}[- ]?\d{2}(?!\d)"), _cnpj),
    ("cartao", re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)"), _cartao),
    ("cpf", re.compile(r"(?<!\d)\d{3}[. ]\d{3}[. ]\d{3}[- .]?\d{2}(?!\d)"), "[CPF]"),  # pontos ou espaços
    ("rg", re.compile(r"(?<![\w.])\d{1,2}\.\d{3}\.\d{3}-[\dxX](?!\w)"), "[RG]"),
    ("telefone", re.compile(r"(?<![\d.,])(?:\+?55[\s-]?)?(?:\(\d{2}\)|\d{2})[\s-]?9?\d{4}[\s-]?\d{4}(?![\d.,])"), "[TELEFONE]"),
    ("telefone", re.compile(r"(?<![\d.,/-])9\d{4}-\d{4}(?!\d)"), "[TELEFONE]"),
    ("documento", re.compile(r"(?<![\d.,])\d{11}(?![\d.,])"), "[DOCUMENTO]"),  # 11 dígitos soltos: CPF ou telefone
    ("conta_bancaria", re.compile(r"\b(ag[eê]ncia|ag\.?|conta|c/c)(\s*(?:n[ºo°.]\s*)?:?\s*)\d[\d.-]{2,}\d", re.I), r"\1\2[CONTA]"),
    ("nome", re.compile(r"(?i:\b(meu nome (?:é|e)|me chamo|aqui (?:é|e) (?:o|a))\s+)[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+){0,4}"),
     lambda m: m.group(1) + " [NOME]"),
]


def mascarar(texto: str) -> tuple[str, list[str]]:
    """Devolve (texto mascarado, tipos encontrados em ordem alfabética)."""
    tipos: set[str] = set()
    for tipo, padrao, troca in REGRAS:
        novo = padrao.sub(troca, texto)
        if novo != texto:
            tipos.add(tipo)
            texto = novo
    return texto, sorted(tipos)
