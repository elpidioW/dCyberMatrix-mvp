# back/

API do dCyberMatrix: Node 22+, Express, TypeScript e PostgreSQL. Contrato e rotas em `docs/api.md`. Responsável: Kezer.

## Rodar

```bash
docker compose up -d --build            # na raiz: Postgres (5440) e back (3100)
curl http://127.0.0.1:3100/api/v1/saude
```

Ao subir, o back confere o conteúdo de `conteudo/`, aplica as migrações e carrega o conteúdo no banco. Se algum arquivo do conteúdo estiver inválido, o back não sobe.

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
| `src/conteudo/` | leitura, conferência e carga de `conteudo/` no banco |
| `src/banco/` | conexão e migrações (`migracoes/*.sql`) |
| `src/rotas/` | rotas HTTP |
| `test/` | testes; os do score e do M rodam os casos de `conteudo/score/casos-teste.json` |
