# syntax=docker/dockerfile:1

# Every image of the site, one target each: `backend`, `frontend`, `fetcher`.
# Build context is the repo root. The targets share the `deps` stage, so the
# packages are downloaded once for all of them, and only when the lockfile
# changes — editing a package.json without touching the lockfile keeps it.
#
# Node >= 22.12 throughout: the backend targets CommonJS and loads ESM-only
# dependencies with `require()`, which older releases cannot do.

ARG NODE_IMAGE=node:22-slim
ARG FETCHER_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base

# Kept in step with `packageManager` in package.json.
ARG PNPM_VERSION=10.34.10

ENV PNPM_HOME=/pnpm \
  PATH=/pnpm:$PATH \
  COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  # Husky is for people; the root `prepare` script must not touch git here.
  HUSKY=0

RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate \
  && pnpm config set store-dir /pnpm/store

WORKDIR /app

# Every package of every workspace into the store, from the lockfile alone. The
# store lives in this layer rather than in a cache mount: a mount can be empty
# while the layer is cached (another builder, a pruned cache), and the offline
# installs below would then have nothing to install from.
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

# ─── backend ──────────────────────────────────────────────────────────────────

FROM deps AS backend-build

# Manifests first, so a source-only change reuses the installed tree. Only the
# backend and what it depends on are installed; the frontend's tree never is.
COPY package.json tsconfig.json ./
COPY packages/common/package.json ./packages/common/
COPY packages/backend/package.json ./packages/backend/
RUN pnpm install --offline --frozen-lockfile --filter @vault/backend...

COPY packages/common ./packages/common
COPY packages/backend ./packages/backend

# `...` builds @vault/common first, then the backend.
RUN pnpm --filter @vault/backend... run build

# The backend's production dependencies alone, from the lockfile. Not `pnpm
# deploy`: without injected workspace packages it resolves versions anew, which
# needs registry metadata the offline store does not have. Install scripts are
# skipped because the root `prepare` runs husky, a dev dependency absent here;
# no production dependency of the backend has one. `pnpm fetch` also unpacks
# every package of every workspace into node_modules; that tree is dropped so
# only what this install links ends up in the image.
FROM deps AS backend-prod-deps
COPY package.json ./
COPY packages/common/package.json ./packages/common/
COPY packages/backend/package.json ./packages/backend/
RUN rm -rf node_modules \
  && pnpm install --offline --frozen-lockfile --prod --ignore-scripts --filter @vault/backend...

FROM ${NODE_IMAGE} AS backend

RUN node -e "const [major, minor] = process.versions.node.split('.').map(Number); \
  if (major < 22 || (major === 22 && minor < 12)) { \
    console.error('Node >= 22.12 is required, found ' + process.versions.node); \
    process.exit(1); \
  }"

ENV NODE_ENV=production

# The same working directory as the source tree's, so anything mounted beside
# the app or resolved from its cwd (a `.env`) keeps its address.
WORKDIR /app/packages/backend
# The workspace layout as installed: the backend reaches @vault/common through
# the symlink pnpm made, so common's build sits at its source-tree path.
COPY --from=backend-prod-deps /app /app
COPY --from=backend-build /app/packages/common/dist /app/packages/common/dist
COPY --from=backend-build /app/packages/backend/dist ./dist

# Uploads live outside the image; mount a volume here and point UPLOADS_PATH at
# it, or every uploaded file is lost on redeploy.
RUN mkdir -p /var/lib/vault/uploads

EXPOSE 8000

# Configuration comes from the environment. A `.env` file is read when present,
# but nothing requires one — compose or the orchestrator can supply the values
# directly.
CMD ["node", "dist/main.js"]

# ─── media fetcher ────────────────────────────────────────────────────────────

FROM deps AS fetcher-build

COPY package.json tsconfig.json ./
COPY packages/common/package.json ./packages/common/
COPY packages/media-fetcher/package.json ./packages/media-fetcher/
RUN pnpm install --offline --frozen-lockfile --filter @vault/media-fetcher...

COPY packages/common ./packages/common
COPY packages/media-fetcher ./packages/media-fetcher

# One bundled file (ncc): the runner needs no node_modules at all.
RUN pnpm --filter @vault/media-fetcher... run build

# Runs on its own host, with Node, ffmpeg and yt-dlp only.
FROM ${FETCHER_IMAGE} AS fetcher

# Debian's ffmpeg has libx264 and AAC, which is all the fetcher asks of it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# The newest stable yt-dlp at build time. A URL ADD is re-fetched and compared
# on every build, so a new release busts the cache. The standalone binary needs
# no Python.
ADD https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux /opt/yt-dlp/yt-dlp

# yt-dlp updates itself in place at runtime, so its directory belongs to the
# user the fetcher runs as. Jobs work in /work.
RUN chmod 755 /opt/yt-dlp/yt-dlp \
  && useradd --system --create-home fetcher \
  && mkdir -p /work \
  && chown -R fetcher /opt/yt-dlp /work

ENV PATH="/opt/yt-dlp:${PATH}" \
  NODE_ENV=production \
  WORK_DIR=/work

WORKDIR /app
COPY --from=fetcher-build /app/packages/media-fetcher/dist ./dist

USER fetcher

CMD ["node", "--enable-source-maps", "dist/index.js"]

# ─── frontend ─────────────────────────────────────────────────────────────────

FROM deps AS frontend-build

ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json tsconfig.json ./
COPY packages/common/package.json ./packages/common/
COPY packages/frontend/package.json ./packages/frontend/
RUN pnpm install --offline --frozen-lockfile --filter @vault/frontend...

COPY packages/common ./packages/common
COPY packages/frontend ./packages/frontend

# The Telegram bot; must be the one whose token the backend holds. The browser
# has no runtime env, so it is inlined at build time. Empty hides Telegram login
# and the contact link. Addresses are not build args: the server reads
# PUBLIC_URL and BACKEND_URL from the container at runtime, the browser uses its
# own origin, so one image serves any site. Declared this late so a different
# bot does not invalidate the install above.
ARG TELEGRAM_BOT_USERNAME
ENV TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME

# Next's own build cache survives between builds in a cache mount; an empty one
# only makes the build slower, never wrong.
RUN --mount=type=cache,id=vault-next-cache,target=/app/packages/frontend/.next/cache \
  pnpm --filter @vault/common run build \
  && pnpm --filter @vault/frontend run next:build

FROM ${NODE_IMAGE} AS frontend

WORKDIR /app

ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  PORT=3000

# The standalone output mirrors the monorepo layout from the tracing root:
# traced dependencies at the top, the server under packages/frontend. Static
# assets and public files are not part of it and are copied beside the server.
COPY --from=frontend-build /app/packages/frontend/.next/standalone ./
COPY --from=frontend-build /app/packages/frontend/.next/static ./packages/frontend/.next/static
COPY --from=frontend-build /app/packages/frontend/public ./packages/frontend/public

EXPOSE 3000

CMD ["node", "packages/frontend/server.js"]
