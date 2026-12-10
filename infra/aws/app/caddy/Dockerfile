# Caddy com o Coraza WAF (OWASP CRS embutido no binário: nada de regras em disco).
# Versões fixas: atualize as duas de propósito, olhando as notas de versão.
FROM caddy:2.11-builder AS build
RUN xcaddy build --with github.com/corazawaf/coraza-caddy/v2@v2.6.2

FROM caddy:2.11-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
