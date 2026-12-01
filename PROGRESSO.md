# PROGRESSO — dCyberMatrix MVP

> Repositório de trabalho da equipe (não é o repositório oficial da ferramenta). Serve para juntar as produções de cada um e dar corpo ao MVP até o pitch.
> Qualquer membro pode editar: atualize o status e acrescente tarefas **na sua própria seção**; decisões vão no registro (seção 7), com data. Mudança na seção de outra pessoa: avise no Discord. Edite em branch curta + PR, para evitar conflito.
> Última atualização: 01/12/2026. Deploy da demonstração no ar: front no Vercel, back, banco e pipeline (modo regras) no Railway. Antes disso, o Brunno conferiu o repositório (código e commits até o merge do PR #7) e atualizou o status de todas as seções; nas seções do Kezer, do Jaime e do Wallace, cada um confirma no Discord se está correto. Itens marcados com *(conferir)* foram deduzidos do código, sem rodar os testes.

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
| ☑ | Conteúdo do chat guiado: textos das telas, 6 perguntas fixas com condição de exibição, consentimento versionado (1.0.0) e resumo por estado e por família, com schema e validação contra o contrato do back | 01–02/12 (feito 01/12) | `conteudo/chatbot/` |
| ☑ | Texto de limites (orienta, não é parecer jurídico; LIM-01 a LIM-06) | 03/12 (feito 01/12) | `conteudo/chatbot/limites.json` |
| ☑ | Chat do front lendo `conteudo/chatbot/` (textos, perguntas, consentimento, resumo e limites); sem texto fixo no código | 02/12 (feito 01/12) | `front/src/chat-conteudo.ts` |
| ⚠ | Consentimento: definir prazo de guarda do relato, como pedir exclusão e o artigo da LGPD da base legal (seções com `verificar: true`, que o chat ainda não mostra) | junto da revisão de segurança (05–06/12) | `conteudo/chatbot/consentimento.json` |
| ☑ | Design visual v1 (tokens, componentes e telas de referência: chat, incidente, acompanhamento e Assess), com contraste AA e validação automatizados. Guia em `docs/design.md`; decisões da equipe pendentes em `docs/progresso-design.md` (símbolo, tipografia, F0). Protótipo web repaginado em `design/prototipo/` (com 3 casos fictícios) e 17 imagens de uso fictício em `design/apresentacao/imagens/` | 28/11 (feito 25/11) | `design/` |
| ☑ | Referência de layout única: telas de página única (`design/telas/`) tiradas do repositório; o front segue `design/prototipo/prototipo-v1.html` (decisão D26 em `docs/progresso-design.md`) | 01/12 | `design/` |
| ☑ | `design/_revisar/` e `design/_ferramentas/` fora do repositório (`.gitignore`), mantidos só localmente (D27) | 01/12 | `design/` |
| ☑ | **Front: chat guiado** (web). Ao fim da análise, o chat devolve só um resumo curto e o número do protocolo. Base feita pelo Wallace (Vite/TS) e refeita no layout do protótipo v1 (barra lateral com Assess, Guide e Chat), PR #7 em 01/12 | 02/12 (feito 01/12) | `front/` |
| ☑ | **Front: página do incidente** (resultado completo por protocolo: score, justificativa, ações e prazos) e acompanhamento | 02/12 (feito 01/12) | `front/` |
| ☑ | **Front: telas do Assess** (`/assess`) e resultado da maturidade na seção Guide (`/guide`) | 02/12 (feito 01/12) | `front/` |
| ☑ | **Front ligado ao back.** Com `VITE_API_URL`, o front usa a API do back (`front/src/api/cliente.ts`); sem ela, segue em modo demonstração. Testado de ponta a ponta em 01/12: relato, cartão, marcação de ação, Assess (camadas 1 e 2) e Guide | 03/12 (feito 01/12) | `front/` |
| ☑ | Score de F0 na página do incidente: selo "sem ameaça" em destaque e o número só na legenda ("teto de 15 para casos sem ameaça"), como está em `front/src/paginas/incidente.ts` (dúvida 3 de `docs/progresso-conteudo.md`) | 28/11 (feito 01/12) | `front/` |
| ☑ | Adaptar `conteudo/assess/` ao formato final (definido em 01/12: mantém as 25 perguntas, a escala 0–4 e as camadas; questionário marcado como `validado`) | 01/12 | `conteudo/assess/` |
| ☐ | Revisão de segurança do MVP + parecer | 05–06/12 | `docs/revisao-seguranca.md` |
| ☐ | Anexo III: seções 3, 4 e 8 | 07/12 | fora do repo |
| ☐ | Remarcar com o desenvolvedor do dFrui (fluxo guiado apontando para os nossos modelos) e contatar a equipe do IA Hub sobre o cálculo do percentual | esta semana | `docs/` |

### Kezer — arquitetura, back e integração
| Status | Demanda | Prazo |
|---|---|---|
| ☑ | Esqueleto do back (Node + Express + TypeScript + PostgreSQL) e Docker Compose (`back/`, `docker-compose.yml`) | 26/11 (feito 29/11) |
| ☑ | Motor de score como função pura, testado com `conteudo/score/casos-teste.json` (aritmética decimal, arredondamento meio para cima) (`back/src/regras/score.ts`) | 27/11 (feito 29/11) |
| ☑ | Cálculo do M a partir das respostas do Assess (mesma regra, mesmos casos de teste) (`back/src/regras/fator-m.ts`) | 30/11 (feito 29/11) |
| ☑ | **API para o front**: criar caso, andamento, cartão por protocolo, marcar ação, questionário e resultado do Assess (com o plano do Guide) e saúde, como em `docs/api.md` (1.1.0). Testada com o front apontando para o back (`VITE_API_URL=http://localhost:3100`): chat, cartão, acompanhamento, Assess e Guide | 27/11 → 03/12 (feito 01/12) |
| ☑ | Contrato do Cartão do Incidente (`docs/contrato-cartao.json` 1.1.0), o mesmo que o front usa. Com a pipeline, vale o contrato do Jaime (`docs/contrato-pipeline.md` v0.1); a `api.md` §4 diz como o back o usa | 26/11 (feito 01/12) |
| ☑ | Carga do conteúdo de `conteudo/` no banco (seed) e revalidação de `catalogo_id` e `registro_id`; o back não sobe com conteúdo inválido (`back/src/conteudo/`) | 28/11 (feito 29/11) |
| ☑ | Ler os decimais de `conteudo/` como texto (`"1.15"`), nunca como número; não exibir como "Aplica-se" norma com `verificar: true`; MED só quando o meio é Pix (guia em `docs/conteudo.md`, seção 4) | 28/11 (feito 29/11) |
| ☑ | Fila da análise, no próprio banco: até 3 tentativas (espera de 5 s e 20 s); se a pipeline seguir fora, o caso termina inconclusivo com "análise indisponível" e só ações seguras | 28/11 → 03/12 (feito 01/12) |
| ☑ | Back ligado à pipeline (`/v1/analisar` e `/v1/recomendar`): o back confere a resposta, aplica limiar e R8 com as respostas do chat, calcula score e M e revalida o plano (só catálogo, MED só com Pix, PIX-C05 e PIX-I07 conforme o chat, norma com `verificar` sempre "a conferir"). Se `/v1/recomendar` falhar, o back monta o plano com a mesma regra. Os 30 relatos do conjunto-ouro passaram pela API com a pipeline real (modo regras) | 03/12 (feito 01/12) |
| ☑ | Pipeline simulada no back (sem `PIPELINE_URL`): rótulos do conjunto-ouro e regras simples, no formato do Jaime. Plano B da demonstração se a VPN falhar | 01/12 |
| ☑ | Deploy da demonstração: back, Postgres e pipeline no Railway (um projeto, pipeline só na rede privada, sem domínio público); front no Vercel com `VITE_API_URL`. A pipeline roda em modo `regras` (`pipeline/Dockerfile`), sem VPN; `GET /api/v1/saude` responde `"pipeline":"ok"`. Passos em `pipeline/README.md` (seção Publicar) e `front/README.md`. *(conferir no Railway: `LIMITE_CASOS_POR_HORA`, `LIMITE_CONSULTAS_POR_MINUTO` e `PROXIES_CONFIAVEIS=1`, porque na apresentação todos usam a mesma rede)* | 02/12 (feito 01/12) |
| ☐ | Ensaio de ponta a ponta com o caso da demonstração (R03) e vídeo reserva, no site publicado. Conferir o relato do roteiro no modo `regras`: num teste de 01/12, um golpe de Pix pelo WhatsApp saiu como Phishing, não como golpe de pagamento | 03/12 |
| ☐ | Esclarecimento de caso inconclusivo (`POST /casos/{protocolo}/esclarecimento`, uma rodada), se der tempo | 03/12 |
| ☐ | Apoio à revisão de segurança do Brunno | 05–06/12 |
| ☐ | Parte técnica do Anexo III, se pedirem | 09/12 |

### Jaime — classificadores, corpus e recomendação
| Status | Demanda | Prazo |
|---|---|---|
| ◐ | Anotação Attack Flow (MITRE) + CISA ligada às categorias | em andamento |
| ☑ | **Classificador de detecção** (confiança de ser golpe/ataque): regras + `gemma2:9b` combinados (`POST /v1/analisar`). No `teste` de 29/11: detecção 16/18, estado 14/18 | 30/11 (feito 29/11) |
| ☑ | **Classificador de família** restrito à taxonomia F0–F8, com motivos e fatores. No `teste` de 29/11: família 9/16, estágio 8/16 (ponto fraco para a demonstração) | 30/11 (feito 29/11) |
| ☑ | Serviço HTTP (`pipeline/`): `GET /v1/saude`, `POST /v1/analisar`, `POST /v1/recomendar` (ações por playbook e fundamentação). Não há endpoint de chat nem autenticação (só rede confiável) | 01/12 (feito 29/11) |
| ☑ | Plano B por regras: `PIPELINE_MOTOR=regras`, que também é a resposta automática quando o modelo falha | 28/11 (feito 29/11) |
| ☑ | Mascaramento de dados pessoais antes do modelo (`pipeline/app/mascaramento.py`) *(conferir quais tipos de dado cobre)* | 30/11 (feito 29/11) |
| ◐ | Base normativa: RAG embrionário com 758 artigos e 901 referências (`pipeline/dados/base_conhecimento.json`); 21 das 30 normas de `normas.json` estão no corpus (faltam as Leis 12.737 e 14.155, seis artigos do CP e o MED) | 30/11 |
| ◐ | `registro_id` em `conteudo/normas/normas.json` continua `null` nas 30 normas: o vínculo hoje fica dentro da pipeline. Avaliação feita com o `dev` para ajustar e o `teste` para medir | 30/11 |
| ◐ | Modelo na demonstração: o deploy de 01/12 roda em modo `regras` (sem VPN). Para usar o `gemma2:9b` do servidor da UFG, a pipeline precisa rodar numa máquina na VPN com `PIPELINE_MOTOR=auto` e `OLLAMA_HOST`, e o back chegar até ela por túnel privado (a pipeline não tem autenticação). Falta decidir se vale ligar antes do pitch | 27/11 → 03/12 |
| ⚠ | ISOs sem fonte oficial: não entram no corpus até haver acesso legítimo | — |

### Wallace — negócio, Assess e roadmap
| Status | Demanda | Prazo |
|---|---|---|
| ☑ | **Definir o formato final do formulário e das perguntas** do Assess: definido em 01/12 (seção 7) | 01/12 |
| ☐ | Conferir no texto oficial as normas com `verificar: true` em `conteudo/normas/normas.json` (artigos do CP, LGPD arts. 41, 44, 47 e 49, artigos da Res. CD/ANPD 15/2024, prazo em dobro, MED) | 28/11 |
| ☐ | Tabela de equivalência entre as famílias F0–F8 e a taxonomia da Wiki (`conteudo/taxonomia/equivalencia.json`), para a integração depois do MVP | depois do MVP |
| ☐ | Roteiro do pitch de 3 min (04/12) e de 5 min (Demoday) *(nada no repositório; pode estar fora dele)* | 02/12 |
| ◐ | Merge do branch `feat/assess-formato` (formato final do Assess, 01/12) | 02/12 |
| ☑ | Front: base do chat, cartão, acompanhamento e Assess com Vite; módulos renomeados para Chat, Assess e Guide (`/assess`, `/guide`) | feito 01/12 |

### Equipe (decisões em conjunto)
| Status | Decisão | Até |
|---|---|---|
| ☑ | Corte do MVP: inclui o Assess (decidido em 25/11, vale até alguém revogar) | 25/11 |
| ☑ | Chat guiado, página do incidente e front: Brunno | 25/11 |
| ◐ | Modelo local ou API na demonstração: o deploy está em modo `regras`; ligar o modelo local da UFG é opcional (seção do Jaime) | 27/11 |
| ⚠ | Público do MVP: empresa (PME) ou pessoa comum? (pessoa física usa M = 1,00). Levar ao professor na sexta | 27/11 |
| ⚠ | Canal do MVP: só web, ou também Telegram/WhatsApp? (proposta: só web) | 27/11 |
| ⚠ | Identificação do usuário: login simples ou só protocolo? (a grade de ocorrências precisa saber de quem é o caso) | 27/11 |
| ☐ | Ensaiar o pitch de 3 min em 03/12 | 03/12 |
| ◐ | **MVP de ponta a ponta** (front → back → pipeline → cartão). Publicado em 01/12 (Vercel e Railway, pipeline em modo regras); falta o ensaio | 03/12 |

## 6. Pontos em conflito para resolver

1. **Dois formatos de questionário.** O Tier 1 do Wallace usa Sim/Parcial/Não (2/1/0), 20 perguntas, 5 eliminatórias e libera o Tier 2 com 80%. A proposta do Brunno (24/11) usa escala 0–4, 11 de triagem + 14 de aprofundamento e libera a camada 2 com maturidade ≥ 40%. As duas podem conviver: Sim/Parcial/Não equivale aos níveis 4/2/0 da escala, e o cálculo do M só precisa que cada pergunta tenha `id`, `funcao`, `peso`, `critica` e `familias`. **Resolvido em 01/12:** vale a proposta do Brunno (escala 0–4 com "Não sei" e "Não se aplica", 25 perguntas, triagem de 11 + aprofundamento de 14, limiar m ≥ 0,40, críticas Q05, Q09 e Q23). O Tier 1 (feito com o COBIT como referência) não entra no MVP. Sem mudança no cálculo do M.
2. **Duas taxonomias.** F0–F8 (usada no score, no conjunto-ouro e no protótipo) e a do padrão Diego (Wiki). **Resolvido em 25/11:** vale a de famílias (F0–F8). A equivalência com a Wiki fica para a integração.
3. **Classificadores ainda não treinados** a 10 dias do pitch. Por isso o plano B por regras (seção 5, Jaime). **Atualizado em 01/12:** a pipeline roda com regras + modelo e tem o modo só regras como reserva; o ponto fraco agora é a família (9/16 no `teste`).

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
| 01/12 | Formato do Assess: escala 0–4 com "Não sei" e "Não se aplica"; as 25 perguntas do Brunno (completas e mapeadas no NIST CSF 2.0 e no CIS v8.1); camadas do Brunno com limiar m ≥ 0,40 (fronteira entre os níveis Inicial e Básico); críticas Q05, Q09 e Q23, que cumprem o papel das eliminatórias; camadas chamadas "Triagem" e "Mapeamento" (na tela, "Tier 1 - Triagem" e "Tier 2 - Mapeamento"). Tier 1 do Wallace fora do MVP: saem do schema o campo `eliminatoria` e a origem `wallace-tier1`. PV-26 segue como pendência do Brunno | equipe |
| 01/12 | Contrato com a pipeline: vale o do Jaime (`docs/contrato-pipeline.md` v0.1). `/v1/analisar` detecta e classifica; `/v1/recomendar` monta o plano e o enquadramento por regra; o back confere, calcula score e M e revalida o plano. O contrato do back com o front segue `docs/contrato-cartao.json` (1.1.0) | Kezer (a confirmar com o Jaime) |
| 01/12 | Deploy da demonstração: front no Vercel; back, Postgres e pipeline no Railway; pipeline em modo `regras`, sem VPN e sem domínio público. Merge na `main` só pelo dono do projeto no Vercel (plano Hobby, ver `front/README.md`) | Wallace |
| 24/11 | Conteúdo curado em JSON com schema e validador (`python conteudo/_ferramentas/validar.py`); decisões e divergências em `docs/progresso-conteudo.md` (proposta, a validar) | Brunno |

## 8. Antes de publicar no repositório oficial

Quando a ferramenta for para um repositório novo e limpo:
- [ ] copiar só o código e o conteúdo (sem histórico de trabalho), a partir de uma exportação limpa;
- [ ] remover arquivos locais de ferramentas e de configuração pessoal;
- [ ] conferir que nenhum segredo, chave ou dado pessoal real está nos arquivos nem no conteúdo;
- [ ] revisar README, licença e créditos do projeto (o material pertence ao projeto).
