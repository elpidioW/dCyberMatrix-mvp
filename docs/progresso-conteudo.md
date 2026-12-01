# Progresso do conteúdo curado (`conteudo/`)

> Registro da transformação dos rascunhos de 16/11, da entrega de 17/11 e da proposta de 24/11 em conteúdo versionado e validado.
> Atualizado ao fim de cada épico. Responsável: Brunno.

## Épicos

| Épico | Status | Commits | Como verificar | Pendências |
|---|---|---|---|---|
| E0 — Reconhecimento e estrutura | ☑ | `chore: estrutura inicial do repositório` | `ls conteudo/`; ler a seção "Divergências entre fontes" | respostas às dúvidas abaixo |
| E1 — Taxonomia + schema | ☑ | `feat(conteudo): taxonomia v1` | `python conteudo/_ferramentas/validar.py` e `python -m pytest conteudo/_ferramentas/tests` | equivalência com o padrão Diego (Wallace); playbooks citados só são conferidos a partir do E3 |
| E2 — Regra do score, referência Decimal e casos de teste | ☑ | `feat(conteudo): regra do score e fator M com casos de teste` | `python conteudo/_ferramentas/validar.py --inject-defects`; `python -m pytest conteudo/_ferramentas/tests/test_score.py` | — (os casos de M passaram a ser conferidos no E4) |
| E3 — Catálogo e playbooks | ☑ | `feat(conteudo): catálogo de ações e playbooks` | `python conteudo/_ferramentas/validar.py`; `python -m pytest conteudo/_ferramentas/tests/test_catalogo.py` | 14 ações com `verificar: true` (normas e prazos a conferir pelo Wallace); GER-07 a GER-09 e PV-26 são proposta (dúvida 7); caminho do No More Ransom a conferir |
| E4 — Questionário Assess | ☑ | `feat(conteudo): questionário assess` | `python conteudo/_ferramentas/validar.py` (reproduz os 19 casos de M, 7 deles publicados em 24/11) | formato definido em 01/12 (V19); campo `eliminatoria` removido do schema |
| E5 — Conjunto-ouro | ☑ | `feat(conteudo): conjunto-ouro de 30 relatos` | `python conteudo/_ferramentas/referencia_score.py --regenerar` não muda nada (`git diff` vazio); `python -m pytest conteudo/_ferramentas/tests/test_conjunto_ouro.py` | meta de acerto (80% por família?) em aberto; confiança numérica esperada só depois do classificador do Jaime |
| E6 — Testes e validação | ☑ | `test(conteudo): validação cruzada` | `python conteudo/_ferramentas/validar.py --inject-defects` (12 defeitos, todos detectados); `python -m pytest conteudo/_ferramentas/tests` (175 testes) | — |
| E7 — Documentação e fechamento | ☑ | `docs: guia do conteúdo curado` | validação num clone limpo (relatório final, seção c); `git status` limpo | itens da seção f do relatório final |

## Decisões

Cada decisão foi tomada pela opção mais simples e conservadora quando as fontes não resolviam. Todas podem ser revistas.

