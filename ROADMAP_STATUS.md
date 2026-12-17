# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 1 — Make Gems Matter (Near-Miss Pot + Playtest Telemetry)** |
| **Phase Gate Status** | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`; Phase 1 Round 2 QA passed, ready to unlock Phase 2)* |
| **Rules Version** | `RULES_VERSION = 2` (`src/engine/echoGrid.ts`) |
| **Determinism Status** | **PASS (Core Engine Pure)** — 0 `Math.random()` / 0 DOM globals in core simulation; 3 pinned `v2` golden replays + `v1` rejection checks + deep-freeze immutability tests passing *(4 documented Edge/replay caveats below)* |
| **Last Updated** | 2026-12-17 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot + Playtest Telemetry) | `v2` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 2** | A Ghost That Really Reads You (The Read) | — | `UNLOCKED` (Phase 1 `TECH PASS`) |
| **Phase 3** | First Minute & Game Feel | — | `LOCKED` (gated on Phase 2 `TECH PASS`) |
| **Phase 4** | Reasons to Come Back | — | `LOCKED` (gated on Phase 3 `TECH PASS`) |
| **Phase 5** | Online Server Verification & Launch | — | `LOCKED` (gated on Phase 4 `TECH PASS`) |

---

## Determinism Audit Report (Phase 1 · `RULES_VERSION = 2`)

Audited core simulation modules: `src/engine/echoGrid.ts`, `src/engine/ghostAI.ts`, `src/engine/director.ts`, `src/engine/playerModel.ts`, `src/engine/replay.ts`.

### Verified Clean
- **Zero `Math.random()` inside turn logic:** All tile/spawn/tie-break randomness uses seeded FNV-1a (`hashSeed` / `deterministicTieBreak`) and `mulberry32`.
  - Non-simulation `Math.random()` calls remain isolated outside core turn logic (`src/engine/storage.ts` fallback token/sync-code helpers — Phase 5 will harden sync codes — and `src/components/ProfileSetupModal.tsx` handle suggestion picker).
- **Zero DOM / browser globals inside core simulation:** Verified by automated static guardrail test in `src/engine/determinism.test.ts` (forbids `Math.random`, `window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `performance.now`, `Date.now`).
- **Immutability verified:** Deep-freezing `GameState` before every `step()` and `getDangerMap()` call completes without throwing.
- **Golden Replays pinned (`src/engine/determinism.test.ts`, `RULES_VERSION = 2`):**
  - `golden-flow-medium-r1` (Flow Medium, 80 turns, score `721`, `391` pot banked, `263` unbanked pot, `360` max pot, `0` pot lost, 6 signals, ×5 flow, 70 grazes, stateHash `2775770333`)
  - `2026-12-14` (Daily Mode, 62 turns to death, score `1042`, `612` pot banked, `245` pot lost, `493` max pot, `0` unbanked pot, 6 signals, ×6 flow, 40 grazes, stateHash `2249909911`; confirmed identical regardless of `playerBrain` input)
  - `golden-flow-hard-r1` (Flow Hard, 60 turns, score `804`, `408` pot banked, `264` pot lost on shield hit, `48` unbanked pot, `264` max pot, 7 signals, ×3 flow, 50 grazes, stateHash `3295943561`)
  - Rival Mode custom player + rival brain replay verified identical across repeated executions.
- **Rules Versioning enforced:** `RULES_VERSION = 2` attached to `GameState`, `ReplayPayload`, `VerifiedRun`, `SavedActiveRun`, `PlayerProgress`, `PlaytestTelemetryStore`, and `v3.r2.<mode>.<seed>.<cfg>.<moves>[.<handle>]` replay codes (`v2` legacy and `v3.r1` replay codes decode as `rulesVersion: 1` and fail `verifyRun` cleanly under `RULES_VERSION = 2`).

