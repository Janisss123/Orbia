# Deploying ORBIA

The new ORBIA has two parts, and both are deployed separately from the existing Lovable site:

1. **Supabase project**: Postgres, Auth, and the `orbia-api` Edge Function.
2. **Static frontend**: the Vite build. These steps use Vercel, but any static host with SPA rewrites works.

> The live Lovable website and its DNS are **not touched** by anything in this
> repository. Keep the old site online until the new deployment has been tested
> and approved, then follow [Connecting the ORBIA domain](#6-connecting-the-existing-orbia-domain).

---

## 1. Create the Supabase project

1. Create a new project at <https://supabase.com/dashboard>. Choose a region close to most players.
2. Install the CLI (`npm i -g supabase` or `brew install supabase/tap/supabase`), then:

```bash
supabase login
supabase link --project-ref <your-project-ref>
```

### Apply the database migrations

```bash
supabase db push
```

This applies, in order:

| Migration | Contents |
| --- | --- |
| `20261127000000_orbia_schema.sql` | Tables, constraints, the immutability trigger for published challenges, the atomic `record_answer` function, `count_scores`, `hit_rate_limit`, the leaderboard view, row-level security and grants |
| `20261127000100_question_pool.sql` | The curated question pool (generated from `content/questions.ts`) |

To change questions later, edit `content/questions.ts`, run `npm run seed:generate`,
then either re-run that migration's SQL in the SQL editor or copy it into a new
timestamped migration and run `supabase db push`. See [QUESTIONS.md](QUESTIONS.md).

## 2. Configure authentication

Go to Dashboard → **Authentication** and set the following:

| Setting | Value |
| --- | --- |
| **Sign In / Providers → Anonymous sign-ins** | **Enabled** (required, so guests can play instantly) |
| **Sign In / Providers → Email** | Enabled, with "Confirm email" on |
| **Manual linking** (Auth → Settings) | Enabled (lets a guest attach Google/GitHub/… to the same account) |
| **URL Configuration → Site URL** | `https://<your-domain>` (use the Vercel URL until the domain moves) |
| **URL Configuration → Redirect URLs** | `https://<your-domain>/profile`, `https://<vercel-preview-domain>/profile`, `http://localhost:5173/profile` |
| **Rate limits → Anonymous users** | The default 30/hour per IP is fine. Raise it if many players share a NAT |
| **Attack protection** | Turn on CAPTCHA (Turnstile or hCaptcha) for sign-ups if you see abuse |

**OAuth (optional):** enable a provider (Google, GitHub, Discord, …) under
Providers, paste its client ID and secret, then list it in `VITE_AUTH_PROVIDERS`.

**How guest upgrade works:** a guest is a real (anonymous) Supabase user. *Save
progress* calls `updateUser({ email })`. Once the email is confirmed, the same user
id becomes a permanent account, so every attempt, streak and stat carries over.
OAuth uses `linkIdentity`. *Sign in to an existing account* switches users. That
guest's results stay with the guest account and are not merged, because merging
two players' histories for the same day would be ambiguous.

## 3. Deploy the Edge Function

```bash
supabase functions deploy orbia-api
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically. The
service-role key only exists inside the function and is **never** sent to the browser.

Optional secrets:

```bash
# Restrict CORS to your site (comma-separated). Default: any origin (requests use bearer tokens, not cookies).
supabase secrets set ORBIA_ALLOWED_ORIGINS=https://orbia.example.com,https://www.orbia.example.com
# Shared secret for the scheduled publish job (any long random string)
supabase secrets set ORBIA_CRON_SECRET=$(openssl rand -hex 32)
```

JWT verification stays **on** for this function (see `supabase/config.toml`). The
browser calls it with the user's access token, or with the anon key for the public leaderboard.

## 4. Pre-publish daily challenges (recommended)

A challenge is created and frozen the first time anyone requests that UTC date,
so the game works without a scheduler. Pre-publishing guarantees the set exists
before midnight. Pick **one** of these options.

**A. GitHub Actions**, already included in `.github/workflows/publish-daily.yml`:
add the repository secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
`ORBIA_CRON_SECRET`, then set the repository variable `ORBIA_PUBLISH_ENABLED=true`.
It runs every day at 22:37 UTC and publishes today's and tomorrow's challenges.

**B. Supabase pg_cron + pg_net.** Enable both extensions, then run in the SQL editor:

```sql
select cron.schedule('orbia-publish', '37 22 * * *', $$
  select net.http_post(
    url     := 'https://<project-ref>.supabase.co/functions/v1/orbia-api',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <anon-key>',
      'x-orbia-cron-secret', '<ORBIA_CRON_SECRET>'),
    body    := '{"action":"publish"}'::jsonb);
$$);
```

Published challenges are immutable: a database trigger rejects every `UPDATE` and `DELETE`.

## 5. Deploy the frontend to Vercel

1. Import the GitHub repository in Vercel. It detects Vite, and `vercel.json` already defines the build, SPA rewrites, cache and security headers.
2. Add these **Environment Variables** for Production and Preview:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | the project's **anon** (public) key |
| `VITE_AUTH_PROVIDERS` | e.g. `google,github` (optional) |
| `VITE_SITE_URL` | e.g. `orbia.example.com`, printed on share cards (optional) |

3. Deploy. `npm run build` type-checks the code, then runs `scripts/check-bundle.mjs`, which **fails the build** if question text or answers would end up in the browser bundle.

**Other hosts** (Netlify, Cloudflare Pages, Render, S3 + CloudFront): use build
command `npm run build` and output directory `dist`, add a rewrite of every
unknown path to `/index.html`, and copy the headers from `vercel.json`.

**Content-Security-Policy:** if you use a custom Supabase domain, add it to
`connect-src` in `vercel.json`.

### Pre-launch checklist

- [ ] Play a full run as a guest on desktop and on a phone, reload mid-run, and confirm it resumes
- [ ] Upgrade the guest with an email, confirm, and check the history is still there
- [ ] Check the leaderboard and percentile with a few test accounts (a percentile appears once 6 players have finished)
- [ ] Download and share a result card
- [ ] Confirm `/freeplay` redirects to the home page
- [ ] Check that answers are not visible in the network tab before submitting

## 6. Connecting the existing ORBIA domain

The domain currently points at the Lovable site. Moving it is a DNS change that
you make when you are ready. Nothing in this repository changes DNS.

1. **Test first** on the Vercel URL (`orbia-xyz.vercel.app`) until it is approved.
2. In Vercel, go to **Project → Settings → Domains → Add** and enter `orbia.example.com` (and `www.orbia.example.com` if you use it). Vercel shows the exact records it needs:
   - apex domain: an `A` record to `76.76.21.21` (or the value Vercel shows)
   - `www` / subdomain: a `CNAME` to `cname.vercel-dns.com`
   - possibly a `TXT` record to verify ownership while the domain is still in use elsewhere
3. Lower the TTL of the existing records (for example to 300 s) a day ahead, so the switch and any rollback propagate quickly.
4. At your DNS provider (or registrar), replace the records that currently point to Lovable with the ones Vercel shows. If the domain was bought through Lovable, either transfer it out first or update the records in Lovable's domain settings.
5. Vercel issues **HTTPS** certificates (Let's Encrypt) automatically once DNS resolves, usually within minutes. HTTP redirects to HTTPS, and `vercel.json` sends HSTS.
6. Update Supabase **Site URL** and **Redirect URLs** to the final domain, set `VITE_SITE_URL`, set `ORBIA_ALLOWED_ORIGINS`, and redeploy.
7. **Rollback:** put the old DNS records back. With a low TTL the Lovable site returns within minutes. Leave the Lovable project untouched until the new site has run cleanly for a while.

## 7. Local development against Supabase

```bash
supabase start                      # local stack (Docker)
supabase db reset                   # applies migrations
supabase functions serve orbia-api  # http://localhost:54321/functions/v1/orbia-api
# .env.local
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=<anon key printed by `supabase start`>
npm run dev
```

Without these variables, `npm run dev` runs in **local mode**, which needs no backend.

## Temporary preview (no domain, no backend)

`npm run build:preview` produces `dist-preview/orbia.html` (an HTML fragment)
plus `dist-preview/assets/`. That build runs in local mode, uses relative asset
URLs and in-memory routing, so it can be hosted under any sub-path (e.g. as a
claude.ai page) without touching your domain. Progress is stored on the device
and there is no global leaderboard.
