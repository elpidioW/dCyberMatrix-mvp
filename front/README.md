# front/

Telas do dCyberMatrix: chat guiado, Cartão do Incidente, acompanhamento por protocolo e Assess (maturidade). Vite + TypeScript, sem framework, seguindo `docs/design.md` e as telas de referência de `design/telas/`. Contrato da API em `docs/api.md`.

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

| Caminho | Tela | API |
|---|---|---|
| `/` | chat guiado | `POST /casos`, `GET /casos/{p}/andamento` |
| `/caso/{protocolo}` | Cartão do Incidente | `GET /casos/{p}/cartao` |
| `/acompanhar` e `/acompanhar/{protocolo}` | acompanhamento e marcações | `GET .../andamento`, `PUT .../acoes/{id}` |
| `/maturidade` e `/maturidade/{codigo}` | Assess | `GET /assess/questionario`, `POST /assess`, `PATCH`/`GET /assess/{codigo}` |

No modo demonstração, o protocolo dos exemplos (`DCM-2026-7K3Q-9XHM`) abre o caso R03 com 4 ações já feitas.

## Publicar no Vercel

1. Em vercel.com, **Add New → Project** e importe este repositório.
2. **Root Directory:** `front`. Deixe marcado "Include files outside the root directory" (o front importa `design/`, `conteudo/` e `docs/exemplos/`).
3. O resto vem de `vercel.json` (Vite, `npm run build`, saída `dist/` e as rotas apontando para `index.html`).
4. **Environment Variables:** `VITE_API_URL` com a URL do back. Sem ela, o site publicado fica em modo demonstração.
5. Depois do deploy, coloque a URL do Vercel em `ORIGEM_FRONT` no back.

## Pendências

- Perguntas e textos definitivos do chat, consentimento e limites: `conteudo/chatbot/` (hoje estão em `src/paginas/chat.ts`, marcados `TODO(brunno)`; `versao_texto` do consentimento é `1.0.0` provisória).
- F0 com ou sem número: hoje mostra o rótulo e o número em texto secundário (dúvida 3 de `docs/progresso-conteudo.md`).
- Esclarecimento do caso inconclusivo (`POST .../esclarecimento`, seção 3.8 de `docs/api.md`): o cartão mostra a pergunta e sugere novo relato.
