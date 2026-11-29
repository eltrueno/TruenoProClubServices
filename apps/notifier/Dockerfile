# ===========================
# Stage 1: Build
# ===========================
FROM node:24-slim AS builder

# Versión fijada (la de los workflows y el lockfile v9): sin fijar coge la última mayor y pnpm install falla
RUN npm install -g pnpm@10

WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# La app y los packages que usa (sin eafcapi ni Chromium: solo reenvía eventos)
COPY apps/notifier/package.json ./apps/notifier/
COPY apps/notifier/tsconfig.json ./apps/notifier/
COPY apps/notifier/src ./apps/notifier/src
COPY packages/shared/package.json ./packages/shared/
COPY packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src
COPY packages/mq/package.json ./packages/mq/
COPY packages/mq/tsconfig.json ./packages/mq/
COPY packages/mq/src ./packages/mq/src

RUN pnpm install --frozen-lockfile

RUN pnpm --filter @trueno-proclub-services/shared build
RUN pnpm --filter @trueno-proclub-services/mq build
RUN pnpm --filter @trueno-proclub-services/notifier build

# ===========================
# Stage 2: Runtime
# ===========================
FROM node:24-slim

WORKDIR /app
COPY --from=builder /workspace ./

USER node
EXPOSE 3500
CMD ["node", "apps/notifier/dist/index.js"]
