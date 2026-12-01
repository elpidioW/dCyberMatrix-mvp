# back/

API do dCyberMatrix: Node 22+, Express, TypeScript e PostgreSQL. Contrato e rotas em `docs/api.md`. Responsável: Kezer.

## Rodar

```bash
docker compose up -d --build            # na raiz: Postgres (5440) e back (3100)
curl http://127.0.0.1:3100/api/v1/saude
```

Ao subir, o back confere o conteúdo de `conteudo/`, aplica as migrações e carrega o conteúdo no banco. Se algum arquivo do conteúdo estiver inválido, o back não sobe.

Sem `PIPELINE_URL`, o back usa a **pipeline simulada**: devolve os rótulos do conjunto-ouro quando o relato é um dos 30 e, nos demais, aplica regras simples. Com a pipeline do Jaime no ar (`pipeline/`, porta 8770), aponte para ela:

```bash
PIPELINE_URL=http://host.docker.internal:8770 docker compose up -d --build
```

Para o front usar o back: `VITE_API_URL=http://localhost:3100 npm run dev` em `front/`.

Variáveis em `.env.example`. Na demonstração, com várias pessoas na mesma rede (mesmo IP), aumente `LIMITE_CASOS_POR_HORA` e `LIMITE_CONSULTAS_POR_MINUTO`.

## Desenvolver

```bash
cd back
npm ci
cp .env.example .env                     # e exporte as variáveis
docker compose up -d banco               # na raiz
npm run dev
```

| Comando | O que faz |
|---|---|
| `npm test` | testes sem banco |
| `npm run test:banco` | todos os testes, inclusive os de banco (`DATABASE_URL_TESTE`, banco `*_teste`) |
| `npm run tipos` | checagem de tipos |
| `npm run verificar-conteudo` | confere `conteudo/` sem subir nada |
| `npm run migrar` / `npm run semear` | migrações e carga do conteúdo |

## Onde está cada coisa

| Pasta | Conteúdo |
|---|---|
| `src/regras/` | motor de score e fator M, em aritmética decimal (sem ponto flutuante) |
| `src/cartao/` | decisão (limiar e R8), plano, enquadramento e montagem do Cartão do Incidente |
| `src/casos/` | protocolo, mascaramento, fila de análise e acesso ao banco |
| `src/pipeline/` | contrato da pipeline (`docs/contrato-pipeline.md`), cliente HTTP e pipeline simulada |
| `src/assess/` | resultado do Assess e plano de prevenção (Guide) |
| `src/conteudo/` | leitura, conferência e carga de `conteudo/` no banco |
| `src/banco/` | conexão e migrações (`migracoes/*.sql`) |
| `src/rotas/` | rotas HTTP |
| `test/` | testes; os do score e do M rodam os casos de `conteudo/score/casos-teste.json`; `test/fixtures/` tem respostas gravadas da pipeline do Jaime |
