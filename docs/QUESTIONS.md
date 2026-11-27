# Writing ORBIA questions

The pool lives in [`content/questions.ts`](../content/questions.ts). It is the
single source of truth for the database migration, local mode and the tests.

## Rules for every question

1. **One numerical answer.** It must not be a range, an "about" or an estimate.
2. **Verifiable.** Name a primary or authoritative source in `source`.
3. **Stable.** Avoid fast-changing figures, or pin them with `reference` (for example `'2025'`) and say so in the text ("…as of January 2025").
4. **Unambiguous units.** State them in the text *and* in `unit`. Say "rounded" when the true value has decimals you don't want to require.
5. **No trick wording.** For negative answers, the text explains the sign convention (for example "Use a negative number for BC").
6. **Natural English.** Write it as you would ask a friend, and end it with `?` (or `)` after a clarifying note).

## Scales

`error = |guess − answer| / scale`. With v1, ≤ 5 % is purple, ≤ 15 % red and ≤ 40 % green.

| Kind of answer | Set `scale` to | Effect |
| --- | --- | --- |
| Most quantities | *(omit)* | Relative error |
| Modern years (1800+) | `40` (`MODERN`) | ±2 y purple, ±6 y red, ±16 y green |
| Early modern / medieval / ancient years | `60` / `100` / `150` | Wider tolerance for older dates |
| Answers 1–4 | `4` (`TINY`) | Off by one is green, not gray |
| Precise decimals (9.58 s, 2.54 cm) | a hand-picked value | Keeps the tolerance meaningful |

A zero answer **must** have a scale (the database enforces this).

## Workflow

```bash
# 1. edit content/questions.ts (new ids continue the category sequence, e.g. geo-078)
npm run test -- questions      # validates ids, fields, uniqueness, self-bullseye
npm run seed:generate          # rewrites supabase/migrations/…_question_pool.sql
# 2. apply to production: copy the generated SQL into a new timestamped migration
#    (or run it in the SQL editor). It is an idempotent upsert.
supabase db push
```

- **Ids are permanent.** Never reuse an id for a different fact, because past attempts reference it.
- **Retire** a question with `active: false`. Do not delete it.
- Fixing a typo or a source in place is fine. If the **answer** changes, add a new question with a new id and retire the old one, so that historical results stay consistent.
- Geography should stay the largest category. The daily selector uses the least-recently-used question per category, so a bigger pool means fewer repeats.
