# dCyberMatrix MVP

Repositório de trabalho da equipe do dCyberMatrix (PIEMP — CNPq/Sebrae/UFG). Não é o repositório oficial da ferramenta.

O dCyberMatrix recebe o relato de um golpe ou ataque sofrido por uma pequena empresa, classifica a ameaça e devolve o **Cartão do Incidente**: score de gravidade de 0 a 100, ações em ordem de urgência e enquadramento legal. O score sai de uma regra fixa; o modelo de linguagem só interpreta o relato.

## Estrutura

| Pasta | Conteúdo | Responsável |
|---|---|---|
| `conteudo/` | Conteúdo curado em JSON, validado por schema: taxonomia, regra do score, casos de teste, questionário Assess, catálogo de ações e playbooks, normas citadas, conjunto-ouro | Brunno |
| `conteudo/_schemas/` | JSON Schema de cada arquivo de conteúdo | Brunno |
| `conteudo/_ferramentas/` | Validador e cálculo de referência do score (Python) | Brunno |
| `design/` | Tokens visuais e página de referência do Cartão | Brunno |
| `docs/` | Guia do conteúdo, progresso, revisão de segurança | todos |
| `back/` | API, banco, motor de score | Kezer |
| `pipeline/` | Classificadores e serviço HTTP | Jaime |
| `front/` | Telas (Chat, Assess e Guide) | Brunno |
| `e2e/` | Teste de ponta a ponta: relato → back → pipeline → cartão, com invariantes de segurança | Jaime |
| `infra/aws/` | Hospedagem na AWS: EC2 (Terraform), Docker Compose de produção, Caddy com WAF e VPN para a L40S | Jaime |
| `dCyberMatrix Protótipo Web.html` | Protótipo web (referência visual) | Wallace |

Demandas e status de cada pessoa: `PROGRESSO.md`.

## Como validar o conteúdo

Requer Python 3.11 ou mais recente.

```bash
python -m venv .venv
source .venv/Scripts/activate        # Windows (Git Bash); no Linux/macOS: source .venv/bin/activate
pip install -r conteudo/_ferramentas/requirements-dev.txt
python conteudo/_ferramentas/validar.py
python -m pytest conteudo/_ferramentas/tests
```

`validar.py --inject-defects` prova que as checagens falham quando devem. `validar.py` sai com código 0 quando todos os arquivos passam no schema, todas as referências entre arquivos existem e todos os casos de teste do score e do fator M são reproduzidos pelo cálculo de referência. Detalhes em `docs/conteudo.md`.
