# conteudo/chatbot/

Textos do chat guiado. O chat é só interface, guiado e determinístico (orientação de 24/11): coleta o relato e algumas respostas, envia ao back e devolve um resumo curto com o protocolo. Não analisa nem orienta em detalhe; a orientação completa está no Cartão, montada pelo back a partir do catálogo.

| Arquivo | Conteúdo |
|---|---|
| `fluxo.json` | Textos das telas (relatar, perguntas, análise, erro), perfis, tipos de relato e as perguntas fixas |
| `consentimento.json` | Texto de consentimento e o que fazer sem ele |
| `resumos.json` | Frase do fim do chat por estado do cartão e por família |
| `limites.json` | O que a ferramenta não faz |

## Regras

- **Chaves e valores seguem o contrato** (`docs/contrato-cartao.json`, `$defs.perfil`, `$defs.tipoRelato` e `$defs.respostasGuiadas`). O validador confere: uma opção nova no chat precisa entrar antes no contrato, com o Kezer.
- **Perguntas fixas** só sobre o que muda a orientação e o relato pode não dizer. Cada uma tem `porque` (uso interno). `mostrar_se` junta condições por perfil, tipo de relato e respostas de perguntas **anteriores**; resposta de pergunta que deixou de valer não é enviada.
- **Perguntas de esclarecimento** de caso inconclusivo não ficam aqui: vêm da pipeline (`perguntas` em `/v1/analisar`).
- **Consentimento versionado:** mudou o texto, sobe a `versao`. É ela que o front envia como `versao_texto` e o back grava com o caso.
- **Marcadores** entre chaves (`{total}`, `{hora}`, `{titulo}`…) são trocados pelo front; o validador recusa marcador desconhecido.
- Sem fonte, o texto leva `[verificar]` e a seção, `verificar: true`. O front não mostra seção com `verificar: true`.
- Texto para o usuário final: linguagem simples, sem jargão, sem marca ou empresa real.

## Pendências

- Prazo de guarda do relato, forma de pedir exclusão e artigo da LGPD da base legal (`consentimento.json`, seções `guarda` e `base_legal`).
- Frases por família só aparecem quando o back incluir a família no `resumo` do andamento (`docs/api.md`, seção 3.2).

Validar: `python conteudo/_ferramentas/validar.py`.
