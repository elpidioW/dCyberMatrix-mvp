FROM node:24-alpine AS build
WORKDIR /app/back
COPY back/package.json back/package-lock.json ./
RUN npm ci
COPY back/tsconfig.json back/tsconfig.build.json ./
COPY back/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/back
COPY --from=build /app/back/node_modules ./node_modules
COPY --from=build /app/back/dist ./dist
COPY back/package.json ./
COPY back/migracoes ./migracoes
COPY conteudo /app/conteudo
USER node
EXPOSE 3000
CMD ["node", "dist/servidor.js"]