### Documented Caveats for Phase 5 (Supabase Edge Function Verification)
1. **Node `Buffer` fallback in `src/engine/replay.ts` (lines 76 & 92):** `bytesToBase64Url` / `base64UrlToBytes` prefer Web-standard `btoa`/`atob` (natively supported in Deno / Supabase Edge Functions) and only fall back to `Buffer`. When porting `replay.ts` into a strict Deno Edge Function TypeScript context in Phase 5, remove or guard the `Buffer` type reference.
2. **Compact `?r=` links omit `playerBrainSnapshot` & `rival`:** `Daily` mode always resets `playerBrainSnapshot` to `createDefaultBrain()`, so Daily `?r=` replays are 100% self-contained. `Flow`, `Lab`, and `Rival` runs depend on `playerBrainSnapshot` (and `rival`), so server-side verification must replay against the submitted/stored `brain_snapshot` (as `adaptive_runs` and `rival_challenges` already store) rather than a compact `?r=` string alone.
3. **Wall-clock default in `dailySeed(date = new Date())`:** `createGame` and `step` never call `Date.now()` / `new Date()`, but `dailySeed()` defaults to `new Date()` when no date argument is passed. Server/Edge callers should pass an explicit server UTC `Date` or explicit `seed`.
4. **ES2019+ stable sort reliance:** `ghostAI.ts` (`selectNextHunterRole`, `planHunterSquadMoves`) and `playerModel.ts` rely on ES2019+ deterministic insertion-order `Object.entries()` + stable `Array.prototype.sort` for equal-weight tie-breaks (consistent across V8/Node/Deno and JSC/Bun).

---

## Latest Bot Benchmark Table

**Command:** `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` *(96.55s)*
**Rules Version:** `v2` · **Runs/Bot:** `200` · **Turn Cap:** `300` · **Seeds:** deterministic (`bench-r2-<difficulty>-0000..0199`)

### Bot Benchmark — Rules v2 (200 runs/bot, 300-turn cap)

| Bot | Easy Median (% vs Top) | Medium Median (% vs Top) | Hard Median (% vs Top) |
| --- | ---: | ---: | ---: |
| Goes for gems | 2,333 (87.6%) | 1,072 (82.5%) | 490 (78.5%) |
| Goes for gems and takes near misses | 2,664 (100.0%) | 1,300 (100.0%) | 624 (100.0%) |
| Farms near misses, then cashes in | 1,940 (72.8%) | 905 (69.6%) | 562 (90.1%) |
| Ignores gems | 135 (5.1%) | 135 (10.4%) | 60 (9.6%) |

#### Easy Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 2,333 | 87.6% | 1,780–2,959 | 252 | 21 | 140 | 28.5% |
| Goes for gems and takes near misses | 2,664 | 100.0% | 2,233–3,393 | 300 | 21 | 230 | 52.0% |
| Farms near misses, then cashes in | 1,940 | 72.8% | 1,640–2,313 | 300 | 19 | 207 | 55.0% |
| Ignores gems | 135 | 5.1% | 135–323 | 300 | 1 | 290 | 85.0% |

#### Medium Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 1,072 | 82.5% | 695–1,461 | 107 | 11 | 53 | 0.0% |
| Goes for gems and takes near misses | 1,300 | 100.0% | 895–1,825 | 129 | 11 | 92 | 0.0% |
| Farms near misses, then cashes in | 905 | 69.6% | 607–1,348 | 133 | 9 | 98 | 0.5% |
| Ignores gems | 135 | 10.4% | 60–160 | 165 | 0 | 142 | 6.5% |

#### Hard Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 490 | 78.5% | 299–828 | 59 | 5 | 31 | 0.0% |
| Goes for gems and takes near misses | 624 | 100.0% | 388–1,024 | 66 | 5 | 49 | 0.0% |
| Farms near misses, then cashes in | 562 | 90.1% | 363–782 | 67 | 5 | 48 | 0.0% |
| Ignores gems | 60 | 9.6% | 60–108 | 80 | 0 | 65 | 0.0% |

#### Delta vs `v1` Baseline
- **`Ignores gems` collapsed across all tiers (gems are strictly mandatory):**
  - Easy: `2,010 (50.0%)` → **`135 (5.1%)`** (-93.3% median score)
  - Medium: `1,280 (69.1%)` → **`135 (10.4%)`** (-89.5% median score; exact `135` from one-time secret bonuses `ghost_dancer` + `compass`)
  - Hard: `620 (63.3%)` → **`60 (9.6%)`** (-90.3% median score)
