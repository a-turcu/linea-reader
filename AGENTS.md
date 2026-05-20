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


## Branch: `no-translation`

Current worktree exploring L2-monolingual word support (chain) as replacement for the translation column. Translation/alignment/idiom pipeline still runs; chain is prototyped alongside it in `/api/chain` with cache at `chaincache:v2:*`.

## Hetzner Server

Runs the spaCy NLP grouping service (`server/group.py`) on a 4GB/2vCPU machine at `204.168.162.105`.

| Endpoint | URL |
|----------|-----|
| Group API | `https://server.readlinea.com/group` |
| Health   | `https://server.readlinea.com/health` |

**Access:** `ssh root@204.168.162.105`

**What it does:** Receives text + language code, loads the corresponding medium spaCy model (`nl/de/es/fr/it_core_news_md`), runs grouping rules, and returns token annotations (POS, lemma, verb form, tense) and multi-token groups (perfect, passive, separable, modal, future, progressive, reflexive).

**Architecture:**
- Docker container runs the service with 1 uvicorn worker on `127.0.0.1:8001`
- All 5 medium models are pre-loaded at startup (no cold start latency)
- Caddy reverse proxy terminates TLS at `server.readlinea.com:443`
- The Next.js API route at `/api/group` proxies requests via `HETZNER_SERVER_URL` env var

**Protection:**
- TLS via Caddy + Let's Encrypt (auto-renewing)
- Port 8001 bound to localhost only (not publicly reachable)
- API key required via `X-API-Key` header, checked by Caddy before proxying
- Key stored in `HETZNER_API_KEY` env var (`.env.local` + Vercel project settings)