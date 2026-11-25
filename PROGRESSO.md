# PROGRESSO — dCyberMatrix MVP

> Repositório de trabalho da equipe (não é o repositório oficial da ferramenta). Serve para juntar as produções de cada um e dar corpo ao MVP até o pitch.
> Atualize este arquivo a cada reunião: marque o que andou, registre decisões com data e mova demandas entre as seções.
> Última atualização: 24/11/2026, após a reunião de acompanhamento com o Prof. Eliomar; conteúdo curado (`conteudo/`) versionado e validado no mesmo dia.

## 1. Calendário oficial (comunicado da coordenação PIEMP/UFG)

| Data | Atividade | Formato | Observação |
|---|---|---|---|
| **04/12 (sex)** | Pitch preparatório | Google Meet, 14h–17h10 | **3 min por equipe**; ordem no anexo do e-mail; presença obrigatória de todos |
| **09/12 (qua)** | Relatório de resultados consolidados (Anexo III) | Envio à coordenação do programa | Modelo fornecido pela coordenação |
| **11/12 (sex)** | Demoday | Presencial, 8h–17h, auditório da PRPI (Agência UFG de Inovação / Parque Tecnológico Samambaia) | **5 min de pitch + 10 min de banca externa**; presença obrigatória de todos |
| 14/12 (seg) | Reunião de avaliação | — | — |

**Meta interna:** MVP funcionando de ponta a ponta (um caso real do início ao Cartão do Incidente) até **03/12**, para gravar ou demonstrar no pitch de 04/12.

## 2. O que o professor pediu em 24/11 (resumo da reunião)

1. **Tem que funcionar.** Mesmo experimental, com falso positivo e confiança baixa, o pipeline precisa rodar. "O ótimo é inimigo do bom": fazer o caminho mais simples e melhorar até o prazo.
2. **O chatbot é só interface.** Guiado e determinístico, como o chatbot de referência (dFrui). Ele envia e recebe; não analisa.
3. **Por trás do bot, classificadores servidos por API**, como no IA Hub:
   - classificador 1: **chance de o conteúdo ser golpe ou ataque** (confiança da detecção);
   - classificador 2: **família/tipo** (phishing, ransomware, engenharia social etc.), com explicabilidade.
4. **Reaproveitar a arquitetura do dFrui como referência**, sem copiar código. Não aprofundar no IA Hub agora; integração fica para depois do MVP.
5. Depois do MVP, a ideia é **um bot único** para desinformação, ilícitos e ataques (as três frentes do projeto maior).
6. Sugestão: reunir de novo com o desenvolvedor do dFrui e explicar que vamos reproduzir o fluxo apontando para os nossos modelos.


## 3. Arquitetura de referência (Kezer, 17/11, ajustada ao pedido de 24/11)

```
Usuário ──> Chat guiado (interface) ──> Back (Node/Express/TS + PostgreSQL)
                                          │  guarda o caso, calcula score e M,
                                          │  monta o Cartão do Incidente
                                          v
                                 Pipeline / classificadores (Python, HTTP/JSON)
                                   detecção (confiança) + família + fatores 0–4
                                          ^
                    Conteúdo curado (JSON versionado em conteudo/):
                    taxonomia, regra do score, questionário, playbooks,
                    catálogo de ações, base normativa, conjunto-ouro
```

Princípios: o modelo **não decide o número** (score e M saem de regra no back); ações só do catálogo; norma só da base; dados pessoais mascarados antes de qualquer modelo.

**Dois números diferentes, sem multiplicar um pelo outro:**
- **Confiança da detecção** (classificador): decide se o caso segue. Abaixo do limiar (0,6, provisório) o cartão sai como inconclusivo ou F0.
- **Score de risco 0–100** (nossa fórmula): gravidade do incidente para aquela empresa, calculado só se a detecção passar o limiar.

## 4. Estrutura do repositório

| Pasta | Conteúdo | Responsável |
|---|---|---|
| `conteudo/` | JSON versionado: taxonomia, regra do score, Assess, playbooks, catálogo, conjunto-ouro, textos do chatbot | Brunno (Assess com o Wallace) |
| `design/` | Tokens visuais, componentes e página de referência do Cartão/resultado | Brunno |
| `front/` | Telas (chat guiado, cartão, acompanhamento) | a definir (Kezer pela arquitetura) |
| `back/` | API, banco, motor de score, fila | Kezer |
| `pipeline/` | Classificadores e serviço HTTP | Jaime |
| `docs/` | Decisões, contrato do cartão, revisão de segurança | todos |
| protótipo `.html` na raiz | Protótipo web do Wallace (referência visual) | Wallace |