- **Near-miss risk/reward lift improved across all tiers (`Goes for gems and takes near misses` vs `Goes for gems`):**
  - Easy: `2,664` vs `2,333` (**+14.2%** lift)
  - Medium: `1,300` vs `1,072` (**+21.3%** lift)
  - Hard: `624` vs `490` (**+27.3%** lift)
- **Difficulty curve stays monotonic:** Easy `2,664` (300t, 52.0% cap) → Medium `1,300` (129t, 0.0% cap) → Hard `624` (66t, 0.0% cap).

---

## Last Builder Changes

**Phase:** Phase 1 — Make Gems Matter (Near-Miss Pot + Playtest Telemetry)
**Gameplay Rule Changed:** Exactly 1 core gameplay rule change (`RULES_VERSION` `1` → `2`): near-miss graze points (`graze` + `harmony_surge`) now route into an unbanked `nearMissPot` instead of adding directly to `score`; grabbing a gem banks the entire pot into `score`; taking a hit (`shield_break` or `death`) empties the unbanked pot to `0`.

### Modified & Added Files
1. **Core Simulation & Replay (`src/engine/echoGrid.ts`, `src/engine/replay.ts`):**
   - Bumped `RULES_VERSION = 2`.
   - Added `nearMissPot`, `totalPotBanked`, `totalPotLost`, `maxPot`, `lastPotBanked`, `lastPotLost` to `GameState`.
   - Updated `StepEvent` (`pot_banked`, `pot_lost`, `signal.potBanked`, `shield_break.potLost`, `death.potLost`).
   - Routed `graze` and `harmony_surge` points into `nearMissPot` (tracking `maxPot`), banked full pot on `collectedSignal`, and emptied pot on `shield_break` and `death` (preserving Zen `zen_phase` non-lethal phasing).
   - Extended `VerifiedRun` in `src/engine/replay.ts` with `potBanked`, `potLost`, and `maxPot`.
2. **HUD Pot Display, Animations, Run Summary & Guide (`src/components/EchoGrid.tsx`, `src/components/RunSummarySheet.tsx`, `src/components/GuideModal.tsx`, `src/styles.css`):**
   - Added live `POT` pill (`data-testid="game-pot"`) directly beside `Score` in `.hud-score-row`, with responsive mobile layout for `360x800` & `390x844` (`.hud-strip` `minmax(0, 1fr) auto auto`, zero horizontal overflow/clipping, fixed `.app-shell` → `.echo-shell` selector in `@media (max-width: 400px)`).
   - Added HUD banking transfer animation (`+pot BANKED` + glow pulse) on gem collection, wipe flash/shake (`-pot WIPED`) on hit/death, and pot callouts in board bursts (`POT +N`, `BANK +N`, `-N POT`).
   - Added 3-column `Pot Banked` / `Max Pot` / `Pot Lost` summary strip to `RunSummarySheet.tsx` and updated `GuideModal.tsx`.
3. **Leaderboard Versioning & Compatibility (`docs/supabase-schema.sql`, `src/engine/supabaseClient.ts`, `src/server/onlineService.ts`, `src/engine/storage.ts`, `src/components/OnlineHubModal.tsx`):**
   - Added `rules_version` to `daily_runs`, `adaptive_runs`, and `rival_challenges` and `best_rules_version` to `players` / `public_players` in `docs/supabase-schema.sql`, scoped `daily_runs` IDs and `adaptive_runs` unique key to `(player_id, rules_version)`, and updated submit RPCs with `p_rules_version integer default 2`.
   - Updated `onlineService.ts` to filter `rules_version=eq.2` and fall back gracefully on un-migrated live Supabase tables (`-r2-` flow seed prefix & deterministic `verifyRun` checks) plus zero out pre-`v2` `best_rules_version` player scores in `mapPlayerRow`.
   - Updated `storage.ts` (`loadProgress` & `applyOnlineProfileToProgress`) to reset incompatible `v1` local bests/signals/replays/pending daily submissions when migrating to `RULES_VERSION = 2` while preserving user profile, `PlayerBrain`, streak, themes, secrets, and onboarding completion.
   - Added `Rules v2 Fresh Rankings` banner to both Global and Daily tabs in `OnlineHubModal.tsx`.
