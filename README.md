# SplitIt — personal Splitwise-style PWA (free stack)

React + Vite + TypeScript + Tailwind + Motion, Supabase (Postgres/Auth/Realtime/Storage), Vercel Hobby.

## Setup
1. Supabase → SQL Editor → run `supabase/schema.sql`, **then** `supabase/v2.sql` (both are safe to re-run), then `supabase/join_picker.sql` `supabase/features.sql`, `supabase/safe_save.sql` `supabase/extras.sql` and then `supabase/speed.sql`.
2. Authentication → Sign In / Providers: enable **Allow new users to sign up**, **Anonymous sign-ins**, and turn off **Confirm email**.
   For password reset emails, add `https://<your-site>/reset` under Authentication → URL Configuration → Redirect URLs.
3. `cp .env.example .env` and fill `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm install && npm run dev`
5. Deploy: push to Vercel, add the same env vars. `vercel.json` handles SPA routing.

## Features
Groups · equal/exact/%/shares/**item-by-item** splits · balances + simplified settle-up · **UPI pay deep-links** ·
**WhatsApp reminders** · **edit expenses** + **activity feed** · comments & emoji reactions · admin / member roles
(make or remove admin) · **name-only friends** (merge with "This is me") · monthly **budget** ring & smart insights ·
group currency with live conversion · receipt OCR · recurring expenses · CSV/PDF/JSON export ·
**Splitwise CSV import** · **dark mode** · **Face ID / fingerprint app lock** · offline queue · "Add expense" home-screen shortcut.

## Quick add
Type `dinner 1200 with Rahul and Priya, I paid` at the top of *New expense* — amount, category, people and payer are filled in.

## Background push notifications (optional)
In-app alerts work once you tap *Settings → Enable notifications*. For alerts when the app is closed:
1. `npx web-push generate-vapid-keys`
2. Put the public key in `.env` / Vercel as `VITE_VAPID_PUBLIC_KEY`.
3. `supabase functions deploy notify --no-verify-jwt` and
   `supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:you@example.com`
4. Supabase → Database → Webhooks → create a webhook on table `activity`, event **Insert**, calling the `notify` function.
iPhone: push works only after "Add to Home Screen".

## Design
Five switchable themes (palette button, top right of every main screen, or Settings → Appearance): **Apple** (default, flat & minimal),
**Pixel** (8-bit arcade, pixel icons and numerals), **Sunset**, **Ocean** and **Neon** — each with its own font, colours, corner style
and light/dark mode. Icons are Lucide, switching to pixel-art icons in the Pixel theme.

## Visual preview without Supabase
`npx vite --config vite.demo.config.ts --port 5174` runs the UI against an in-memory demo backend (`src/demo/fake.ts`).

## iPhone app (Xcode)
1. Put your Supabase values and `VITE_SITE_URL` in `.env`.
2. `npm run ios` (rebuild and copy the web app into the Xcode project; repeat after every change).
3. `open ios/App/App.xcodeproj`, choose your team under Signing & Capabilities, pick your iPhone and press Run.

With a free Apple ID the app stops opening after 7 days until you run it from Xcode again.
Not available inside the app: app lock, notifications, CSV/backup download and PDF printing. Use the website for those.
