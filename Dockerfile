# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/classifier/package.json ./packages/classifier/
COPY packages/db/package.json ./packages/db/
COPY packages/protocol-hedera-v1-client/package.json ./packages/protocol-hedera-v1-client/
COPY packages/wrap/package.json ./packages/wrap/
COPY packages/shared/package.json ./packages/shared/
COPY packages/settler/package.json ./packages/settler/
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app /app
COPY tsconfig.base.json ./
COPY packages ./packages
RUN pnpm build \
  && pnpm --filter @x500/settler deploy --prod /out

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV X500_DEPLOYMENTS_PATH=/app/config/deployments.testnet.json
COPY --from=build /out ./
COPY config ./config
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
