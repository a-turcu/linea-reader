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
| `npm run build:samples` | Regenerate sample-book bundles (needs `GROQ_API_KEY` + sidecar on :8001) |

**CI order:** lint → typecheck → test → build

## Database

- Local storage: `webapp/src/lib/db.ts` (Dexie / IndexedDB) — source of truth
- No server-side database required; data stays on the device
- Sample books: `sample-<lang>` ids, bundles in `webapp/public/samples/`, see `src/lib/samples/`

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

Current worktree exploring L2-monolingual word support (chain) as replacement for the translation column. Translation/alignment/idiom pipeline still runs; chain is prototyped alongside it in `/api/chain` with cache in IndexedDB (`chaincache:v2:*`). Alignment (align-sentences/detect-idioms) has been removed — text is cut, not aligned.

## Docker

```bash
docker compose up          # webapp + grouping sidecar
docker compose up -d       # detached
```