## 5. Demandas por membro

Legenda: ☐ a fazer · ◐ em andamento · ☑ feito · ⚠ depende de decisão

### Brunno — segurança da informação, conteúdo e design
| Status | Demanda | Prazo | Saída no repo |
|---|---|---|---|
| ☑ | Estrutura inicial do repositório e este PROGRESSO | 24/11 | raiz |
| ☑ | Taxonomia v1 (F0–F8, estágios E0–E4, regras de desempate, abstenção) em JSON | 25/11 | `conteudo/taxonomia/` |
| ☑ | Regra do score e do fator M em JSON + casos de teste para o back | 25/11 | `conteudo/score/` |
| ☑ | Playbook Pix/boleto | 25/11 | `conteudo/playbooks/` |
| ☑ | Catálogo completo de playbooks e ações de prevenção (com `catalogo_id`) | 27/11 | `conteudo/playbooks/` |
| ☑ | Conjunto-ouro de 30 relatos (inclui casos sem ataque e inconclusivos) | 30/11 | `conteudo/conjunto-ouro/` |
| ☐ | Conteúdo do chat guiado: perguntas fixas, orientações por família, textos de consentimento | 01–02/12 | `conteudo/chatbot/` |
| ☐ | Texto de limites (orienta, não é parecer jurídico) | 03/12 | `conteudo/chatbot/` |
| ☐ | Design visual (tokens + página de referência do resultado) | até 02/12 | `design/` |
| ◐ | Questionário Assess alinhado ao Tier 1 do Wallace (campos para o cálculo do M): 25 perguntas e schema prontos; falta o Tier 1 | depende do corte | `conteudo/assess/` |
| ☐ | Revisão de segurança do MVP + parecer | 05–06/12 | `docs/revisao-seguranca.md` |
| ☐ | Anexo III: seções 3, 4 e 8 | 07/12 | fora do repo |
| ☐ | Remarcar com o desenvolvedor do dFrui (fluxo guiado apontando para os nossos modelos) e contatar a equipe do IA Hub sobre o cálculo do percentual | esta semana | `docs/` |

### Kezer — arquitetura, back e integração
| Status | Demanda | Prazo |
|---|---|---|
| ☐ | Esqueleto do back (Node + Express + TypeScript + PostgreSQL) e Docker Compose | 26/11 |
| ☐ | Motor de score como função pura, testado com `conteudo/score/casos-teste.json` (aritmética decimal, arredondamento meio para cima) | 27/11 |
| ☐ | Cálculo do M a partir das respostas do Assess (mesma regra, mesmos casos de teste) | ⚠ corte |
| ☐ | Contrato do Cartão do Incidente fechado com o Jaime (`docs/contrato-cartao.json`) | 26/11 |
| ☐ | Carga do conteúdo de `conteudo/` no banco (seed) e revalidação de `catalogo_id` e `registro_id` | 28/11 |
| ☐ | Ler os decimais de `conteudo/` como texto (`"1.15"`), nunca como número; não exibir como "Aplica-se" norma com `verificar: true`; MED só quando o meio é Pix (guia em `docs/conteudo.md`, seção 4) | 28/11 |
| ☐ | Fila para a chamada à pipeline (latência do modelo local de 78–85 s) | 28/11 |
| ⚠ | Front (telas do chat, cartão e acompanhamento) usando `design/` | definir dono |

### Jaime — classificadores, corpus e recomendação
| Status | Demanda | Prazo |
|---|---|---|
| ◐ | Anotação Attack Flow (MITRE) + CISA ligada às categorias | em andamento |
| ☐ | **Classificador de detecção** (confiança de ser golpe/ataque), mesmo que simples | 30/11 |
| ☐ | **Classificador de família** restrito à taxonomia F0–F8, com motivos (explicabilidade) e fatores I/E/D/A/U de 0 a 4 | 30/11 |
| ☐ | Expor como serviço HTTP (`pipeline/`), endpoints analisar / classificar / chat | 01/12 |
| ☐ | Plano B: classificador por regras/palavra-chave caso o treino não fique pronto até 30/11 | 28/11 |
| ☐ | Mascaramento de dados pessoais (CPF, cartão, e-mail, telefone, CNPJ, RG) antes do modelo | 30/11 |
| ☐ | Corpus normativo (1.293 dispositivos, 7.070 itens técnicos) exportado como base normativa com `registro_id` | 30/11 |
| ☐ | Preencher `registro_id` em `conteudo/normas/normas.json` com os dispositivos do corpus; usar o `dev` do conjunto-ouro para ajustar e o `teste` só para medir (rótulo `deteccao` para o classificador 1) | 30/11 |
| ⚠ | ISOs sem fonte oficial: não entram no corpus até haver acesso legítimo | — |

