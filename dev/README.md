# Dev-only tools

Nothing in this folder is part of the production build (Vite only builds `index.html`).

| File | Purpose |
| --- | --- |
| `art-preview.html` | Renders every generated sprite: <http://localhost:5173/dev/art-preview.html> |
| `game-preview.html` | Phaser harness: fire each result category (`window.run(i)`) |
| `og.html` | Generates `public/og-image.png` (screenshot at 1200×630) |
| `font-test.html` | Glyph check for the pixel fonts (digit legibility) |
| `mock-backend.ts` | Stand-in for Supabase Auth + `orbia-api`, running the real `GameService` in memory. It exists to test the backend-mode client. **Never deploy it.** |
| `e2e/play-local.cjs` | Plays a full daily run in local mode, reloads mid-run, checks replay protection and that Freeplay is unreachable |
| `e2e/play-backend.cjs` | Same flow in backend mode via the mock, including real percentile and leaderboard data |

```bash
# local-mode E2E
npm run dev &
node dev/e2e/play-local.cjs

# backend-mode E2E
npx vite-node dev/mock-backend.ts &
curl -X POST localhost:54399/__seed -d '{"offsets":[0.02,0.1,0.1,0.25,0.3,0.6,1.5,0.08]}'
VITE_SUPABASE_URL=http://localhost:54399 VITE_SUPABASE_ANON_KEY=mock npx vite --port 5174 &
node dev/e2e/play-backend.cjs
```

The E2E scripts need the `playwright` package and a Chromium build available.
Screenshots are written to `$OUT` (default: the OS temp folder).