4. **Local Playtest Run Telemetry (`src/engine/storage.ts`, `src/components/PlaytestTelemetryPanel.tsx`, `src/components/StudioDrawer.tsx`, `src/components/ProfileModal.tsx`, `src/components/EchoGrid.tsx`):**
   - Added browser-safe telemetry persistence (`loadPlaytestTelemetry`, `recordPlaytestRun`, `incrementPlaytestReplayClicks`, `clearPlaytestTelemetry`, `summarizePlaytestTelemetry`, `buildPlaytestTelemetryExport`) recording timestamp, `rulesVersion`, `mode`, `difficulty`, `seed`, `score`, `turns`, `gemsBanked`, `potBanked`, `potLost`, `maxPot`, `grazes`, `readHits` (`0`), `readAttempts` (`0`), `readAccuracy` (`null`), and `replayClicks`.
   - Added `PlaytestTelemetryPanel.tsx` inside `StudioDrawer.tsx` (accessible to guests & signed-in players) and own `ProfileModal.tsx`, with `Copy JSON`, `Export JSON`, and `Clear` actions.
5. **Tests (`src/engine/determinism.test.ts`, `src/engine/echoGrid.test.ts`, `src/engine/storage.test.ts`, `src/server/onlineService.test.ts`, `src/test/echo-ui.test.tsx`):**
   - Updated golden replays to `RULES_VERSION = 2`, verified `v1` (`v2` & `v3.r1`) codes reject cleanly, added Near-Miss Pot mechanics unit tests, `RULES_VERSION = 2` storage reset & telemetry tests, Supabase `rules_version` isolation + legacy fallback tests, and HUD/Arena/Telemetry UI tests (**10/10 test files, 52/52 tests passing**).

### Phase 1 QA Remediation (Round 1 — 2/2 Bugs Fixed)
1. **[MEDIUM] Fixed `.telemetry-grid` mobile CSS cascade override (`src/styles.css`):**
   - Moved the entire base Phase 1 styles block (`.pot-summary-strip`, `.pot-summary-item*`, `.rules-reset-banner*`, `.telemetry-panel`, `.telemetry-head`, `.telemetry-meta`, `.telemetry-grid`, `.telemetry-stat*`, `.telemetry-actions`) **before** `@media (max-width: 560px)` and `@media (max-width: 400px)` so `@media (max-width: 560px) { .telemetry-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }` overrides the base 4-column grid cleanly on mobile viewports.
   - Audited all `@media` blocks in `src/styles.css` (`1959`, `1985`, `2958`, `3037`, `3131`) to verify zero base rules appear after responsive overrides.
2. **[MEDIUM] Blocked keyboard Rewind (`Z` / `Backspace`) from resurrecting a dead run (`src/components/EchoGrid.tsx`, `src/test/echo-ui.test.tsx`):**
   - Guarded `handleRewind` with `if (replay || showSummary || current.status !== "playing") return;` so `Z` / `Backspace` cannot rewind after death (neither during the 450ms post-death transition nor after closing `RunSummarySheet`).
   - Synchronized `gameRef.current` updates directly alongside `setGame(...)` in `performAction`, `handleRewind`, `startFreshRun`, `switchMode`, and `switchDifficulty` to eliminate same-frame ref races, and matched the Zen rewind button `disabled` guard (`displayedGame.status !== "playing"`).
   - Added regression test in `src/test/echo-ui.test.tsx` verifying `Z` / `Backspace` immediately post-death and after closing `RunSummarySheet` cannot resurrect the run or double-record telemetry (**10/10 test files, 53/53 tests passing**).
