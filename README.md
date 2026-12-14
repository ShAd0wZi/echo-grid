# Echo Grid v2 — Living Ghosts & Online Rivals

A tactile, no-timer harmonic puzzle where **living hunter ghosts learn how you play and actively coordinate to stop you** — and every player builds an online **Ghost Brain** that friends can challenge across **iOS, Android, and Desktop** from one shared link.

## What's New in v2

- **Silent Learning Ghosts across Every Level (`Easy`, `Medium`, `Hard`, `Daily`, `Lab`, and `Rival`):**
  - Every ghost silently studies your movement habits, orbit patterns, favored lanes, and dodge reflexes in the background and dynamically tunes pressure to match your pace — with no separate Adaptive mode or noisy meters.
  - **Stalkers** detect your clockwise/counter-clockwise orbit loop and cut across the chord to intercept you.
  - **Predictors** run your learned Markov transition & threat-dodge reflex model to block your instinctive next move.
  - **Interceptors** guard active signals along your favored approach axis and telegraph 2-step surges.
  - **Herders** flank opposite sibling ghosts to squeeze your escape lanes without clumping.
  - **Adaptive Monoliths** materialize on your highest-traffic tiles while keeping the board connected.
  - Every ghost commits and telegraphs its exact next tile before you move — zero blind RNG deaths, 100% deterministic replays.
- **First-Launch Profile Creator & Player Profile:** Claim a unique `@handle`, pick a geometric Sigil + OKLCH Aura, view your evolving Playstyle Archetype, 6-axis DNA bars, 6×6 movement heatmap, blind-spot analysis, and sync your profile across iOS/Android/Desktop with an 8-character **Sync Code**.
- **Online Rival Ghost Challenges (`/?rival=<handle>`):** Tap any real player in the **Online Arena** (or open their share link) to fight a Ghost Squad shaped by their actual playstyle, track offline Ghost Defense W–L records, and climb verified human-only **Global** & **Daily** leaderboards (zero mock bots).

## Standalone Supabase Setup (3 Steps)

Echo Grid v2 uses a standalone **Supabase** backend (no Lovable Cloud required) that works identically across Web (iOS Safari, Android Chrome, Desktop PWA) and the Capacitor Android APK:

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor**, paste the full contents of [`docs/supabase-schema.sql`](docs/supabase-schema.sql), and click **Run**.
3. Copy `.env.example` to `.env.local` (and add the same variables to your hosting provider / GitHub Actions secrets for APK builds):
   - `VITE_SUPABASE_URL` — your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` — your Supabase Publishable / Anon Key
   - *(Optional server-side)* `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY`

## Development

```sh
bun install
bun --bun run dev
bun --bun run test
bun --bun run build
bun --bun run build:mobile
```

*(Note: Vite 8 / Rolldown requires **Node 20.19+ / Node 22+** or **Bun**.)*
