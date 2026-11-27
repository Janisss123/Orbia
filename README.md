# ORBIA

**How close can you get?**

ORBIA is a daily pixel-art estimation game. Every day, players worldwide get the
same seven numerical questions. Each answer fires an arrow from a hooded archer
at the ORBIA target. The closer the estimate, the closer the arrow lands to the gold.

| Result | Colour | Points | Rule (scoring v2, current) |
| --- | --- | --- | --- |
| **BULLSEYE** | Gold | 1,000 | Exactly the correct answer |
| **EXTREMELY CLOSE** | Purple | 750 | Normalised error ≤ 10 % |
| **CLOSE** | Red | 500 | > 10 % and ≤ 30 % |
| **FAR AWAY** | Green | 250 | > 30 % and ≤ 75 % |
| **COMPLETELY WRONG** | Gray | 0 | > 75 %. The arrow misses the target |

Challenges published before v2 keep the launch thresholds (v1: 5 / 15 / 40 %).

Maximum daily score: **7,000**.

## Features

- **Daily mode**: 7 questions, the same set for every player on each UTC date, with a reset at 00:00 UTC. One scored attempt per question. Progress is saved after every shot and survives reloads.
- **Archery engine** (Phaser 3): the bow draws while the server scores your answer, holds a moment of anticipation, then releases. The arrow follows an arced flight, rotating along its path with a trail. Each category has its own impact effect, and the bullseye gets a gold burst, glow, flash and screen shake. Hits stay embedded in the target. Shots can be skipped (tap, Space, Enter or Esc), a "fast arrows" mode is available, and reduced-motion preferences are respected.
- **All pixel art is original and generated in code** (`src/art/`): the target, archer, bow, arrows, clouds, birds, scenery, particles, the share card and the social preview image.
- **Server-authoritative scoring**: answers are scored in a Supabase Edge Function using the shared, versioned scoring module, and stored atomically by a Postgres function. Row-level security keeps the question pool and answer keys private.
- **Guests play instantly** through Supabase anonymous sign-in. A guest can later be upgraded to an email or OAuth account and keeps every result.
- **Results**: an animated score, real rank and percentile (shown only when enough players have finished), a breakdown by category, a large target with all seven shots, and an answer recap.
- **Sharing**: a downloadable 1080×1350 PNG card, native share when the browser supports it, and copy-text fallback. The card never shows the answers.
- **Leaderboard**: today and yesterday, verified completed runs only, with stable tie-breaking. Guests appear anonymously.
- **Profile**: current and longest UTC streak, completed challenges, total and best scores, bullseyes, average points per shot, hit rate, accuracy distribution, 30-day history, and a moderated display name.
- **Freeplay**: shown as *Coming soon*. It has no route.
- **Local mode**: if no Supabase project is configured, the same game service runs in the browser with on-device storage. It is clearly labelled and has no global leaderboard. Backend builds compile this mode out.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173 — LOCAL MODE (no backend needed)
npm test             # 91 tests: scoring, selection, streaks, ranking, service flow,
                     # landing geometry, formatting, and the SQL migrations + RLS on PGlite
npm run build        # type-check + production build + bundle safety check
```

To connect a real backend, copy `.env.example` to `.env.local` and set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Full instructions are in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Stack

React 18 · TypeScript · Vite 6 · Phaser 3 (lazy-loaded) · Tailwind CSS 3 ·
Supabase (Postgres, Auth, Edge Functions) · Vitest · PGlite (in-process
Postgres for database tests) · Vercel-ready static hosting.

## Project layout

```
content/questions.ts                 curated question pool (source of truth)
supabase/
  functions/_shared/core/            pure game logic shared by server & client
    scoring.ts  dates.ts  selection.ts  streak.ts  ranking.ts  names.ts
    service.ts  (GameService + Repo contract)   memoryRepo.ts (reference repo)
  functions/_shared/supabaseRepo.ts  Postgres/PostgREST repository
  functions/orbia-api/index.ts       the only writer of game data
  migrations/                        schema, RLS, atomic record_answer, question pool
src/
  art/        procedural pixel art (palette, sprites, composites)
  game/       Phaser scene, landing geometry, flight path
  audio/      WebAudio-synthesised sound effects
  api/        Supabase client API + local-mode adapter
  auth/       session/guest/account provider
  pages/      Home, Play, Results, Leaderboard, Profile, HowToPlay
  share/      share card renderer
tests/        Vitest suites
docs/         deployment, architecture, question authoring
dev/          dev-only previews (art, game harness, OG image generator)
```

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Supabase setup, migrations, auth, Edge Function, scheduled publishing, Vercel, connecting the existing ORBIA domain, HTTPS
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): scoring algorithm, daily selection, UTC rules, percentile formula, security model
- [docs/QUESTIONS.md](docs/QUESTIONS.md): how to add and verify questions
