# Build context is the repo root: the fetcher imports `@vault/common`, a
# sibling workspace. The result is one bundled file (ncc), so the runner needs
# no node_modules at all — only Node.

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS builder

WORKDIR /app

# Manifests first, so a source-only change reuses the cached install layer.
COPY package.json yarn.lock ./
COPY packages/backend/package.json ./packages/backend/
COPY packages/book-fetcher/package.json ./packages/book-fetcher/
COPY packages/common/package.json ./packages/common/
COPY packages/frontend/package.json ./packages/frontend/
COPY packages/e2e/package.json ./packages/e2e/
COPY packages/media-fetcher/package.json ./packages/media-fetcher/
COPY packages/migration/package.json ./packages/migration/

# Installs every workspace: yarn 1 has no way to install a subset, and a partial
# tree breaks the workspace symlinks.
RUN yarn install --frozen-lockfile

COPY tsconfig.json ./
COPY packages/common ./packages/common
COPY packages/book-fetcher ./packages/book-fetcher

RUN yarn workspace @vault/common build \
  && yarn workspace @vault/book-fetcher build

FROM ${NODE_IMAGE} AS runner

# The catalogs' settings are kept in /data, which outlives the container.
RUN useradd --system --create-home fetcher \
  && mkdir -p /data \
  && chown fetcher /data

ENV NODE_ENV=production \
  BOOK_FETCHER_SETTINGS=/data/fetchers.json \
  BOOK_FETCHER_PORT=7780

WORKDIR /app
COPY --from=builder /app/packages/book-fetcher/dist ./dist

USER fetcher

EXPOSE 7780

CMD ["node", "--enable-source-maps", "dist/index.js"]