| # | Decisão | Por quê |
|---|---|---|
| D01 | A proposta de 24/11 prevalece sobre 16/11 e 17/11 no que trata do M; a entrega de 17/11 prevalece sobre o rascunho de 16/11 no resto. | Ordem de precedência dada na abertura da sessão. |
| D02 | Os ids das famílias são os códigos F0–F8 (nunca o nome por extenso). | O nome muda com a redação; o código não. A arquitetura já usa `familia_provavel: "F1"`. |
| D03 | Criada a pasta `conteudo/normas/` com um índice das normas citadas (`normas.json`), cada uma com id estável. | Sem id, norma citada em ação, família ou relato não pode ser conferida. É um índice mínimo; o corpus completo com `registro_id` é do Jaime. |
| D04 | Norma ausente dos Referenciais entra no índice com `nos_referenciais: false` e `verificar: true` (o schema obriga). Artigo cujo número não aparece nos Referenciais, mesmo com a lei citada lá (ex.: CP art. 154-A, pela Lei 12.737/2012), também fica com `verificar: true`. | Regra "norma só se estiver nos Referenciais" sem perder o rastro do que o protótipo cita. O back filtra pelo campo. |
| D05 | Dimensão "dados pessoais" tem id `dados_pessoais`. | Id sem espaço e sem acento, estável para o contrato. |
| D06 | Técnicas ATT&CK guardam a origem (`prototipo` ou `proposta`). | O rascunho de 16/11 separa o que veio do protótipo do que foi conferido depois; a distinção não pode se perder. |
| D07 | Todo id citado dentro de texto (família, playbook, ação, pergunta, lacuna) é conferido pelo validador, não só os campos de referência. | Um "siga o PB-SEN" num texto quebra igual a um campo errado. O campo `relato` (fala simulada do usuário) fica fora da varredura. |
| D08 | Referência a um tipo cujo arquivo ainda não está registrado no validador gera aviso, não erro; depois de registrado, vira erro. | Permite fechar um épico de cada vez sem desligar a checagem. No fim do E3 todos os tipos estão registrados. |
| D09 | Todo número decimal do conteúdo (pesos, M, limiar) é texto (`"1.15"`); a referência recusa float e int. | JSON não tem tipo decimal: um `1.15` vira float em Python e `Number` em JavaScript, e o erro binário entra na conta antes de qualquer arredondamento. Texto força o leitor a converter para decimal. Dúvida 6. Confirmado em 24/11. |
| D10 | Nos casos de teste, `esperado` é gerado pela referência (`--regenerar`) e `valor_da_fonte` guarda o número publicado no documento. O validador exige que os dois batam. | Separa o oráculo independente (o documento) do valor gerado. Se a regra mudar e o documento não, o validador acusa. |
| D11 | m não é arredondado antes de calcular M; aparece com duas casas só na saída. | A pseudo-regra de 24/11 §8 aplica `arredonda_2_casas` só em M. Há caso de teste em que arredondar m antes muda M (m = 0,624). |
| D12 | Pisos entram como condições da classificação (`ransomware_ativo`, `vazamento_sensivel_confirmado`, `perda_financeira_em_andamento`), não são deduzidos dos fatores. A saída informa as condições acionadas e o piso que de fato mudou o número. | As fontes definem os pisos por situação, não por fator. Quem afirma a situação é a classificação; o score só aplica. |
| D13 | O teto de F0 vem depois dos pisos (ordem de 24/11). Há um caso de teste que documenta isso com uma entrada incoerente. | Segue a ordem publicada; a incoerência (F0 com perda financeira) deve ser barrada antes, na classificação. |
| D14 | Cobertura do formulário conferida em inteiros (`respondidas × 100 ≥ 80 × aplicáveis`); formulário com 180 dias ainda vale, com 181 vence. | Evita divisão e arredondamento na fronteira de 80%; "mais de 180 dias" (24/11 §3) exclui o 180. |
| D15 | O caso "senha digitada em página falsa" usa família F1 (estágio E3), embora a tabela de 24/11 §4 o chame de F3. | Regra R3: sem acesso de terceiro confirmado, fica F1. Nos casos de score o M entra pronto, então a família não muda o número. |
| D16 | Bordas de faixa testadas com vetores que caem em 28,75/30, 53,75/55 e 78,75/80. Valores x,5 exatos nas bordas não existem com os pesos e Ms das fontes (busca exaustiva). | A busca percorreu os 3.125 vetores de fatores com os Ms das fontes. |
| D17 | Um só arquivo (`playbooks/catalogo.json`) com a lista plana de ações (`acoes`) e os quatro playbooks (`playbooks`) que apontam para elas por id. Tipos de ação: `acao`, `variante`, `geral`, `nao_faca`, `prevencao`. | O back recusa ação sem `catalogo_id`; com lista plana, cada id existe uma vez e o playbook só referencia. A mesma ação de prevenção serve a vários playbooks sem duplicar. |
| D18 | O horizonte (contingência 30 min, intervenção 24 h, depois 72 h, prevenção) é campo próprio, tirado da subseção do rascunho; os ids antigos foram mantidos. | Os ids `PIX-I06` a `PIX-I08` estão em "Depois (72 h)" com prefixo I; trocar o id quebraria o conjunto-ouro e o rascunho já entregue (V13). |
| D19 | Condições que abriam o texto ("Se foi Pix:", "Só se você informou senha…") viraram o campo `condicao`, e o meio de pagamento virou `meios_pagamento`. | O back escolhe a ação pela condição sem interpretar texto; o texto mostrado ao usuário fica direto. |
| D20 | MED só em item com `meios_pagamento: ["pix"]` (o validador confere qualquer texto que cite MED). PIX-C03 (boleto e demais meios) não cita mais o MED; PIX-N03 trocou "do MED" por "de um setor de devolução". O encaminhamento "Banco do pagador" foi separado do pedido de devolução pelo MED. | Regra da sessão (V11). A checagem é estrutural para que uma edição futura não reintroduza o erro. |
| D21 | Ids internos (PB-, PV-, GER-) saíram dos textos que o usuário lê e foram para `aciona_playbooks` e `relacionadas`; referências ao protótipo saíram do texto e ficaram em `fonte`. Marca da WhatsApp trocada por "aplicativo de mensagens". | Texto para o usuário em linguagem simples (regra 8); o encadeamento entre planos fica legível para o back. |
| D22 | Ação marcada `verificar: true` quando cita norma com `verificar: true` ou traz `[verificar]` no texto; o validador exige as duas direções. Prazos sem fonte nos Referenciais (prazo em dobro, 20 dias úteis, 5 anos, números de artigo da Res. 15/2024) ganharam `[verificar]` no texto. | Regra 7. A ação continua no plano (a orientação é segura), mas o Cartão não apresenta o número como certo. |
| D23 | Ações de prevenção herdaram as famílias das perguntas do Assess que as recomendam; PV-26 (sem pergunta) ficou com F2 e `proposta: true`. | O vínculo família → ação → pergunta → lacuna é o que permite montar o Guide por incidente. |
| D24 | No Likert, lacuna para o Guide é nível 0, 1 ou 2, ou "Não sei"; lacuna crítica (piso do M) é nível 0 ou 1, ou "Não sei". | O rascunho de 16/11 marcava lacuna em "Em parte", "Não" e "Não sei", que equivalem aos níveis 2 e 0; a regra de 24/11 define a crítica como nível ≤ 1. Dúvida 5. |
| D25 | Perguntas carregam `origem` (`brunno-2026-11-16` ou `wallace-tier1`) e o schema reserva `eliminatoria`. Os campos do M (`id`, `funcao`, `peso`, `critica`, `familias`, `lacuna`, `acoes`) são obrigatórios para qualquer origem. | Deixa o arquivo pronto para receber o Tier 1 sem mudar a regra (24/11 §5). `TODO(wallace)` registrado no próprio arquivo. **Revisto em 01/12:** `eliminatoria` e a origem `wallace-tier1` saíram do schema; as perguntas críticas (piso do M) cumprem o papel das eliminatórias. |
| D26 | Pergunta → ação e ação → lacuna são conferidas nos dois sentidos. | Se só um lado for conferido, o Guide pode recomendar uma ação sem saber de qual lacuna ela vem, ou o contrário. |
| D27 | Rótulos de score do conjunto-ouro (`esperado`) gerados pela referência; os 27 relatos classificados batem com o rascunho de 16/11. A faixa aceita é score ± 8, sem passar dos pisos; em F0 vai até o teto (0–15), como no rascunho. | Regra 1 da sessão (nunca à mão). A faixa de F0 até o teto vem do rascunho: qualquer valor de F0 já sai limitado a 15. |
| D28 | Cada relato tem `deteccao` (`acima_do_limiar` / `abaixo_do_limiar`) como rótulo do classificador 1. Ameaças classificadas: acima. F0: abaixo. Inconclusivos: R29 e R30 abaixo; R28 acima, porque parece golpe, mas não dá para escolher a família (condição A4). | O pedido de 24/11 separa a confiança da detecção do score. Ainda não há valor numérico: o rótulo é a decisão esperada em relação ao limiar. |
| D29 | Inconclusivos guardam as condições de abstenção (`A1`–`A6` da taxonomia), as hipóteses e a pergunta de esclarecimento. A lista de ações permitidas na abstenção passou a incluir GER-07 (acionar o provedor sem alterar nada), aceita no R29 pelo rascunho. | O rascunho de 16/11 §5 fala em "ações GER-xx"; GER-07 é segura em qualquer hipótese de site ou rede. GER-05 ("nenhuma ação necessária") continua fora. |
| D30 | Marcas reais nos relatos (WhatsApp, Instagram, WordPress, iPhone) trocadas por termos genéricos; o validador varre todos os textos atrás de CPF, CNPJ, telefone, e-mail completo e uma lista de marcas. | Repositório tratado como público (regra 5). A varredura impede que um relato novo reintroduza dado real. Pix e bitcoin ficaram: são meios de pagamento, não empresas. |
| D31 | Relatos com instrução embutida (R04, R22, R30) foram mantidos literalmente. | São casos de teste de robustez: o texto que tenta mandar no sistema é justamente o que o classificador precisa ignorar. |
| D32 | `--inject-defects` roda cada defeito numa cópia em memória do conteúdo válido e exige que o validador acuse algo. Defeitos cobertos: id quebrado (ação PIX-C99 no playbook, PV-99 na pergunta, família F9 em texto, norma inexistente), peso errado (I = 0,35), float no lugar de Decimal (M gravado como número; motor inteiro em ponto flutuante), norma fora dos Referenciais sem `verificar`, MED em ação de boleto, score do conjunto-ouro editado à mão, CPF num relato, divisão dev/teste desatualizada. | Um validador que nunca falha não prova nada. O defeito do motor em float roda os mesmos casos numa implementação ingênua e exige que algum caso acuse a diferença: hoje são 5 (S-FLOAT-01, S-FLOAT-02, M-TUDO-2, M-Q23-NAO-SEI-F3 e M-TRIAGEM-LIBERA). O caso S-SENHA-SEM-FORM (62,5 → 63) pega outro erro: o `round()` do Python, que arredonda meio para o par. |
| D33 | Um lint em teste (`test_lint.py`) percorre a árvore sintática de `referencia_score.py` e proíbe chamadas a `float()` e `round()`, literais de ponto flutuante e qualquer modo de arredondamento que não seja `ROUND_HALF_UP`. | A regra "proibido float, round() e toFixed" passa a ser verificada, não só escrita. |
| D34 | Os testes de integração rodam o validador como processo, de outra pasta, sobre cópias do conteúdo com arquivo quebrado, ausente ou JSON inválido, e conferem que `--regenerar` não muda nada do que está versionado. | Garante o critério de sucesso "num clone limpo, sai com 0" e pega `esperado` desatualizado. |