- **Remediation Verification:** `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run test` (exit 0, 10/10 files, 53/53 tests), `npm run build` (exit 0, `.output/public/sw.js` generated), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` generated with `./workbox-dcde9eb3` and relative precache URLs), static hygiene checks clean (`RULES_VERSION` remains `2`).

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | `TECH PASS` *(All 6 non-browser automated audit areas & Phase 1 gates passed; Round 1 Open Bugs #1 and #2 verified resolved)* |
| **Phase Audited** | Phase 1 — Make Gems Matter (Near-Miss Pot + Playtest Telemetry · Round 2) |
| **Auditor** | Adversarial QA Tester (`qa-tester`) |
| **Audit Date / Commit** | `2026-12-17` · `39509a5` *(+ Phase 1 working tree)* |
| **Open Bugs** | None |

### Phase 1 Adversarial Audit Breakdown (Round 2 · No-Browser Directive Honored)

| Area | Status | Verified Evidence |
| --- | --- | --- |
| **1. Phase Gating, Git Hygiene, Lovable & Server Decoupling** | **PASS** | `git diff 39509a5 --stat` and `src/` diff confirm Phase 1 scope only (0 Phase 2–5 leaks: no Read/Predictor guess, tutorials, chapters, echo race, or Edge Functions; `readHits: 0`, `readAttempts: 0`, `readAccuracy: null` placeholders only). `AGENTS.md` `LOVABLE` block intact; 0 edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`. `grep` returned 0 `echo-grid-neon-survival` refs and 0 `server/` imports in `src/{components,routes,engine}` or `mobile/`. |
| **2. Typecheck, Lint, SSR + Mobile Builds & `sw.js`** | **PASS** | `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run build` (exit 0, `.output/public/sw.js` precaches 16 entries / `./workbox-9e56adfa.js`), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` precaches 10 relative entries / `./workbox-dcde9eb3.js` / `NavigationRoute` -> `index.html`). |
| **3. Unit, UI, Wildcard Fuzzing & Golden Replays** | **PASS** | `npm run test`: **10/10 test files, 53/53 tests passed** (`determinism.test.ts` 6, `echoGrid.test.ts` 18, `storage.test.ts` 3, `onlineService.test.ts` 10, `echo-ui.test.tsx` 7, `pwa.test.ts` 1, `app-routing.test.tsx` 1, `ghostAI.test.ts` 3, `playerModel.test.ts` 2, `dailyService.test.ts` 2). Pure engine static check, `RULES_VERSION = 2` + `v1` rejection, near-miss pot rules, Rival wildcard fuzzing (`escapePostgrestLikePattern` + exact equality), and dead-run rewind regression test all pass. |
| **4. Offline `sw.js` & Static PWA Manifest Audit** | **PASS** | Inspected `dist-mobile/sw.js`, `dist-mobile/index.html`, `public/app.webmanifest`, `src/engine/pwa.ts`, and `src/engine/pwa.test.ts`. Relative `./sw.js`, scope `./`, `./workbox-dcde9eb3.js`, relative precache entries (`index.html`, `app.webmanifest`, `assets/*`, icons), and `NavigationRoute` -> `index.html` confirmed. *(Live browser offline reload deferred to `PLAYTEST_CHECKLIST.md` per No-Browser directive.)* |
| **5. Responsive CSS & jsdom UI Interaction Audit** | **PASS** | Round 1 Bug #1 fixed (`src/styles.css:2823-2956` places `.pot-summary-strip`..`.telemetry-actions` BEFORE `@media (max-width: 560px)` at `2958-3035` with `.telemetry-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }` at `3032-3034` and `@media (max-width: 400px)` at `3037-3129`; all 5 `@media` blocks audited with zero later base overrides). Round 1 Bug #2 fixed (`src/components/EchoGrid.tsx:1171-1197` guards `current.status !== "playing"`, `gameRef.current` stays synced at lines `553`, `901`, `925`, `1066`, `1188`, Zen rewind button disables at `1964`, and `src/test/echo-ui.test.tsx:347-415` passes). *(Live `390x844` / `360x800` visual check deferred per No-Browser directive.)* |
| **6. Bot Benchmark Reproducibility & CI Workflows** | **PASS** | Re-ran `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` (`88.75s`); every median, IQR, turn, signal, graze, and survival figure matches `ROADMAP_STATUS.md` identically. `Ignores gems` sits at `5.1%` / `10.4%` / `9.6%`; `Goes for gems and takes near misses` leads all tiers (`+14.2%` Easy, `+21.3%` Medium, `+27.3%` Hard vs `Goes for gems`). `.github/workflows/{ci,deploy-web,build-apk}.yml` intact. |

### Open Bugs (Phase 1 Round 2)
None

