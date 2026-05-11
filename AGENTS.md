# Agents

## Quick Start

```bash
cd webapp
npm install
npm run dev      # http://localhost:3000
```

## Commands

| Command | Notes |
|---------|-------|
| `npm run dev` | Dev server (webapp/) |
| `npm run build` | Next.js build |
| `npm run lint` | ESLint |
| `npm run test` | Vitest (`src/**/__tests__/**/*.test.ts`) |
| `npx tsc --noEmit` | Type check (no npm script shortcut) |

**CI order:** lint → typecheck → test → build

## Database

- Schema: `webapp/src/lib/db/schema.ts`
- Drizzle migrations: `webapp/drizzle/`
- Migrations load `.env.local` via dotenv — ensure it exists before running drizzle commands

## Key Conventions

- `t4t` = translation field name throughout the codebase (legacy "thought-for-thought" naming)
- Red/Green TDD for new features
- No `Co-Authored-By` lines in commits
- Commit + push after completing each feature

## Agent Memory

```bash
npx @agentmemory/agentmemory
```
Viewer: http://localhost:3113

## Branch: `no-translation`

Current worktree exploring L2-monolingual word support (chain) as replacement for the translation column. Translation/alignment/idiom pipeline still runs; chain is prototyped alongside it in `/api/chain` with cache at `chaincache:v2:*`.