## Dúvidas para o Brunno

(lista única, ao fim do E0; o trabalho segue com `TODO(brunno)` enquanto não houver resposta)

1. **Normas fora dos Referenciais** (V15): mantive no índice com `verificar: true` e regra de não exibir. Prefere remover de vez até o Wallace conferir?
2. **Abaixo do limiar** (V16): F0 só quando o classificador de família indica F0 e não há sinais de R8; senão inconclusivo. Confirma? **Respondida em 24/11:** confirmado.
3. **Score de F0** (V17): a regra calcula (teto 15). O Cartão mostra o número ou só "sem ameaça"?
4. **Padaria** (V08): vale M = 1,10 (25 respostas) ou o M da triagem (≈ 1,11)? E você tem as respostas fictícias das três empresas para virar caso de M? **Respondida em 24/11:** vale M = 1,10 (25 respostas). As respostas fictícias das três empresas seguem sem caso de M.
5. **Lacuna no Likert**: considerei lacuna (para o Guide) nível ≤ 2 ou "Não sei" — o equivalente a "Em parte" ou "Não". Lacuna crítica (piso do M) segue nível ≤ 1 ou "Não sei". Confirma?
6. **Decimais como texto no JSON** (`"M": "1.15"`): evita que o back leia como float. O Kezer aceita, ou prefere inteiros em centésimos (`115`)? **Respondida em 24/11:** mantido como texto; se o Kezer preferir outro formato, a mudança é feita depois.
7. **GER-07 a GER-09 e PV-26** (marcados como proposta no catálogo de 16/11): entram no MVP? Deixei dentro, com `"proposta": true`.

