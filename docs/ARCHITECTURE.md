# ORBIA architecture

## Layers

```
 Browser (React + Phaser)                 Supabase
 ─────────────────────────                ─────────────────────────────────────
 pages/ ── api/supabaseApi ──HTTPS──▶  Edge Function orbia-api (Deno)
   │          (user JWT)                   │  GameService  ◀── shared core/ (pure TS)
   │                                       │  SupabaseRepo ──▶ Postgres
 game/ArcheryGame (Phaser, lazy)           │                    ├─ record_answer()  (atomic)
 art/ (procedural pixel art)               │                    ├─ count_scores()
                                           ▼                    └─ RLS on every table
```

`supabase/functions/_shared/core/` holds pure, dependency-free TypeScript. It is
imported by the Edge Function, by the browser (types, formatting, landing
geometry, local mode) and by the tests, so scoring and game rules exist in **one
place**. The browser never scores anything for real. It only animates results the
server returned.

## Scoring algorithm (`core/scoring.ts`)

```
scale  = question.scale ?? |answer|      (falls back to 1, so it never divides by zero)
error  = |guess − answer| / scale
exact  = |guess − answer| ≤ 1e-9·max(1,|answer|)   (only absorbs float noise)
```

| Result | `v1` (launch) | `v2` (current) | Points |
| --- | --- | --- | --- |
| BULLSEYE | exact | exact | 1000 |
| EXTREMELY CLOSE | error ≤ 0.05 | error ≤ 0.10 | 750 |
| CLOSE | ≤ 0.15 | ≤ 0.30 | 500 |
| FAR AWAY | ≤ 0.40 | ≤ 0.75 | 250 |
| COMPLETELY WRONG | otherwise | otherwise | 0 |

All bounds are inclusive. v2 is more forgiving because the questions became much
harder (see QUESTIONS.md). `CURRENT_SCORING_VERSION` is stamped on every newly
published challenge. A challenge published under v1, and every attempt and answer
on it, keeps v1 forever. Nothing is ever rescored.

- **Fair across scales.** By default the error is relative, so 52 vs 54 countries and 8,500 vs 8,849 m are judged the same way.
- **Question-specific scales** cover cases where relative error is unfair:
  - **Years** use an absolute scale. Under v2 these are 25 (after 1800), 40 (1500–1799), 60 (1000–1499) and 100 (before 1000), so 1863 vs 1870 is *close* and 1863 vs 1900 is a miss. Without the scale, both would be under 2 % and count as near-perfect. Year questions from the v1 era kept their v1 scales and were retired; their v2 versions use new ids.
  - **Tiny counts** (answers of 1–4) use `scale: 4`, so being off by one is *far away* rather than *completely wrong*.
  - **Precise measurements** such as 9.58 s or 2.54 cm have their own scales.
- **Negative numbers and BC years** work naturally (Caesar: −44). **Zero answers** must declare a scale (enforced by a database constraint).
- **Versioning.** Each daily challenge stores the `scoring_version` it was published with. Attempts and answers store the version they were scored with. Thresholds can only change by adding a new version, which affects future challenges only.
- **Determinism.** It is a pure function, and the same inputs always produce the same output (tested).
- **Input parsing** (`parseAnswerInput`) accepts `8,849`, `1 000 000`, `3,5`, `−273.15` and `+12`, and rejects anything else. The UI shows exactly which number will be fired before you submit.

## Arrow placement (`src/game/landing.ts`)

The target's rings (in units of the scoring radius) are gold 0–0.20, purple to
0.45, red to 0.70, green to 1.00, plus a straw rim to 1.10. Each category lands in
a padded band strictly inside its ring, and **the radius grows monotonically with
the error**, so a less accurate answer can never appear closer. Misses land
1.22–1.58 R out, on the archer's side, so they never seem to cross the face. The
angle is deterministic (a date+question hash plus a golden-angle spread by
question index), so the arrows on the results page, the share card and a resumed
session sit exactly where the game put them.

## Cinematic shot (`src/game/ArcheryGame.ts`, `PovRig.ts`)

Every answer plays a 2D pixel-art sequence driven by an explicit state machine
(`CinePhase`):

| Phase | What happens | ≈ ms |
| --- | --- | --- |
| `zoom` | Camera pushes in on the archer, who raises and starts drawing the bow | 480 |
| `aim` | Cut to first person: parallax range, foreground bow, hands, string drawn to full tension while the server scores the answer | 600 + network |
| `release` | Breath-hold tremble and dim, then the string snaps and vibrates, with camera recoil and speed lines | 260 |
| `follow` | **Arrow-cam** (`FlightRig.ts`): a pinhole camera rides just behind and above the arrow through a projected 2D world. The ground stripes, lane, fence posts, trees, hay bales and bunting all scale by 1/depth and stream past, and the target grows. The arrow stays large and in the centre. It carries a result-coloured trail of glow, light ribbons, pooled flake and streak particles and gold sparkles: richest for Bullseye, none for a miss. The camera path (`flightCamPath`) starts on the aim framing and ends exactly on the impact framing | 2400 |
| `impact` | Hard cut to the real target, zoomed and clamped with `impactFraming()`, so the arrow lands at the same screen point. Hit-stop, flash tinted with the result colour, burst, shockwave and shake, with Bullseye strongest. Misses drift the camera after the arrow | 520–950 |
| `return` | The camera glides back to the full range while the result panel appears | 560 |

