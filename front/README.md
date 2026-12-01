# front/

Telas do dCyberMatrix: painel, Assess (diagnóstico e maturidade), Guide (plano de ação) e Chat (relatar incidente, histórico, Cartão do Incidente e acompanhamento). Vite + TypeScript, sem framework. O layout e a navegação seguem `design/prototipo/prototipo-v1.html`: barra lateral com os módulos e área de trabalho ao lado. Estilo de `design/tokens.css` e `design/componentes.css`, com o que é só do front em `src/estilo.css`; regras em `docs/design.md`. Contrato da API em `docs/api.md`.

## Rodar

```bash
cd front
npm ci
npm run dev          # http://localhost:5173
```

Sem `VITE_API_URL`, o front roda em **modo demonstração**: responde com os exemplos de `docs/exemplos/` (R03 classificado e R28 inconclusivo), calcula o Assess no navegador e guarda tudo no `localStorage`. Nada sai do navegador. Uma faixa no topo avisa que é demonstração.

Para usar o back de verdade, copie `.env.example` para `.env` e preencha `VITE_API_URL` (ex.: `http://localhost:3100`). O back precisa liberar essa origem em `ORIGEM_FRONT`.

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | checagem de tipos + build em `dist/` |
| `npm run preview` | serve o `dist/` |

## Rotas

| Caminho | Tela (barra lateral) | API |
|---|---|---|
| `/` | Visão geral · Painel | `GET .../andamento` dos protocolos deste aparelho, `GET /assess/{codigo}` |
| `/assess` | Assess · Diagnóstico | `GET /assess/questionario`, `POST /assess`, `PATCH /assess/{codigo}` |
| `/assess/maturidade` e `/assess/maturidade/{codigo}` | Assess · Maturidade | `GET /assess/{codigo}` |
| `/guide` e `/guide/{codigo}` | Guide · Plano de ação | `GET /assess/{codigo}` (campo `guide`) |
| `/relatar` | Chat · Relatar incidente (relato, perguntas rápidas, análise) | `POST /casos`, `GET /casos/{p}/andamento` |
| `/incidentes` | Chat · Incidentes (histórico e abrir por protocolo) | `GET /casos/{p}/andamento` |
| `/caso/{protocolo}` | Cartão do Incidente | `GET /casos/{p}/cartao` |
| `/acompanhar/{protocolo}` | Acompanhamento (checklist e prazos) | `GET .../andamento`, `PUT .../acoes/{id}` |

O back não lista casos: o histórico e o painel usam os protocolos guardados no `localStorage` deste aparelho. Endereços antigos redirecionam: `/acompanhar` → `/incidentes`, `/maturidade` → `/assess`, `/maturidade/{codigo}` → `/assess/maturidade/{codigo}`, `/guia` → `/guide`.

Telas do protótipo que ficam para depois, porque o back ainda não tem o que mostrar: entrar e cadastro, políticas, assistente, documentos, base normativa, organização e assinatura.

No modo demonstração, o protocolo dos exemplos (`DCM-2026-7K3Q-9XHM`) abre o caso R03 com 4 ações já feitas.

## Publicar no Vercel

1. Em vercel.com, **Add New → Project** e importe este repositório.
2. **Root Directory:** `front`. Deixe marcado "Include files outside the root directory" (o front importa `design/`, `conteudo/` e `docs/exemplos/`).
3. O resto vem de `vercel.json` (Vite, `npm run build`, saída `dist/` e as rotas apontando para `index.html`).
4. **Environment Variables:** `VITE_API_URL` com a URL do back. Sem ela, o site publicado fica em modo demonstração.
5. Depois do deploy, coloque a URL do Vercel em `ORIGEM_FRONT` no back.

O projeto está no plano Hobby, que só aceita o dono da conta. Um deploy de produção cujo commit (inclusive o de merge) foi feito por outra pessoa fica **Blocked**. Por isso, quem faz merge na `main` é o dono do projeto no Vercel; os demais abrem PR.

## Pendências

- Perguntas e textos definitivos do chat, consentimento e limites: `conteudo/chatbot/` (hoje estão em `src/paginas/relatar.ts`, marcados `TODO(brunno)`; `versao_texto` do consentimento é `1.0.0` provisória).
- F0 com ou sem número: hoje mostra o rótulo e o número em texto secundário (dúvida 3 de `docs/progresso-conteudo.md`).
- Esclarecimento do caso inconclusivo (`POST .../esclarecimento`, seção 3.8 de `docs/api.md`): o cartão mostra a pergunta e sugere novo relato.