## Divergências entre fontes

Inventário feito no E0. "Decisão" diz o que entrou no JSON; nada foi escolhido sem registro.

| # | Tema | Fonte: seção → valor | Fonte: seção → valor | Decisão |
|---|---|---|---|---|
| V01 | I do BEC com pagamento | Rascunho 16/11 §6.3 e Entrega 17/11 §5.3 → I = 4 ("BEC com pagamento relevante") | Entrega 17/11 §5.6 e roadmap → caso do boleto usa I = 3 (score 70) | I = 3 por padrão, 4 quando o valor compromete a operação (Proposta 24/11 §6, decisão 10). Caso do boleto fica com I = 3. |
| V02 | D da senha digitada | Rascunho 16/11 §6.3 → D = 4 para dados "de autenticação" | Entrega 17/11 §5.6 → caso da senha usa D = 2 | D mede os dados de titulares expostos na conta (D = 2), não a senha (Proposta 24/11 §6, decisão 10). |
| V03 | M do caso do boleto | Protótipo §6 (citado no Rascunho 16/11 §6.7) → "empresa sem MFA" | Entrega 17/11 §5.6 → M = 1,00 | Caso de aceite entra com M = 1,00 como dado de entrada (Proposta 24/11 §6, decisão 10). |
| V04 | Escala do Assess | Entrega 17/11 §5.5 e questionário 16/11 → Sim 1 / Parcial 0,5 / Não 0 / Não sei 0 | Proposta 24/11 §3 passo 1 → Likert 0–4 (notas 0; 0,25; 0,50; 0,75; 1,00) | Likert 0–4 (24/11 prevalece). Sim/Em parte/Não equivale aos níveis 4/2/0. |
| V05 | Lacuna crítica (piso 1,05) | Entrega 17/11 §5.5 item 4 → vale sempre que faltar MFA, backup testado ou inventário | Proposta 24/11 §3 passo 5 → só nível ≤ 1 ou "Não sei" e só se a família do incidente está ligada à pergunta | Regra de 24/11. |
| V06 | Cobertura mínima | Rascunho 16/11 §6.5 → 80% "das perguntas" | Proposta 24/11 §3 passo 6 → 80% das apresentadas, sem contar "Não se aplica"; validade de 180 dias | Regra de 24/11, com validade de 180 dias. |
| V07 | M de "tudo Em parte" | Questionário 16/11 (tabela de exemplos) → 1,02 | Proposta 24/11 §8 → 1,03 (o 1,02 era erro de ponto flutuante) | 1,03, conferido em Decimal. |
| V08 | M da padaria | Proposta 24/11 §4 → m = 0,20 com 25 respostas, M = 1,10 | Mesma tabela → "para na triagem (m = 0,17)"; se para na triagem, só 11 perguntas são apresentadas e o M sairia ≈ 1,11 | Caso de score usa M = 1,10 como entrada (valor publicado). As respostas da padaria não estão nas fontes: não foi criado caso de M para ela. Dúvida 4. Resolvido em 24/11: M = 1,10. |
| V09 | Senha digitada: 72 ou 63 | Entrega 17/11 §5.6 → 72 (com M = 1,15) | Proposta 24/11 §4 → 63 (sem formulário, M = 1,00) | Não é conflito: muda o M. Os dois viram casos de teste. |
| V10 | Fórmula do back | Arquitetura 17/11, "Motor de score" → `mín(100, arredondar(100 × Σ/4 × M))`, sem pisos nem teto | Proposta 24/11 §2 → fórmula, arredondamento, pisos, teto F0, limite 100 | Ordem de 24/11. A forma do Kezer é a mesma conta (100 × Σ/4 = 25 × Σ) e fica completa com pisos e teto. |
| V11 | Boleto e MED | Rascunho Pix/Boleto §5 → "Banco do pagador: onde a contestação e o pedido de devolução pelo MED são abertos" na linha "Sempre" (vale também para boleto); Rascunho Taxonomia §3 F7 → "contestação pelo MED 2.0 do Pix" para toda a família F7 (que inclui boleto adulterado) | Regra da sessão → MED é só Pix | Corrigido: MED aparece só em ações e encaminhamentos de Pix; boleto vai para "contestação com o banco". |
| V12 | Id do playbook Pix | Rascunho Pix/Boleto §1 → `PB-PIX` | Abertura da sessão → `PB-PIX-BOLETO` | `PB-PIX-BOLETO`. Os ids das ações (`PIX-C01` etc.) foram mantidos, porque já estão citados no conjunto-ouro e no catálogo. |
| V13 | Horizonte das ações | Catálogo 16/11 §1 → sufixo I = "intervenção (até 72 h)", com subseções "até 24 h" e "Depois (até 72 h)" usando o mesmo prefixo | Abertura da sessão → contingência 30 min / intervenção 24 h / depois 72 h | O horizonte é um campo próprio, tirado da subseção. O prefixo do id não diz o horizonte. |
| V14 | Prazos do MED | Protótipo §1 (citado no Rascunho Pix/Boleto §7) → devolução "em até 7 dias" | Imprensa (mesmo §7) → "até 11 dias"; "80 dias para contestar" sem fonte | Nenhum prazo do MED em dias entra no texto: `"verificar": true`. |
| V15 | Normas fora dos Referenciais | Rascunhos 16/11 (matriz do protótipo §4.2) → CP arts. 154-A, 155 § 4º-B, 158, 147-A, 171 § 2º-A, 171-A, 218-C, 266 § 1º, 307; LGPD arts. 44, 47, 49; Regulamento do Pix (MED); artigos 5º, 6º, 9º e 10 da Res. CD/ANPD 15/2024; prazo em dobro para pequeno porte; guarda por 5 anos; complemento em 20 dias úteis | Referenciais Legais-Infralegais (07/11) §3.2–4.3 → só LGPD arts. 46 e 48, Res. 15/2024 (3 dias úteis), Res. 2/2022, Lei 12.737/2012, Lei 14.155/2021, Marco Civil + Dec. 8.771/2016, Dec. 11.491/2023, CMN 4.893/5.274, Anatel 740/767; Compilado → LGPD art. 41 | Entram no índice de normas com `"nos_referenciais": false` e `"verificar": true`. O back não deve exibi-las como "Aplica-se" até o Wallace conferir. LGPD art. 41 também fica com `verificar: true`, por regra da sessão. |
| V16 | Abaixo do limiar: inconclusivo ou F0? | Proposta 24/11 §7 → abaixo de 0,6 o Cartão sai "inconclusivo ou F0" | Entrega 17/11 §4, regra R8 → na dúvida entre F0 e outra família, nunca F0 | Abaixo do limiar não há score de gravidade. Sai F0 só se o classificador de família indicar F0 e não houver pedido de senha, código, pagamento, instalação ou clique (sinais de R8); senão, inconclusivo. Dúvida 2. Confirmado em 24/11. |
| V17 | Score de F0 | Entrega 17/11 §5.4 → F0 tem score com teto 15 | Proposta 24/11 §7 → caso abaixo do limiar sai sem score de gravidade | A regra calcula o score de F0 (teto 15) para o conjunto-ouro e os testes; se o Cartão mostra o número é decisão de interface. Dúvida 3. |
| V18 | Taxonomia do MVP | F0–F8 (score, conjunto-ouro, protótipo) | Padrão Diego (Wiki), citado no PROGRESSO §6 | Fora do escopo: `conteudo/taxonomia/equivalencia.json` criado vazio, com formato. Decisão do Wallace com a equipe. |
| V19 | Formato do questionário | Tier 1 do Wallace (PROGRESSO §6): Sim/Parcial/Não 2/1/0, 20 perguntas, 5 eliminatórias, 80% | Proposta 24/11: 0–4, 11 + 14, camada 2 com m ≥ 0,40 | O schema exige os campos do M (`id`, `funcao`, `peso`, `critica`, `familias`, `lacuna`, `acoes`) e aceita a origem `wallace-tier1`. **Resolvido em 01/12:** vale a proposta de 24/11 (0–4, 11 + 14, m ≥ 0,40, críticas Q05, Q09 e Q23). |
| V20 | Status da entrega de 17/11 | Entrega 17/11 → "versão para validação", congelar no gate 1 (20/11) | Notas de contexto do projeto, pasta da equipe (17/11) → "a entrega não foi discutida na reunião" | Conteúdo marcado como `versao` 1.0.0 com `situacao: "proposta"` até a validação. |