The result is revealed about 4.3–4.8 s after Fire (measured in the browser), of which about 2.4 s is spent riding with the arrow. Skip
(tap, Space, Enter or Esc) runs the rest at 16× speed. Fast mode and
`prefers-reduced-motion` use the short third-person shot (about 0.9 s). The
landing position always comes from `landingFor()`: animation never changes
where an arrow lands, and `tests/cinematic.test.ts` checks that the flight starts on the aim
framing, ends on the impact framing, moves forward monotonically, and lands every
arrow on its scored spot. If the request fails
mid-aim, the sequence backs out to `idle` and the input unlocks.

## Daily selection (`core/selection.ts`)

- Category weights per 20 slots are geography 7, general 4, history 2, science 2, nature 2, sports 1, business 1 and entertainment 1, which is exactly the target mix of 35/20/10/10/10/5/5/5 %.
- The 20-slot cycle is spread evenly with smooth weighted round-robin. Day *n* uses slots `7n … 7n+6 (mod 20)`. Since 7 and 20 are coprime, **every 20 consecutive days hit the distribution exactly**, and each day has 2–3 geography questions plus at least 4 distinct categories.
- Within a slot, the **least recently used** question wins (never-used first), and ties are broken by a date-seeded hash. Each day is ordered by difficulty.
- The set is created once and stored. A trigger makes `daily_challenges` immutable. A scheduled job pre-publishes today and tomorrow, and the first request is a fallback.

## Daily rules and UTC

- Every date is a UTC `YYYY-MM-DD`, and the reset is at 00:00 UTC.
- One attempt per player per date (`unique (user_id, challenge_date)`), one answer per question index (primary key), and answers are accepted strictly in order.
- **Midnight.** A run *started* before 00:00 UTC can be finished until **01:00 UTC** (`GRACE_MINUTES = 60`), and still counts for its own date. New runs always target the current date. A stale tab that submits for a closed date gets `challenge_closed` and is offered the new challenge.
- **Streaks.** Only 7/7 completions count. Consecutive UTC dates add +1, the same date adds nothing, and any gap restarts at 1. The displayed streak drops to 0 once a whole UTC day is missed. The rule is implemented in TypeScript (`core/streak.ts`) and in SQL (`record_answer`), and a test checks they agree.

## Global comparison

Only **completed** attempts for the **same date** are used.

- **Rank** uses standard competition ranking: `1 + (number of strictly higher scores)`. Tied players share a rank.
- **Outperformed** is the number of other players with a *strictly lower* score. Ties never count as beaten.
- **Percentile** is `floor(100 × outperformed / (players − 1))`, which is never rounded up. It is shown only when at least **5 other** players have finished. Otherwise the UI says *"Not enough players yet"*.
- **Leaderboard order** is score descending, then earliest completion, then user id. The order is stable and deterministic.

## Security model

| Threat | Mitigation |
| --- | --- |
| Forged scores | The client sends only `{date, index, answer}`. The Edge Function scores with the stored question, and the DB checks that the `(result, points)` pair is valid and that the total is between 0 and 7000 |
| Replaying or double-submitting | `record_answer` locks the attempt row (`FOR UPDATE`). A duplicate index returns the stored answer unchanged, and an out-of-order index is rejected. Client retries are therefore safe |
| Reading answers early | `questions` and `daily_challenges` have RLS enabled with **no** client policies, and grants are revoked. The API returns only the *next* question's public fields. Backend builds contain no question data (enforced at build time) |
| Editing someone else's data | RLS lets players read only their own rows. All writes go through the service role in the Edge Function, and clients have no insert/update/delete grants |
| Leaderboard spam | Guests need a Supabase anonymous session (rate-limited per IP by Supabase Auth). There is one attempt per user per day, submissions are limited to 30/min per user and name changes to 5/hour |
| Abusive names | ASCII whitelist, 3–16 characters, leetspeak-normalised block and reserved lists, case-insensitive uniqueness. Guests are shown as `Guest XXXX` (a hash, not the user id) |
| Secrets | Only the anon key ships to the browser. The service-role key lives in the function environment |

The database tests (`tests/database.test.ts`) run the real migrations in PGlite
with a Supabase-like auth shim. They verify atomicity, idempotency, constraints,
immutability, streak parity and RLS from the `anon`, `authenticated` and
`service_role` roles.

## Performance

- Phaser (~340 KB gzip) and each page are lazy-loaded. The homepage hero is a small canvas animation that reuses the same sprite code without Phaser.
- One Phaser instance per play session. It is created in an effect keyed on the challenge date and destroyed on unmount (StrictMode-safe), so repeated games and route changes never stack instances.
- Sprites are generated once per texture key. Hero animation pauses when off-screen (IntersectionObserver).
- Leaderboard responses for anonymous callers are cacheable (`s-maxage=30`). The question pool is cached in the function isolate for 5 minutes.
- Reduced-motion: shorter shots, no shake or flash, fewer particles, static hero.
