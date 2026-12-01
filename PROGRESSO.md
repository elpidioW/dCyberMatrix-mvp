# PROGRESSO — dCyberMatrix MVP

> Repositório de trabalho da equipe (não é o repositório oficial da ferramenta). Serve para juntar as produções de cada um e dar corpo ao MVP até o pitch.
> Qualquer membro pode editar: atualize o status e acrescente tarefas **na sua própria seção**; decisões vão no registro (seção 7), com data. Mudança na seção de outra pessoa: avise no Discord. Edite em branch curta + PR, para evitar conflito.
> Última atualização: 25/11/2026, após a reunião da equipe (divisão de tarefas confirmada; MVP inclui o Assess).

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
| `design/` | Tokens visuais, componentes e protótipo v1 (referência de layout) | Brunno |
| `front/` | Telas: chat guiado, página do incidente (resultado por protocolo), acompanhamento e Assess | Brunno |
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
| ☑ | Design visual v1 (tokens, componentes e telas de referência: chat, incidente, acompanhamento e Assess), com contraste AA e validação automatizados. Guia em `docs/design.md`; decisões da equipe pendentes em `docs/progresso-design.md` (símbolo, tipografia, F0). Protótipo web repaginado em `design/prototipo/` (com 3 casos fictícios) e 17 imagens de uso fictício em `design/apresentacao/imagens/` | 28/11 (feito 25/11) | `design/` |
| ☑ | Referência de layout única: telas de página única (`design/telas/`) tiradas do repositório; o front segue `design/prototipo/prototipo-v1.html` (decisão D26 em `docs/progresso-design.md`) | 01/12 | `design/` |
| ☑ | `design/_revisar/` e `design/_ferramentas/` fora do repositório (`.gitignore`), mantidos só localmente (D27) | 01/12 | `design/` |
| ☐ | **Front: chat guiado** (web). Ao fim da análise, o chat devolve só um resumo curto e o número do protocolo | 02/12 | `front/` |
| ☐ | **Front: página do incidente** (resultado completo por protocolo: score, justificativa, ações e prazos) e acompanhamento | 02/12 | `front/` |
| ☐ | **Front: telas do Assess** (formulário em camadas, resultado da maturidade) | 02/12 | `front/` |
| ⚠ | Decidir se a página do incidente mostra o número do score de F0 (teto 15) ou só "sem ameaça" (dúvida 3 de `docs/progresso-conteudo.md`) | 28/11 | `front/` |
| ◐ | Adaptar `conteudo/assess/` ao formato final de formulário e perguntas definido pelo Wallace (25 perguntas e schema prontos) | 1 dia após a definição | `conteudo/assess/` |
| ☐ | Revisão de segurança do MVP + parecer | 05–06/12 | `docs/revisao-seguranca.md` |
| ☐ | Anexo III: seções 3, 4 e 8 | 07/12 | fora do repo |
| ☐ | Remarcar com o desenvolvedor do dFrui (fluxo guiado apontando para os nossos modelos) e contatar a equipe do IA Hub sobre o cálculo do percentual | esta semana | `docs/` |

### Kezer — arquitetura, back e integração
| Status | Demanda | Prazo |
|---|---|---|
| ☐ | Esqueleto do back (Node + Express + TypeScript + PostgreSQL) e Docker Compose | 26/11 |
| ☐ | Motor de score como função pura, testado com `conteudo/score/casos-teste.json` (aritmética decimal, arredondamento meio para cima) | 27/11 |
| ☐ | Cálculo do M a partir das respostas do Assess (mesma regra, mesmos casos de teste) | 30/11 |
| ☐ | **API para o front**: criar caso, consultar andamento, cartão por protocolo, enviar e ler o Assess; formato em `docs/api.md` (o front começa com dados de exemplo até lá) | 27/11 |
| ☐ | Contrato do Cartão do Incidente fechado com o Jaime (`docs/contrato-cartao.json`) | 26/11 |
| ☐ | Carga do conteúdo de `conteudo/` no banco (seed) e revalidação de `catalogo_id` e `registro_id` | 28/11 |
| ☐ | Ler os decimais de `conteudo/` como texto (`"1.15"`), nunca como número; não exibir como "Aplica-se" norma com `verificar: true`; MED só quando o meio é Pix (guia em `docs/conteudo.md`, seção 4) | 28/11 |
| ☐ | Fila para a chamada à pipeline (latência do modelo local de 78–85 s) | 28/11 |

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
| ⚠ | Decidir modelo local (GPU da UFG) ou API na demonstração e registrar aqui, com a URL estável | 27/11 |
| ⚠ | ISOs sem fonte oficial: não entram no corpus até haver acesso legítimo | — |

