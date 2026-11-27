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

## Difficulty

ORBIA questions should be **hard to know but possible to estimate**. A good
question makes a player reason ("a bridge span… more than a kilometre, less than
three?"). Avoid anything most players know outright: famous dates, school facts,
counts like "states in the USA", and plain arithmetic.

`error = |guess − answer| / scale`. With v2, ≤ 10 % is purple, ≤ 30 % red and ≤ 75 % green.

| Kind of answer | Set `scale` to | Effect (v2) |
| --- | --- | --- |
| Most quantities | *(omit)* | Relative error |
| Years after 1800 | `25` (`Y25`) | ±2.5 y purple, ±7.5 y red, ±19 y green |
| 1500–1799 / 1000–1499 / before 1000 | `40` / `60` / `100` (`Y40`/`Y60`/`Y100`) | Wider for older dates |
| Answers 1–4 | `4` (`TINY`) | Off by one is red, not gray |
| Precise decimals (10.49 s) | a hand-picked value | Keeps the tolerance meaningful |

A zero answer **must** have a scale (the database enforces this).

## Workflow

```bash
# 1. edit content/questions.ts (new ids continue the category sequence, e.g. geo-078)
npm run test -- questions      # validates ids, fields, uniqueness, self-bullseye
npm run seed:generate -- 2027XXXXXXXXXX_question_pool_vN.sql   # writes a NEW migration
# 2. apply to production: copy the generated SQL into a new timestamped migration
#    (or run it in the SQL editor). It is an idempotent upsert.
supabase db push
```

- **Ids are permanent.** Never reuse an id for a different fact, because past attempts reference it.
- **Changing a question's scale or answer means a new id**: retire the old one (add it to `RETIRED`) and add the new one, so published challenges keep scoring exactly as they did.
- **Retire** a question with `active: false`. Do not delete it.
- Fixing a typo or a source in place is fine. If the **answer** changes, add a new question with a new id and retire the old one, so that historical results stay consistent.
- Geography should stay the largest category. The daily selector uses the least-recently-used question per category, so a bigger pool means fewer repeats.
