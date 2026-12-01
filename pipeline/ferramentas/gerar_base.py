#!/usr/bin/env python3
"""Gera `pipeline/dados/base_conhecimento.json`, a base do RAG, a partir da base de conhecimento do projeto.

Entram:
- camada legal: artigos vigentes (`texto_ativo`) das normas brasileiras citadas em `conteudo/normas/normas.json` ou
  ligadas por `dicionario_preliminar.csv`;
- camada instrucional, conforme a licença de cada fonte (pipeline/NOTICE.md): NIST (CSF 2.0, SP 800-61r3, SP 800-53),
  OWASP Top 10:2025 e CWE **com trecho**; OWASP ASVS com identificador e título; CIS Controls **só com identificador**
  (título apenas quando o catálogo da equipe já o cita); CSA CCM **só com identificador**. CIS Benchmarks ficam de fora;
- ligações: categoria (103) -> documentos, dos dois dicionários, e as relações oficiais CSF -> controles.

Tudo o que vem dos dicionários é rascunho (`revisao: pendente`).

Uso: python3 pipeline/ferramentas/gerar_base.py [--base ../dcybermatrix-knowledge-base]
"""

import argparse
import csv
import datetime
import json
import re
import sys
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
REPO = PIPELINE.parent
SAIDA = PIPELINE / "dados" / "base_conhecimento.json"

# id em normas.json -> referencial do corpus (prefixo mais longo primeiro)
REFERENCIAL = {"ANPD-RES15-2024": "BR-A15-2024", "ANPD-RES2-2022": "BR-A2-2022", "ANPD-RES4-2023": "BR-A4-2023", "LGPD": "BR-L02",
               "MARCO-CIVIL": "BR-L03", "DEC-8771-2016": "BR-L04", "DEC-11491-2023": "BR-L09", "CMN-4893-2021": "BR-A24",
               "ANATEL-RES740-2020": "BR-A26", "CP": "BR-L07"}
SIGLA = {"BR-L01": "CF/88", "BR-L02": "LGPD", "BR-L03": "Marco Civil", "BR-L04": "Decreto 8.771/2016", "BR-L07": "Código Penal",
         "BR-L08": "LAI", "BR-L09": "Convenção de Budapeste", "BR-L10": "Lei do Governo Digital", "BR-A1-2021": "Res. CD/ANPD 1/2021",
         "BR-A2-2022": "Res. CD/ANPD 2/2022", "BR-A4-2023": "Res. CD/ANPD 4/2023", "BR-A15-2024": "Res. CD/ANPD 15/2024",
         "BR-A18-2024": "Res. CD/ANPD 18/2024", "BR-A19-2024": "Res. CD/ANPD 19/2024", "BR-A21": "IN GSI/PR 8/2025",
         "BR-A22": "PPSI 2.0", "BR-A24": "Res. CMN 4.893/2021", "BR-A25": "Res. CMN 5.274/2025", "BR-A26": "Res. Anatel 740/2020",
         "BR-A27": "Res. Anatel 767/2024", "BR-A28": "Res. CNJ 396/2021", "BR-I01": "Decreto 11.856/2023", "BR-I02": "Decreto 12.572/2025",
         "BR-I03": "Decreto 12.573/2025", "BR-I04": "Decreto 10.748/2021", "BR-I05": "Decreto 7.845/2012"}
# Condições conferidas em 29/11/2026 (ver pipeline/NOTICE.md). referencial -> (sigla, texto, título)
TECNICOS = {
    "TEC-006": ("NIST CSF 2.0", True, True), "TEC-038": ("NIST SP 800-61r3", True, True), "TEC-007": ("NIST SP 800-53 r5", True, True),
    "TEC-020": ("OWASP Top 10:2025", True, True), "TEC-034": ("CWE", True, True),
    "TEC-019": ("OWASP ASVS 5.0", False, True),
    "TEC-008": ("CIS Controls v8", False, False),  # título só quando o catálogo da equipe já o cita
    "TEC-024": ("CSA CCM v4.1", False, False),     # aviso da CSA: sem modificação nem redistribuição: só o identificador
}
LIMITE_TRECHO = 900

NIST = {"licenca": "Sem direitos autorais nos EUA; direitos no exterior reservados pelo NIST, com permissão ampla de reimpressão para a série técnica",
        "credito": "Republished courtesy of the National Institute of Standards and Technology.",
        "url_licenca": "https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications"}
