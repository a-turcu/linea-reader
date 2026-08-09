# Linea Web

The Next.js web app for Linea — a local-first reading app for advanced L2 learners. Import an ebook, read in a clean single-column reader, tap any word to open the chain card (definition, example sentence, fill-in-the-blank exercise), and track words in your vocabulary list.

See the [root README](../README.md) for the full quick start, environment variables, and Docker instructions.

## Development

```bash
npm install
npm run dev
```

Open http://localhost:3000. Press `Ctrl+C` to stop the dev server.

## Commands

| Command             | Description                           |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the dev server                  |
| `npm run lint`      | ESLint                                |
| `npx tsc --noEmit`  | Type check                            |
| `npm run test`      | Vitest unit tests                     |
| `npm run build`     | Production build                      |
| `npm start`         | Serve the production build            |

## Layout

- `src/app` — routes: reader, library, vocabulary, settings, landing, mockup, `api/` (translate, define, chain, lemmatize, group)
- `src/components` — shared components
- `src/lib` — utilities, IndexedDB (`db.ts`), translation and chain logic
- `src/services` — API clients
- `src/store` — Zustand stores
- `src/data/lemmas` — lemmatization data for the supported languages
- `public/data` — frequency lists for the supported languages