# Vault

Monorepo for Vault (vault48.org). Yarn workspaces + Lerna task runner.

## Packages

| Package | Name | Role |
|---|---|---|
| `packages/frontend` | `@vault/frontend` | Next.js app (moved unchanged from the old repo root) |
| `packages/backend` | `@vault/backend` | NestJS API — rewrite of the old Go backend, wire- and storage-compatible with it |
| `packages/common` | `@vault/common` | Shared TS: enums, wire DTOs, validation (the client/server contract) |
| `packages/migration` | `@vault/migration` | Reserved for one-off data tooling; currently empty. Schema migrations live in `packages/backend/src/database/migrations` |
| `packages/e2e` | `@vault/e2e` | Playwright end-to-end tests |

## Architecture

The frontend stays a **Next.js SSR** app (`output: 'standalone'`) and runs as its **own process**;
NestJS serves only `/api`. A reverse proxy routes `/api` → NestJS and everything else → Next.js.

## Common commands

```bash
pnpm install            # install all workspaces (corepack enable, once)
pnpm dev                # run all packages' dev scripts in parallel
pnpm frontend:dev       # Next.js dev server only
pnpm backend:dev        # NestJS dev server only (API under /api)
pnpm build              # build every package (common first)
pnpm typecheck          # typecheck all packages, specs included
pnpm lint               # oxlint over the whole repo (lint:fix to apply fixes)
pnpm format             # oxfmt, import order included (format:check to only check)
```

## Local database

`pnpm db:up` starts MariaDB from `ci/dev.compose.yml`, seeded on first boot from a production dump.
The dump is not in the repository: place it at `examples/2026-07-15-vault-stable__db.sql.xz`
(git-ignored) before the first start, or point the volume in `ci/dev.compose.yml` at your own.