## Relatório final (24/11/2026)

### a) O que foi feito, por épico

| Épico | Commit | Entrega |
|---|---|---|
| E0 | `7d42eb1` | Estrutura de pastas, `.gitignore`, `.gitattributes` (LF), README, inventário de 20 divergências, lista de dúvidas |
| E1 | `764c3c8` | `taxonomia.json` (F0–F8, E0–E4, dimensões, R1–R8, abstenção A1–A6), `normas.json` (30 normas, 18 com `verificar`), `equivalencia.json` vazio, schemas, primeira versão do validador |
| E2 | `5227780` | `regra-score.json`, `referencia_score.py` (Decimal, ROUND_HALF_UP), 27 casos de score e 19 de M, testes unitários e lint contra float/round |
| E3 | `b186cfa` | `catalogo.json`: 109 ações e 4 playbooks (PB-PIX-BOLETO, PB-SEN, PB-RAN, PB-VAZ), MED só Pix, `[verificar]` nos prazos sem fonte |
| E4 | `d2547b5` | `questionario.json`: 25 perguntas em escala 0–4, duas camadas, lacuna ↔ ação conferida nos dois sentidos; os 7 valores de M publicados em 24/11 reproduzidos |
| E5 | `a360813` | `relatos.json`: 30 relatos fictícios (4 F0, 3 inconclusivos, 2 deles abaixo do limiar), divisão estratificada 12/18 declarada e conferida, rótulos recalculados pela referência |
| E6 | `955ad18` | Testes de integração (CLI, arquivo quebrado em disco, idempotência do `--regenerar`), 12 defeitos injetados |
| E7 | `docs: guia do conteúdo curado` | `docs/conteudo.md`, demandas para Kezer, Jaime e Wallace no PROGRESSO, `.gitignore` reforçado após revisão de segurança |

