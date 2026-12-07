# ===========================
# Stage 1: Build
# ===========================
# Worker: ya no habla con EA (eso es el ingest), así que no necesita Chromium. Usa eafcapi solo por
# funciones puras (penaltis, minutos), sin abrir navegador.
FROM node:24-slim AS builder

# Versión fijada (la de los workflows y el lockfile v9): sin fijar coge la última mayor y pnpm install falla
RUN npm install -g pnpm@10

WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

COPY apps/worker/package.json ./apps/worker/
COPY apps/worker/tsconfig.json ./apps/worker/
COPY apps/worker/src ./apps/worker/src
COPY packages/eafcapi/package.json ./packages/eafcapi/
COPY packages/eafcapi/tsconfig.json ./packages/eafcapi/
COPY packages/eafcapi/src ./packages/eafcapi/src
COPY packages/shared/package.json ./packages/shared/
COPY packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src
COPY packages/mq/package.json ./packages/mq/
COPY packages/mq/tsconfig.json ./packages/mq/
COPY packages/mq/src ./packages/mq/src

# puppeteer (dependencia de eafcapi) no descarga Chrome: aquí no se usa
ENV PUPPETEER_SKIP_DOWNLOAD=true

RUN pnpm install --frozen-lockfile

RUN pnpm --filter @trueno-proclub-services/eafcapi build
RUN pnpm --filter @trueno-proclub-services/shared build
RUN pnpm --filter @trueno-proclub-services/mq build
RUN pnpm --filter @trueno-proclub-services/worker build

# ===========================
# Stage 2: Runtime
# ===========================
FROM node:24-slim

WORKDIR /app
COPY --from=builder /workspace ./

USER node
CMD ["node", "apps/worker/dist/index.js"]
