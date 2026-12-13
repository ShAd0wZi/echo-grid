# Echo Grid — Harmonic Flow Puzzle

A calm, tactile puzzle where your own past moves ripple across the grid. Zero timers, forgiving Phase Shields, pentatonic Web Audio soundscapes, 5 curated themes, Lab mutators, 5× Replay Theater, offline PWA play, and cheat-proof Daily Challenges.

## Core Gameplay

- **Move or Pulse:** Swipe anywhere (live drag-threshold), tap an adjacent tile, or use Arrow/WASD keys. Tap your own tile (or press `Space`) to **Pulse** in place while your echoes advance.
- **Foresight:** The board always shows the active signal plus a faint preview of the next signal so you can sculpt intentional routes from turn 1.
- **Flow Multiplier (`×1`–`×8`):** Reach signals within their turn par to build Flow and pitch up the harmonic scale. Taking a safe detour simply resets Flow to `×1`.
- **Echo Graze & Resonance:** Weave adjacent to an echo or glide through the tile it just vacated to charge Resonance and refill **Phase Shields**.
- **Prism Clears:** Golden Prism signals dissolve your oldest active echo in a luminous chord wave.
- **Zero-Stress Safety:** Phase Shields absorb accidental bumps and clear the colliding echo; Rewind (`Z` / `Backspace`) steps back a turn; **Zen Mode** removes failure entirely.

## Modes & Customization

- **Flow:** Signature endless harmonic mode.
- **Daily:** Shared worldwide UTC signal stream, cozy streak tracker (1-day Grace Freeze), spoiler-free share card, verified Daily Leaderboard, and watchable/raceable top replays.
- **Zen:** Unlimited rewinds, gentle phasing, optional ambient pad.
- **Lab:** Customize `5×5` / `6×6` / `7×7`, **Wrap Grid (Torus)**, **Mirror Echoes**, **Twin Signals**, and **Purist** rules.
- **Studio:** 5 curated themes (_Obsidian Neon_, _Paper & Ink_, _Kyoto Matcha_, _Alto Dusk_, _Porcelain_) and 4 synthesized instruments (_Kalimba_, _Lo-Fi Rhodes_, _Glass Marimba_, _Midnight Synth_).

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

## Optional Global Persistence (Lovable Cloud / Supabase)

Daily submissions are verified server-side via `src/functions/daily.ts` and `src/server/dailyService.ts` using the pure `src/engine/echoGrid.ts` engine (`<0.2ms` deterministic replay anti-cheat). When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured in Lovable Secrets with a `daily_runs` table, verified runs persist globally across Worker isolates; otherwise, verified runs and deterministic Daily benchmarks operate seamlessly in Worker memory with local offline queueing.