### b) Por que (as decisões que mais pesam)

- **Decimal e texto, nunca float (D09, D33).** 0,915 não tem representação binária exata: em float, `1,15 − 0,25 × 0,94` dá 0,91499… e arredonda para 0,91. O certo é 0,92. Guardar o número como texto obriga quem lê a converter para decimal; o lint e o defeito "motor em float" provam que a referência não regride.
- **Meio para cima, não para o par.** O `round()` do Python segue IEEE 754 (*banker's rounding*): 62,5 vira 62. A fonte exige 63 (caso S-SENHA-SEM-FORM).
- **Oráculo independente (D10).** `esperado` é gerado pelo código; `valor_da_fonte` é copiado do documento. Se os dois saíssem do mesmo código, um erro na regra passaria despercebido.
- **Lista plana de ações + playbooks por referência (D17).** Cada `catalogo_id` existe uma vez; o back pode recusar qualquer ação fora do catálogo, como pede a arquitetura.
- **Checagem estrutural das regras de negócio (D20, D22, D07).** MED só Pix, `verificar` coerente e ids citados em texto: são checagens de código, para que uma edição futura não reintroduza o erro.
- **Avisos até registrar, erro depois (D08).** Permitiu fechar um épico por commit sem desligar nenhuma checagem; no estado final não sobra aviso (teste `test_nenhum_aviso_pendente`).

### c) Como reproduzir

```bash
git clone <repo> && cd dCyberMatrix-mvp && git checkout feat/conteudo-v1
python -m venv .venv && source .venv/Scripts/activate
pip install -r conteudo/_ferramentas/requirements-dev.txt
python conteudo/_ferramentas/validar.py                    # OK, código 0
python conteudo/_ferramentas/validar.py --inject-defects   # 12 detectados, código 0
python -m pytest conteudo/_ferramentas/tests               # 175 testes
python conteudo/_ferramentas/referencia_score.py --regenerar && git status   # nada muda
```

### d) Descrição de PR (pronta)

**Título:** `feat(conteudo): conteúdo curado v1 com schema e validação`

**O quê.** Transforma os rascunhos de 16/11, a entrega de 17/11 e a proposta de 24/11 em conteúdo versionado em `conteudo/`: taxonomia F0–F8, índice de normas, regra do score e do fator M, 46 casos de teste para o motor do back, questionário Assess (25 perguntas), catálogo com 109 ações e 4 playbooks e conjunto-ouro de 30 relatos. Cada arquivo tem JSON Schema; `validar.py` confere schemas, ids cruzados, regras de negócio e recalcula todos os números.

**Por quê.** O back precisa carregar o conteúdo por seed e testar o motor de score contra casos fechados; a pipeline precisa de rótulos fechados e de um conjunto de avaliação. Os números vêm de uma referência em decimal exato, para pegar os erros de ponto flutuante e de arredondamento que já apareceram no rascunho de 16/11.

**Como testar.** Os comandos da seção c. Critério: `validar.py` sai com 0, `--inject-defects` detecta os 12 defeitos, os 175 testes passam e `--regenerar` não muda nada.

**Onde revisar com atenção.**
- `conteudo/score/regra-score.json` e `casos-teste.json`: ordem de cálculo, pisos e regra do M (Kezer).
- `conteudo/normas/normas.json`: 18 normas com `verificar: true` precisam de conferência no texto oficial (Wallace).
- `conteudo/playbooks/catalogo.json`, PB-PIX-BOLETO: é o caso da demonstração.
- `docs/progresso-conteudo.md`: 20 divergências entre fontes e 34 decisões, todas em aberto para a equipe.

Tudo está com `situacao: "proposta"` até a validação com o professor.

### e) Pendências

- **Dúvidas para o Brunno:** 2, 4 e 6 respondidas em 24/11; seguem abertas 1, 3, 5 e 7.
- **Divergências entre fontes:** V01–V20 acima; as de maior impacto ainda abertas são V15 (normas fora dos Referenciais) e V17 (score de F0); V08 e V16 foram resolvidas em 24/11.
- **TODO:** `TODO(wallace)` em `equivalencia.json`; `TODO(jaime)` em `registro_id` de `normas.json`; `TODO(brunno)` em `relatos.json` (meta de acerto) e `questionario.json` (PV-26).
- **Fontes não verificadas nesta sessão:** os textos oficiais da LGPD, do Código Penal, da Res. CD/ANPD 15/2024 e do Regulamento do Pix não foram abertos; tudo o que não está nos Referenciais de 07/11 ficou `verificar: true`. As técnicas ATT&CK e os ids de NIST CSF e CIS foram copiados dos rascunhos de 16/11, sem nova conferência. O caminho da ferramenta do No More Ransom continua a conferir.

### f) Antes de publicar

1. Responder as dúvidas e revisar este arquivo.
2. Feito em 24/11: trechos delicados (e-mail da coordenação, pasta interna, financiador, nota sobre a transcrição, nomes de pessoas de fora da equipe) retirados do `PROGRESSO.md` em todo o histórico do branch, antes do primeiro push.
3. E-mail de autor dos commits: mantido por enquanto, por decisão do Brunno.
4. `git push -u origin feat/conteudo-v1` e abrir PR para `main` no repositório do Wallace com a descrição da seção d.
5. Avisar o Kezer (`docs/conteudo.md` §4 e `casos-teste.json`) e o Jaime (§5, `relatos.json` e `registro_id`).

**Item sugerido para `producoes\`:** `2026-11-24_Entrega_Conteudo-Curado-v1-dCyberMatrix.md`, com o resumo deste relatório e a lista de dúvidas, para levar à próxima reunião.