CC_BY_SA = "CC BY-SA 4.0"
FONTES_LICENCA = {
    "TEC-006": NIST, "TEC-007": NIST, "TEC-038": NIST,
    "TEC-020": {"licenca": CC_BY_SA, "credito": "Copyright © 2003-2025 The OWASP® Foundation, Inc. OWASP Top 10:2025, CC BY-SA 4.0. "
                "Trecho adaptado: só a descrição, sem marcação e cortada.", "url_licenca": "https://creativecommons.org/licenses/by-sa/4.0/"},
    "TEC-019": {"licenca": CC_BY_SA, "credito": "Copyright © 2008-2025 The OWASP Foundation. OWASP ASVS 5.0.0, CC BY-SA 4.0.",
                "url_licenca": "https://creativecommons.org/licenses/by-sa/4.0/"},
    "TEC-034": {"licenca": "CWE Terms of Use", "credito": "Copyright © 2006–2026, The MITRE Corporation. CWE is a trademark of The MITRE Corporation.",
                "url_licenca": "https://cwe.mitre.org/about/termsofuse.html",
                # os termos exigem que toda cópia reproduza o copyright e a própria licença: o texto vai junto da base
                "texto_da_licenca": "CWE™ is free to use by any organization or individual for any research, development, and/or commercial "
                "purposes, per these CWE Terms of Use. Accordingly, The MITRE Corporation hereby grants you a non-exclusive, royalty-free "
                "license to use CWE for research, development, and commercial purposes. Any copy you make for such purposes is authorized "
                "on the condition that you reproduce MITRE’s copyright designation and this license in any such copy. CWE is a trademark "
                "of The MITRE Corporation. Please contact cwe@mitre.org if you require further clarification on this issue."},
    "TEC-008": {"licenca": "CC BY-NC-ND 4.0 (texto não incluído)", "credito": "CIS Critical Security Controls®, Center for Internet Security.",
                "url_licenca": "https://creativecommons.org/licenses/by-nc-nd/4.0/"},
    "TEC-024": {"licenca": "Direitos reservados (texto e títulos não incluídos)", "credito": "Cloud Controls Matrix, © Cloud Security Alliance.",
                "url_licenca": "https://cloudsecurityalliance.org/research/cloud-controls-matrix"},
}


def titulos_do_catalogo() -> dict[str, str]:
    """Títulos de salvaguardas do CIS que o catálogo curado da equipe já escreve em `controle_cis`."""
    acoes = json.loads((REPO / "conteudo" / "playbooks" / "catalogo.json").read_text(encoding="utf-8"))["acoes"]
    saida = {}
    for a in acoes:
        for parte in str(a.get("controle_cis") or "").split(";"):
            m = re.match(r"\s*(\d{1,2}\.\d{1,2})\s+(.+?)\s*$", parte)
            if m:
                saida[f"CIS-{m.group(1)}"] = m.group(2)
    return saida


def cortar(texto: str, limite: int = LIMITE_TRECHO) -> str:
    return texto if len(texto) <= limite else texto[:limite].rsplit(" ", 1)[0] + " […]"


def descricao_do_top10(base: Path, unidade: dict) -> str:
    """Só a seção "Description" do Markdown da categoria, sem imagens nem marcação de links."""
    bruto = (base / "referenciais" / unidade["fonte"]).read_text(encoding="utf-8")
    m = re.search(r"^##\s*Description\.?\s*$(.*?)(?=^##\s|\Z)", bruto, flags=re.M | re.S)
    if not m:
        return ""
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)|\{:[^}]*\}", " ", m.group(1))
    t = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", t)
    return " ".join(re.sub(r"[*_`#>]+", "", t).split())


PRIORIDADE = {"alta": 3, "media": 2, "baixa": 1}


def referencial_da_norma(norma_id: str) -> tuple[str | None, str | None]:
    """(referencial, 'Art. N' ou None para a norma inteira)."""
    for prefixo, ref in REFERENCIAL.items():
        if norma_id == prefixo or norma_id.startswith(prefixo + "-"):
            m = re.search(r"-ART(\d+)(A|C)?(?:-|$)", norma_id)
            if not m:
                return ref, None
            n = int(m.group(1))
            return ref, f"Art. {n}{'º' if n < 10 else ''}{'-' + m.group(2) if m.group(2) else ''}"
    return None, None


