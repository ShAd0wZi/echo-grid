# Echo Grid 2.0 — Release Roadmap

- [x] Phase 1: Remove 46 unused template UI files and 41 dead dependencies; rebuild brand icons, dark error page, viewport safe-areas, and Workbox offline shell.
- [x] Phase 2: Pure deterministic Harmonic Flow engine (`echoGrid.ts`), compact base-5 replay codec (`replay.ts`), local persistence + cozy streaks (`storage.ts`), and unit/invariant tests.
- [x] Phase 3: Full-viewport gallery stage (portrait + landscape), exact gap-aware grid alignment, SVG kinetic path ribbons, directional intent vectors, 5 curated themes, Studio drawer, and Lab mutators.
- [x] Phase 4: Pentatonic Web Audio instrument engine (4 soundscapes + stereo delay echo + iOS `'interrupted'` recovery), 5× Replay Theater, spoiler-free Daily Share Cards, and URL Ghost Duel links.
- [x] Phase 5: Cheat-proof server-verified Daily Leaderboard (`createServerFn` + `dailyService.ts`), dynamic SSR OpenGraph previews for `/?r=...`, and verification QA.

Optional Lovable Cloud persistence upgrade: create a `daily_runs` table (`id text primary key, seed text not null, client_id text not null, handle text not null, score int not null, signals int not null, turns int not null, peak_flow int not null, moves text not null, created_at timestamptz default now()`) in Lovable Cloud so `dailyService.ts` automatically persists runs globally across Worker isolates.
