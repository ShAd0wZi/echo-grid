# Echo Grid: Living Ghosts

**A harmonic-flow survival puzzle where neon hunter ghosts learn how you move.**

Echo Grid turns every run into a duel with your own habits. Weave through the grid, build harmonic flow, and outmaneuver deterministic hunters that study your routes and telegraph their next moves. Your playstyle also shapes the Ghost Squad other players can challenge.

## What you can do

- **Master the grid:** Play Easy, Medium, or Hard runs, take on the Daily challenge, or experiment with custom rules in the Lab.
- **Outthink living hunters:** Stalkers, Predictors, Interceptors, and Herders adapt to movement patterns and coordinate to pressure your escape routes. Their moves are committed and telegraphed, so a loss is readable and replays are deterministic.
- **Explore your playstyle:** Create a player profile with a handle, sigil, and aura; review your movement heatmap, archetype, and coaching insights.
- **Challenge other players:** Share your Ghost Brain for asynchronous Rival runs, keep track of Ghost Defense results, and compete on the online leaderboards.
- **Play across devices:** The responsive web app is built for desktop and mobile browsers, with a Capacitor Android build.

Online profiles, rival challenges, and leaderboards require a Supabase project. Local development and the game itself can be run separately from the hosted backend.

## Run locally

Requirements: [Bun](https://bun.sh/) or Node.js 20.19+ / 22+.

```sh
git clone https://github.com/ShAd0wZi/echo-grid.git
cd echo-grid
bun install
bun --bun run dev
```

Vite prints the local development URL when the server starts.

## Configure online features

1. Create a project at [supabase.com](https://supabase.com).
2. Run [`docs/supabase-schema.sql`](docs/supabase-schema.sql) in the Supabase SQL Editor.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. For server-side replay verification, configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Never expose the service-role key in browser code or commit real credentials.

## Common commands

```sh
bun --bun run test         # Run the test suite
bun --bun run build        # Build the web app
bun --bun run build:mobile # Build the mobile app bundle
bun --bun run bench:bots   # Run the headless bot balance benchmark (200 runs/bot)
bun --bun run lint         # Check code style and common errors
```

## Tech stack

React, TypeScript, TanStack Start, Vite, and Supabase for online services. The Android app uses Capacitor.