def ler_csv(caminho: Path) -> list[dict]:
    with caminho.open(newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", type=Path, default=REPO.parent / "dcybermatrix-knowledge-base")
    base = ap.parse_args().base.resolve()
    sys.path.insert(0, str(base / "referenciais"))
    import unidades_tecnicas as U

    mapa = base / "mapeamento"
    normas = json.loads((REPO / "conteudo" / "normas" / "normas.json").read_text(encoding="utf-8"))["normas"]
    dic_legal = ler_csv(mapa / "dicionario_preliminar.csv")
    dic_tec = ler_csv(mapa / "dicionario_tecnico_preliminar.csv")
    relacoes = ler_csv(mapa / "csf2_relacoes.csv")

    # ---------- camada legal ----------
    refs_usados = {r["id_referencial"] for r in dic_legal if r["tipo"] == "artigo"}
    refs_usados |= {referencial_da_norma(n["id"])[0] for n in normas} - {None}
    docs: dict[str, dict] = {}
    for ref in sorted(refs_usados):
        arquivo = base / "referenciais" / "normalizado" / f"{ref.lower()}.jsonl"
        if not arquivo.exists():
            continue
        for linha in arquivo.read_text(encoding="utf-8").splitlines():
            r = json.loads(linha)
            if r["situacao_texto"] != "texto_ativo":
                continue
            did = f"{ref}:{r['dispositivo'].rstrip('.')}"
            docs[did] = {"camada": "legal", "ref": ref, "sigla": SIGLA.get(ref, ref), "dispositivo": r["dispositivo"].rstrip("."),
                         "texto": r["texto"], "url": r.get("url_oficial"), "idioma": "pt", "vigor_revisado": bool(r.get("vigor_revisado")),
                         "vigencia": r.get("vigencia", "nao_verificada"), "revisao": r.get("revisao", "pendente")}

    normas_mvp, sem_corpus = {}, []
    for n in normas:
        ref, dispositivo = referencial_da_norma(n["id"])
        if ref and dispositivo and f"{ref}:{dispositivo}" in docs:
            normas_mvp[n["id"]] = {"registro_id": f"{ref}:{dispositivo}", "nivel": "dispositivo"}
        elif ref and not dispositivo and any(d["ref"] == ref for d in docs.values() if d["camada"] == "legal"):
            normas_mvp[n["id"]] = {"registro_id": ref, "nivel": "norma"}
        else:
            sem_corpus.append(n["id"])

    # ---------- camada instrucional ----------
    unidades = {(u["referencial"], u["id"]): u for u in U.carregar(list(TECNICOS))}
    exemplos = {c["id"]: c for c in U.csf2_core()}
    usados = {(r["referencial"], r["unidade_id"]) for r in dic_tec if r["referencial"] in TECNICOS}
    usados |= {("TEC-006", i) for i in exemplos}
    usados |= {(r["referencial"], r["id_destino"]) for r in relacoes}
    usados |= {k for k in unidades if k[0] == "TEC-008"}  # o catálogo cita salvaguardas do CIS diretamente
    citados = titulos_do_catalogo()
    for ref, uid in sorted(usados):
        u = unidades.get((ref, uid))
        if not u:
            continue
        sigla, com_texto, com_titulo = TECNICOS[ref]
        texto = None
        if com_texto:
            if ref == "TEC-006":
                c = exemplos[uid]
                texto = c["descricao"] + (" " + " ".join(c["exemplos"]) if c["exemplos"] else "")
            elif ref == "TEC-020":
                texto = descricao_do_top10(base, u)
            else:
                texto = u["texto"]
            texto = cortar(texto) or None
        titulo = u["titulo"][:160] if com_titulo else (citados.get(uid) if ref == "TEC-008" else None)
        if ref == "TEC-020":  # o título vem com a marcação do Markdown
            # tira imagens e atributos, inclusive o que vem cortado no fim do título
            titulo = " ".join(re.sub(r"!\[[^\]]*\]\([^)]*\)?|\{:.*$", " ", titulo).split())
        docs[f"{ref}:{uid}"] = {"camada": "instrucional", "ref": ref, "sigla": sigla, "dispositivo": uid,
                                "titulo": titulo, "texto": texto, "idioma": "en", "revisao": "pendente"}

    # ---------- ligações ----------
    categorias: dict[str, dict] = {}
    for linhas, chave, montar in (
            (dic_legal, "legal", lambda r: f"{r['id_referencial']}:{r['dispositivo'].rstrip('.')}"),
            (dic_tec, "instrucional", lambda r: f"{r['referencial']}:{r['unidade_id']}")):
        for r in linhas:
            did = montar(r)
            if did in docs:
                categorias.setdefault(r["categoria_id"], {"legal": [], "instrucional": []})[chave].append(
                    [did, PRIORIDADE[r["prioridade"]], 0 if r["origem"] == "propria" else 1, float(r["pontuacao"])])
    csf: dict[str, list[str]] = {}
    for r in relacoes:
        did = f"{r['referencial']}:{r['id_destino']}"
        if did in docs:
            csf.setdefault(r["subcategoria_csf"], []).append(did)

    dados = {"versao": "0.3", "licencas": FONTES_LICENCA, "gerado_em": datetime.date.today().isoformat(),
             "aviso": "Ligações de categoria vêm de dicionários em rascunho; nada foi validado por jurista.",
             "normas_mvp": normas_mvp, "normas_sem_corpus": sem_corpus, "docs": docs, "categorias": categorias, "relacoes_csf": csf}
    SAIDA.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    por = {}
    for d in docs.values():
        por[d["camada"]] = por.get(d["camada"], 0) + 1
    com_texto = sum(1 for d in docs.values() if d["camada"] == "instrucional" and d["texto"])
    print(f"documentos: {por} (instrucionais com texto: {com_texto}) | categorias: {len(categorias)} | CSF com relações: {len(csf)}")
    print(f"normas do MVP no corpus: {len(normas_mvp)}/{len(normas)} | sem corpus: {sem_corpus}")
    print(f"gravado: {SAIDA.relative_to(REPO)} ({SAIDA.stat().st_size / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