### Wallace — negócio, Assess e roadmap
| Status | Demanda | Prazo |
|---|---|---|
| ◐ | **Definir o formato final do formulário e das perguntas** do Assess (escala, camadas, eliminatórias, limiar) e subir em `conteudo/assess/` | 27/11 |
| ☐ | Conferir no texto oficial as normas com `verificar: true` em `conteudo/normas/normas.json` (artigos do CP, LGPD arts. 41, 44, 47 e 49, artigos da Res. CD/ANPD 15/2024, prazo em dobro, MED) | 28/11 |
| ☐ | Tabela de equivalência entre as famílias F0–F8 e a taxonomia da Wiki (`conteudo/taxonomia/equivalencia.json`), para a integração depois do MVP | depois do MVP |
| ☐ | Roteiro do pitch de 3 min (04/12) e de 5 min (Demoday) | 02/12 |

### Equipe (decisões em conjunto)
| Status | Decisão | Até |
|---|---|---|
| ☑ | Corte do MVP: inclui o Assess (decidido em 25/11, vale até alguém revogar) | 25/11 |
| ☑ | Chat guiado, página do incidente e front: Brunno | 25/11 |
| ⚠ | Modelo local ou API na demonstração: com o Jaime (seção dele) | 27/11 |
| ⚠ | Público do MVP: empresa (PME) ou pessoa comum? (pessoa física usa M = 1,00). Levar ao professor na sexta | 27/11 |
| ⚠ | Canal do MVP: só web, ou também Telegram/WhatsApp? (proposta: só web) | 27/11 |
| ⚠ | Identificação do usuário: login simples ou só protocolo? (a grade de ocorrências precisa saber de quem é o caso) | 27/11 |
| ☐ | Ensaiar o pitch de 3 min em 03/12 | 03/12 |

## 6. Pontos em conflito para resolver

1. **Dois formatos de questionário.** O Tier 1 do Wallace usa Sim/Parcial/Não (2/1/0), 20 perguntas, 5 eliminatórias e libera o Tier 2 com 80%. A proposta do Brunno (24/11) usa escala 0–4, 11 de triagem + 14 de aprofundamento e libera a camada 2 com maturidade ≥ 40%. As duas podem conviver: Sim/Parcial/Não equivale aos níveis 4/2/0 da escala, e o cálculo do M só precisa que cada pergunta tenha `id`, `funcao`, `peso`, `critica` e `familias`. **Encaminhado em 25/11:** o Wallace define o formato final; o Brunno adapta o conteúdo e o Kezer, o cálculo.
2. **Duas taxonomias.** F0–F8 (usada no score, no conjunto-ouro e no protótipo) e a do padrão Diego (Wiki). **Resolvido em 25/11:** vale a de famílias (F0–F8). A equivalência com a Wiki fica para a integração.
3. **Classificadores ainda não treinados** a 10 dias do pitch. Por isso o plano B por regras (seção 5, Jaime).

## 7. Registro de decisões

| Data | Decisão | Quem |
|---|---|---|
| 24/11 | Criar este repositório de trabalho para juntar as produções e dar corpo ao MVP | equipe |
| 24/11 | Chat guiado e determinístico, só como interface; classificadores por API atrás dele | Prof. Eliomar |
| 25/11 | Divisão de tarefas do PROGRESSO aceita por todos; cada um pode acrescentar tarefas na própria seção | equipe |
| 25/11 | MVP inclui o Assess, até alguém revogar | equipe |
| 25/11 | Brunno implementa o front: chat guiado (devolve resumo + protocolo) e página do incidente com o resultado completo; também assume o front antes atribuído ao Kezer | equipe |
| 25/11 | Taxonomia do MVP: famílias F0–F8 | equipe |
| 25/11 | Formato final do formulário e das perguntas do Assess: Wallace | equipe |
| 24/11 | Conteúdo curado em JSON com schema e validador (`python conteudo/_ferramentas/validar.py`); decisões e divergências em `docs/progresso-conteudo.md` (proposta, a validar) | Brunno |

## 8. Antes de publicar no repositório oficial

Quando a ferramenta for para um repositório novo e limpo:
- [ ] copiar só o código e o conteúdo (sem histórico de trabalho), a partir de uma exportação limpa;
- [ ] remover arquivos locais de ferramentas e de configuração pessoal;
- [ ] conferir que nenhum segredo, chave ou dado pessoal real está nos arquivos nem no conteúdo;
- [ ] revisar README, licença e créditos do projeto (o material pertence ao projeto).
