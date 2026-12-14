# Echo Grid — Release Roadmap

## v1 (Completed)
- [x] Phase 1: Clean gallery UI, brand icons, dark error page, viewport safe-areas, and Workbox offline shell.
- [x] Phase 2: Pure deterministic Harmonic Flow engine (`echoGrid.ts`), base-5 replay codec (`replay.ts`), local persistence, and unit/invariant tests.
- [x] Phase 3: Full-viewport stage (portrait + landscape), SVG kinetic path ribbons, directional intent vectors, 5 curated themes, Studio drawer, and Lab mutators.
- [x] Phase 4: Pentatonic Web Audio instrument engine (4 soundscapes + stereo delay echo + iOS `'interrupted'` recovery), 5× Replay Theater, Share Cards, and Ghost Duel links.
- [x] Phase 5: Server-verified Daily leaderboard, dynamic SSR OpenGraph previews, and signed Android APK CI workflow.

## v2 — Living Ghosts, Profiles & Online Rivals (Completed)
- [x] Phase 1: Pure deterministic **Player Brain** (`src/engine/playerModel.ts`) — 6×6 heatmap, orbit bias, 5×5 Markov transitions, 4×5 threat-dodge reflex matrix, death taxonomy, Archetype classifier, Ghost Level, and post-run AI Coach insights.
- [x] Phase 2: **Living Hunter Ghost AI & Adaptive Director** (`src/engine/ghostAI.ts`, `src/engine/director.ts`) — coordinated Stalker, Predictor, Interceptor, and Herder roles with committed telegraphed intent, Adaptation Meter, habit-aware Signals & Monoliths, and Rival Playstyle Squad mapping.
- [x] Phase 3: **100% Real Standalone Supabase Backend** (`docs/supabase-schema.sql`, `src/engine/supabaseClient.ts`, `src/server/onlineService.ts`, `src/functions/online.ts`, `src/functions/online.mobile.ts`) — zero mock bots (`Aria`/`Kairo`/`Sora` removed), cross-platform Web (iOS/Android/Desktop) + Capacitor APK parity, and deterministic replay anti-cheat.
- [x] Phase 4: **First-Launch Profile Studio, Profile Brain Viewer & Online Arena** (`AvatarSigil.tsx`, `ProfileSetupModal.tsx`, `ProfileModal.tsx`, `OnlineHubModal.tsx`, `/?rival=<handle>` deep links & OpenGraph cards).
- [x] Phase 5: Automated 4-bot learning proof tests (`playerModel.test.ts`), Hunter AI & Rival determinism tests (`ghostAI.test.ts`), zero-mock backend tests (`dailyService.test.ts`), and v2 UI tests (`echo-ui.test.tsx`).