### Wallace — negócio, Assess e roadmap
| Status | Demanda | Prazo |
|---|---|---|
| ◐ | Questionário Tier 1 (20 perguntas, 5 eliminatórias, mínimo 80%) e desenho do Tier 2 (COBIT) | em andamento |
| ☐ | Subir as perguntas do Tier 1 em `conteudo/assess/` para alinhar com o cálculo do M | 26/11 |
| ☐ | Decidir com a equipe qual taxonomia vale no MVP (F0–F8 do score ou padrão do Diego/Wiki) e manter uma tabela de equivalência | 26/11 |
| ☐ | Conferir no texto oficial as normas com `verificar: true` em `conteudo/normas/normas.json` (artigos do CP, LGPD arts. 41, 44, 47 e 49, artigos da Res. CD/ANPD 15/2024, prazo em dobro, MED) e preencher `conteudo/taxonomia/equivalencia.json` | 28/11 |
| ☐ | Roteiro do pitch de 3 min (04/12) e de 5 min (Demoday) | 02/12 |

### Equipe (decisões em conjunto)
| Status | Decisão | Até |
|---|---|---|
| ⚠ | **Corte do MVP:** etapa 1 (detecção + Guide) apenas, ou também o Assess? | 25/11 |
| ⚠ | **Quem implementa o chat guiado e a página de resultado por protocolo** | 25/11 |
| ⚠ | Usar o modelo local (GPU da UFG) ou API na demonstração, e onde fica a URL estável | 26/11 |
| ⚠ | Público do MVP: empresa (PME) ou pessoa comum? (muda o M: pessoa física usa M = 1,00) | 25/11 |
| ☐ | Ensaiar o pitch de 3 min em 03/12 | 03/12 |

## 6. Pontos em conflito para resolver

1. **Dois formatos de questionário.** O Tier 1 do Wallace usa Sim/Parcial/Não (2/1/0), 20 perguntas, 5 eliminatórias e libera o Tier 2 com 80%. A proposta do Brunno (24/11) usa escala 0–4, 11 de triagem + 14 de aprofundamento e libera a camada 2 com maturidade ≥ 40%. As duas podem conviver: Sim/Parcial/Não equivale aos níveis 4/2/0 da escala, e o cálculo do M só precisa que cada pergunta tenha `id`, `funcao`, `peso`, `critica` e `familias`. Falta decidir qual limiar e quais eliminatórias valem.
2. **Duas taxonomias.** F0–F8 (usada no score, no conjunto-ouro e no protótipo) e a do padrão Diego (Wiki). O classificador do Jaime precisa de uma só como saída.
3. **Classificadores ainda não treinados** a 10 dias do pitch. Por isso o plano B por regras (seção 5, Jaime).

## 7. Registro de decisões

| Data | Decisão | Quem |
|---|---|---|
| 24/11 | Criar este repositório de trabalho para juntar as produções e dar corpo ao MVP | equipe |
| 24/11 | Chat guiado e determinístico, só como interface; classificadores por API atrás dele | Prof. Eliomar |
| 24/11 | Conteúdo curado em JSON com schema e validador (`python conteudo/_ferramentas/validar.py`); decisões e divergências em `docs/progresso-conteudo.md` (proposta, a validar) | Brunno |

## 8. Antes de publicar no repositório oficial

Quando a ferramenta for para um repositório novo e limpo:
- [ ] copiar só o código e o conteúdo (sem histórico de trabalho), a partir de uma exportação limpa;
- [ ] remover arquivos locais de ferramentas e de configuração pessoal;
- [ ] conferir que nenhum segredo, chave ou dado pessoal real está nos arquivos nem no conteúdo;
- [ ] revisar README, licença e créditos do projeto (o material pertence ao projeto).
