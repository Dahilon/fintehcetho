# TryPeso waitlist

The production waitlist for TryPeso, a multi-country African payments product.
It includes localized database-backed rewards, referral attribution, queue
gamification, rate limiting, Turnstile protection, fraud signals, and a
pending-only reward ledger.

## Local development

Copy `.env.example` to `.env.local` and provide the server-only Supabase and
Turnstile values. Never expose a Supabase secret/service-role key through a
`NEXT_PUBLIC_` variable.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Required checks

```bash
npm run lint
npm run build
npx supabase db lint --linked
```

## Database changes

The linked Supabase project is the source of truth for reward amounts and
currencies. Schema changes belong in `supabase/migrations`; review them before
applying:

```bash
npx supabase migration list --linked
npx supabase db push --linked
```

Reward policy edits propagate to eligible pending members and their estimated
ledger entries. Rewards are never represented as earned cash before launch
verification.

## Production

The Vercel project is deployed with:

```bash
npx vercel --prod
```

Configure every variable from `.env.example` in Vercel before deployment. The
custom domain must also appear in `TURNSTILE_ALLOWED_HOSTNAMES`.
