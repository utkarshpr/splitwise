# SplitIt — personal Splitwise-style PWA (free stack)

React + Vite + TypeScript + Tailwind, Supabase (Postgres/Auth/Realtime/Storage), Vercel Hobby.

## Setup
1. Supabase → SQL Editor → paste and run `supabase/schema.sql`.
2. Supabase → Authentication → Providers: enable **Anonymous sign-ins** (guest join via share link).
   For personal use also turn off **Confirm email** under Email provider.
3. `cp .env.example .env` and fill `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm install && npm run dev`
5. Deploy: push to Vercel, add the same two env vars. `vercel.json` handles SPA routing.

## How sharing works
Whoever creates a group is its **admin**. Group → Share sends `https://<your-app>/join/<code>`.
Anyone opening it sees the group name, enters a name (guest) or logs in, and joins.
Admin can remove members, reset the link (old one dies), or delete the group.

## Included
Groups, equal/exact/percent/shares splits, balances + simplified settle-up, INR default with
conversion for other currencies, receipt photo + OCR total, recurring expenses, charts,
CSV/PDF export, realtime sync, offline expense queue, installable PWA.
