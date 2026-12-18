# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 2 — A Ghost That Really Reads You ("The Read")** |
| **Phase Gate Status** | `TECH PASS` *(Round 2 Adversarial QA re-audit passed; 0 open bugs — Phase 2 human playtest pending in `PLAYTEST_CHECKLIST.md`)* |
| **Rules Version** | `RULES_VERSION = 3` (`src/engine/echoGrid.ts`) |
| **Determinism Status** | **PASS (Core Engine Pure)** — 0 `Math.random()` / 0 DOM globals in core simulation; 3 pinned `v3` golden replays + `v1`/`v2` rejection checks + deep-freeze immutability tests passing *(4 documented Edge/replay caveats below)* |
| **Last Updated** | 2026-12-18 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot + Playtest Telemetry) | `v2` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 2** | A Ghost That Really Reads You (The Read) | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 3** | First Minute & Game Feel | — | `UNLOCKED` (Phase 2 `TECH PASS`) |
| **Phase 4** | Reasons to Come Back | — | `LOCKED` (gated on Phase 3 `TECH PASS`) |
| **Phase 5** | Online Server Verification & Launch | — | `LOCKED` (gated on Phase 4 `TECH PASS`) |

---

## Determinism Audit Report (Phase 2 · `RULES_VERSION = 3`)

Audited core simulation modules: `src/engine/echoGrid.ts`, `src/engine/ghostAI.ts`, `src/engine/director.ts`, `src/engine/playerModel.ts`, `src/engine/replay.ts`.

### Verified Clean
- **Zero `Math.random()` inside turn logic:** All tile/spawn/tie-break randomness uses seeded FNV-1a (`hashSeed` / `deterministicTieBreak`) and `mulberry32`. Context Predictor counting, recency decay, and Read guess commitment are 100% deterministic.
  - Non-simulation `Math.random()` calls remain isolated outside core turn logic (`src/engine/storage.ts` fallback token/sync-code helpers — Phase 5 will harden sync codes — and `src/components/ProfileSetupModal.tsx` handle suggestion picker).
- **Zero DOM / browser globals inside core simulation:** Verified by automated static guardrail test in `src/engine/determinism.test.ts` (forbids `Math.random`, `window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `performance.now`, `Date.now`).
- **Immutability verified:** Deep-freezing `GameState` before every `step()` and `getDangerMap()` call completes without throwing.
- **Hidden Read Guess Isolation verified:** `getDangerMap(state)` produces identical output regardless of `pendingReadGuess`, guaranteeing zero danger-tile leaks prior to the player's move while keeping all physical ghost next moves visibly telegraphed.
- **Golden Replays pinned (`src/engine/determinism.test.ts`, `RULES_VERSION = 3`):**
  - `golden-flow-medium-r3` (Flow Medium, 49 turns to death, score `716`, `187` pot banked, `39` pot lost, `125` max pot, `0` unbanked pot, 8 signals, ×4 flow, 15 grazes, `5/8` Reads, stateHash `4030612362`)
  - `2026-12-14` (Daily Mode, 60 turns to death, score `1674`, `523` pot banked, `93` pot lost, `308` max pot, `0` unbanked pot, 11 signals, ×7 flow, 28 grazes, `8/10` Reads, stateHash `140815678`; confirmed identical regardless of `playerBrain` input)
  - `golden-flow-hard-r3` (Flow Hard, 38 turns to death, score `316`, `8` pot banked, `96` pot lost, `56` max pot, `0` unbanked pot, 7 signals, ×4 flow, 11 grazes, `6/6` Reads, stateHash `3760687791`)
  - Rival Mode custom player + rival brain replay verified identical across repeated executions.
- **Rules Versioning enforced:** `RULES_VERSION = 3` attached to `GameState`, `ReplayPayload`, `VerifiedRun`, `SavedActiveRun`, `PlayerProgress`, `PlaytestTelemetryStore`, and `v3.r3.<mode>.<seed>.<cfg>.<moves>[.<handle>]` replay codes (`v2` legacy, `v3.r1`, and `v3.r2` replay codes decode cleanly with their original `rulesVersion` and fail `verifyRun` under `RULES_VERSION = 3`).

### Documented Caveats for Phase 5 (Supabase Edge Function Verification)
1. **Node `Buffer` fallback in `src/engine/replay.ts`:** `bytesToBase64Url` / `base64UrlToBytes` prefer Web-standard `btoa`/`atob` (natively supported in Deno / Supabase Edge Functions) and only fall back to `Buffer`. When porting `replay.ts` into a strict Deno Edge Function TypeScript context in Phase 5, remove or guard the `Buffer` type reference.
2. **Compact `?r=` links omit `playerBrainSnapshot` & `rival`:** `Daily` mode always resets `playerBrainSnapshot` to `createDefaultBrain()`, so Daily `?r=` replays are 100% self-contained. `Flow`, `Lab`, and `Rival` runs depend on `playerBrainSnapshot` (and `rival`), so server-side verification must replay against the submitted/stored `brain_snapshot` (as `adaptive_runs` and `rival_challenges` already store) rather than a compact `?r=` string alone.
3. **Wall-clock default in `dailySeed(date = new Date())`:** `createGame` and `step` never call `Date.now()` / `new Date()`, but `dailySeed()` defaults to `new Date()` when no date argument is passed. Server/Edge callers should pass an explicit server UTC `Date` or explicit `seed`.
4. **ES2019+ stable sort reliance:** `ghostAI.ts` (`selectNextHunterRole`, `planHunterSquadMoves`) and `playerModel.ts` rely on ES2019+ deterministic insertion-order `Object.entries()` + stable `Array.prototype.sort` for equal-weight tie-breaks (consistent across V8/Node/Deno and JSC/Bun).

---

## Latest Bot Benchmark Table

**Command:** `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` *(154.84s)*
**Rules Version:** `v3` · **Runs/Bot:** `200` · **Turn Cap:** `300` · **Seeds:** deterministic (`bench-r3-<difficulty>-0000..0199`)

### Bot Benchmark — Rules v3 (200 runs/bot, 300-turn cap)

| Bot | Easy Median (% vs Top) | Medium Median (% vs Top) | Hard Median (% vs Top) |
| --- | ---: | ---: | ---: |
| Goes for gems | 1,290 (72.3%) | 710 (79.6%) | 485 (85.4%) |
| Goes for gems and takes near misses | 1,783 (100.0%) | 892 (100.0%) | 568 (100.0%) |
| Farms near misses, then cashes in | 953 (53.4%) | 632 (70.9%) | 432 (76.1%) |
| Ignores gems | 60 (3.4%) | 60 (6.7%) | 60 (10.6%) |
| Fixed-habit bot | 1,063 (59.6%) | 548 (61.4%) | 498 (87.7%) |
| Anti-habit / bait bot | 1,511 (84.7%) | 673 (75.4%) | 526 (92.6%) |

#### Easy Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 1,290 | 72.3% | 844–1,745 | 70 | 12 | 21 | 74.9% (1914/2557) | 0.0% |
| Goes for gems and takes near misses | 1,783 | 100.0% | 1,212–2,429 | 87 | 13 | 45 | 68.0% (2107/3099) | 0.0% |
| Farms near misses, then cashes in | 953 | 53.4% | 512–1,382 | 95 | 9 | 55 | 60.9% (2047/3360) | 0.0% |
| Ignores gems | 60 | 3.4% | 60–438 | 146 | 0 | 137 | 48.0% (2849/5935) | 8.0% |
| Fixed-habit bot | 1,063 | 59.6% | 730–1,570 | 69 | 11 | 19 | 79.9% (1953/2445) | 0.0% |
| Anti-habit / bait bot | 1,511 | 84.7% | 1,052–2,095 | 90 | 12 | 34 | 52.2% (1608/3082) | 0.0% |

#### Medium Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 710 | 79.6% | 493–1,030 | 58 | 9 | 19 | 72.3% (1425/1971) | 0.0% |
| Goes for gems and takes near misses | 892 | 100.0% | 664–1,260 | 66 | 9 | 34 | 66.3% (1543/2326) | 0.0% |
| Farms near misses, then cashes in | 632 | 70.9% | 432–854 | 67 | 6 | 38 | 55.8% (1402/2514) | 0.0% |
| Ignores gems | 60 | 6.7% | 60–225 | 65 | 0 | 36 | 45.7% (1204/2635) | 0.0% |
| Fixed-habit bot | 548 | 61.4% | 356–780 | 50 | 8 | 14 | 78.8% (1381/1753) | 0.0% |
| Anti-habit / bait bot | 673 | 75.4% | 443–989 | 55 | 8 | 18 | 51.5% (1025/1992) | 0.0% |

#### Hard Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 485 | 85.4% | 293–791 | 43 | 7 | 14 | 74.9% (1121/1496) | 0.0% |
| Goes for gems and takes near misses | 568 | 100.0% | 413–889 | 45 | 7 | 22 | 70.0% (1162/1661) | 0.0% |
| Farms near misses, then cashes in | 432 | 76.1% | 324–585 | 50 | 4 | 24 | 55.8% (1032/1850) | 0.0% |
| Ignores gems | 60 | 10.6% | 60–120 | 57 | 0 | 37 | 47.5% (1087/2287) | 0.0% |
| Fixed-habit bot | 498 | 87.7% | 297–718 | 42 | 7 | 13 | 80.0% (1153/1441) | 0.0% |
| Anti-habit / bait bot | 526 | 92.6% | 352–771 | 43 | 6 | 14 | 56.1% (865/1543) | 0.0% |

### Predictor Read Accuracy Summary — Rules v3

| Bot | Easy Read Acc | Medium Read Acc | Hard Read Acc | Combined Read Acc |
| --- | ---: | ---: | ---: | ---: |
| Goes for gems | 74.9% (1914/2557) | 72.3% (1425/1971) | 74.9% (1121/1496) | 74.0% (4460/6024) |
| Goes for gems and takes near misses | 68.0% (2107/3099) | 66.3% (1543/2326) | 70.0% (1162/1661) | 67.9% (4812/7086) |
| Farms near misses, then cashes in | 60.9% (2047/3360) | 55.8% (1402/2514) | 55.8% (1032/1850) | 58.0% (4481/7724) |
| Ignores gems | 48.0% (2849/5935) | 45.7% (1204/2635) | 47.5% (1087/2287) | 47.3% (5140/10857) |
| **Fixed-habit bot** *(>=60% gate)* | **79.9% (1953/2445)** | **78.8% (1381/1753)** | **80.0% (1153/1441)** | **79.6% (4487/5639)** |
| **Anti-habit / bait bot** | **52.2% (1608/3082)** | **51.5% (1025/1992)** | **56.1% (865/1543)** | **52.9% (3498/6617)** |

#### Phase 2 Gate & Delta Highlights (`v3` vs `v2`)
- **Fixed-habit prediction gate passed cleanly:** Predictor achieves **79.6% combined Read accuracy** (`79.9%` Easy, `78.8%` Medium, `80.0%` Hard) against `Fixed-habit bot` (well above the `>= 60%` gate).
- **Baiting / breaking habits meaningfully defeats the Read:** `Anti-habit / bait bot` drops Predictor accuracy by **26.7 percentage points** (`52.9%` vs `79.6%`) and outscores `Fixed-habit bot` across every difficulty (`1,511` vs `1,063` Easy, `673` vs `548` Medium, `526` vs `498` Hard).
- **Gems + Near-Miss balance preserved:** `Goes for gems and takes near misses` remains #1 on all 3 tiers (`1,783` Easy, `892` Medium, `568` Hard; +38.2% / +25.6% / +17.1% lift over `Goes for gems`) while `Ignores gems` stays crushed at **`60` (`3.4%` Easy, `6.7%` Medium, `10.6%` Hard)**.
- **Monotonic Difficulty Curve preserved:** Easy `1,783` (87t) → Medium `892` (66t) → Hard `568` (45t).

---

## Last Builder Changes

**Phase:** Phase 2 — A Ghost That Really Reads You ("The Read")
**Gameplay Rule Changed (`RULES_VERSION` `2` → `3`):** Added **The Read** cycle (`idle` → 1-turn `warning` → `active` hidden guess committed before player move → post-move `resolved` reveal), Context Predictor (`last 3 moves + gem direction + nearest ghost/corner + baseline prior + recency decay`), exit-closing squad coordination for non-Predictor ghosts, and post-run learned habit insights.

### Modified Files (22 total — zero edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`, or `LOVABLE` block)
1. **Deterministic Context Predictor & Learned Habit Insights (`src/engine/playerModel.ts`):**
   - Extended `LiveRunLearner` with recency-decayed (`0.92` global, `0.78` local) n-gram tables (`ngram3`, `ngram2`, `ngram1`), 8-way `gemDirCounts`, diagonal `axisPref`, `threatActionCounts`, relative `dodgeRelCounts`, `cornerCounts`, and composite `contextCounts`.
   - Upgraded `predictNextActions` with baseline cold-start priors, last-3-moves ladder, gem direction + axis tie-break preference, nearest-ghost & cornered dodge reflex, visible-danger avoidance (without reading hidden Read state), and deterministic scoring/tie-breaking.
   - Added `deriveLearnedHabitInsight(learner)` and `learnedHabit` on `RunInsight` (e.g. `"You go left when cornered"`, `"You rush straight toward gems"`, `"You clear horizontal lanes first toward gems"`).
2. **Exit-Closing Ghost Squad & Read Predictor Bridge (`src/engine/ghostAI.ts`):**
   - Updated `selectNextHunterRole` to bring `"predictor"` in on Spawn 1 (and restore if cleared by Prism) while preserving Rival squad DNA on Spawn 2+.
   - Upgraded `planHunterSquadMoves` so `interceptor`, `herder`, and `stalker` coordinate across distinct uncovered escape exits around the player without stacking, while keeping every non-Read ghost move visibly telegraphed.
   - Added `computeReadPrediction` and enriched `getTopPredictedAction` with full context.
3. **Core Engine "The Read" Lifecycle (`src/engine/echoGrid.ts`, `src/engine/replay.ts`):**
   - Bumped `RULES_VERSION = 3`.
   - Added `ReadPhase`, `ReadGuess`, `ReadReveal`, `read_warning` & `read_resolved` `StepEvent`s, and `readState` / `readCooldown` / `pendingReadGuess` / `lastReadReveal` / `readHits` / `readAttempts` / `readOutsmartStreak` to `GameState`.
   - Implemented Read resolution: right guess costs `1` shield (preserving pot), or empties `nearMissPot` when unshielded, or resets Flow + `-15` scaled score if both are `0`; wrong guess pays an outsmart bonus (`score` once a gem is banked, `nearMissPot` before first gem).
   - Verified `getDangerMap(state)` remains strictly invariant to `pendingReadGuess`.
   - Extended `VerifiedRun` in `src/engine/replay.ts` with `readHits`, `readAttempts`, and `readAccuracy`.
4. **Storage Versioning, Telemetry & Schema (`src/engine/storage.ts`, `docs/supabase-schema.sql`):**
   - Updated `loadPlaytestTelemetry` to isolate stale `r2` telemetry and updated `recordPlaytestRun` to record real `readHits`, `readAttempts`, and `readAccuracy`.
   - Updated `recordRunProgress` so finished runs (`turns >= 1`) always emit `RunInsight` with concrete `learnedHabit` (while keeping `updateBrainFromRun` gated on `mode !== "zen" && turns >= 4`).
   - Updated default `p_rules_version integer default 3` in `docs/supabase-schema.sql`.
5. **HUD Read Tally, Warning/Reveal UI, Summary & Mobile CSS (`src/components/EchoGrid.tsx`, `src/components/BoardStage.tsx`, `src/components/RunSummarySheet.tsx`, `src/components/PlaytestTelemetryPanel.tsx`, `src/components/OnlineHubModal.tsx`, `src/components/GuideModal.tsx`, `src/styles.css`):**
   - Added `.read-strip` with `data-testid="read-tally"` (`Read you X of Y`) and `data-testid="read-status"` (`READ NEXT TURN`, `READ ACTIVE · LOCKED`, post-move `Guessed <X> · READ!/OUTSMARTED!`).
   - Added subtle Predictor lock-on visual state on `predictor` entities (without leaking `pendingReadGuess`) and brief post-move `data-testid="read-reveal-marker"` on `BoardStage.tsx` + floating Read bursts in `EchoGrid.tsx`.
   - Rendered concrete `data-testid="learned-habit-insight"` and `data-testid="summary-read-tally"` in `RunSummarySheet.tsx`, added `Read Acc` & `Replay %` to `PlaytestTelemetryPanel.tsx`, and updated `OnlineHubModal.tsx` & `GuideModal.tsx` for Rules v3.
   - Placed all Phase 2 base CSS rules before `@media (max-width: 560px)` and `@media (max-width: 400px)` for clean responsive layout on `360x800` and `390x844`.
6. **Benchmark & Test Coverage (`scripts/bot-benchmark.ts`, `src/engine/determinism.test.ts`, `src/engine/echoGrid.test.ts`, `src/engine/playerModel.test.ts`, `src/engine/ghostAI.test.ts`, `src/engine/storage.test.ts`, `src/server/onlineService.test.ts`, `src/test/echo-ui.test.tsx`):**
   - Added `fixed-habit` and `anti-habit` bots and Read accuracy reporting to `scripts/bot-benchmark.ts`.
   - Pinned `v3` golden vectors + `v1`/`v2` rejection tests in `determinism.test.ts`, and added unit + jsdom UI tests covering Read lifecycle, zero `getDangerMap` leakage, shield/pot/bonus resolution, Context Predictor `>= 60%` accuracy & recency decay, squad exit coordination, real telemetry Read accuracy, and post-run learned habit UI (**10/10 test files, 59/59 tests passing**).

- **Pre-Handoff Verification:** `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run test` (exit 0, 10/10 files, 62/62 tests), `npm run build` (exit 0, `.output/public/sw.js` generated), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` generated with `./workbox-dcde9eb3` and relative precache entries), static hygiene checks clean, and full 200-run/300-turn bot benchmark completed (`154.84s`).

### Phase 2 QA Remediation (Round 1 — 3/3 Bugs Fixed)
Zero core gameplay rule changes (`RULES_VERSION` remains `3`, `src/engine/` untouched during remediation, golden replays and bot benchmark unchanged). Fixed all 3 Round 1 QA bugs across `src/components/EchoGrid.tsx` and added regression tests in `src/test/echo-ui.test.tsx`:
1. **[HIGH — Fixed] Rewind locked across Read reveal boundary (`src/components/EchoGrid.tsx`, `src/test/echo-ui.test.tsx`):**
   - Updated `performAction` to clear `undoStack` (and synchronized `undoStackRef`) whenever `next.readState === "resolved"`, `current.readState === "active"`, or `next.lastEvents.some((e) => e.type === "read_resolved")`, naturally disabling the Rewind button (`undoStack.length === 0`) until the next non-Read move.
   - Added defensive guards in `handleRewind` rejecting `current.readState === "resolved"` and `prevSnapshot.readState === "active"`, reading `undoStackRef.current` synchronously so rapid keystrokes cannot bypass state flush, while confirming `saveActiveRun` never persists `undoStack`.
   - Added deterministic Medium + Easy regression test in `src/test/echo-ui.test.tsx` verifying both Rewind button and `Z`/`Backspace` cannot rewind onto an `active` Read turn once revealed (including across `idle -> resolved -> active` on Easy).
2. **[LOW — Fixed] Omit `+0` on simultaneous death + outsmart (`src/components/EchoGrid.tsx`, `src/test/echo-ui.test.tsx`):**
   - Updated `[data-testid="read-status"]` to omit `+0` when `lastReadReveal.bonusPoints <= 0` (`Guessed ${predictedAction} · OUTSMARTED!`), and updated `pushBurstsFromEvents` to emit `"OUTSMARTED"` (without `+0`) when `!evt.hit && evt.bonusPoints <= 0`.
   - Added deterministic regression test in `src/test/echo-ui.test.tsx` (`dead-outsmart-0`) verifying both the status badge and floating burst omit `+0`.
3. **[LOW — Fixed] Unmount cleanup for transient timers & `requestAnimationFrame` handles (`src/components/EchoGrid.tsx`, `src/test/echo-ui.test.tsx`):**
   - Tracked burst timeout IDs (`burstTimersRef`), `scorePop` (`scorePopRafRef` / `scorePopTimerRef`), `potGainPop` (`potGainRafRef` / `potGainTimerRef`), `triggerShake` (`shakeRafRef` / `shakeTimerRef`), and `logoPulse` (`logoPulseRafRef` / `logoPulseTimerRef`) alongside `potTimerRef`, `summaryTimerRef`, and `toastTimerRef`, clearing all active timers & canceling pending `rAF` handles in the component unmount cleanup `useEffect` (with `mountedRef` guard).
   - Added deterministic regression test in `src/test/echo-ui.test.tsx` verifying unmount clears every transient timeout and `rAF` handle both pre-rAF and post-rAF mid-animation.
- **Post-Remediation Verification:** `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, 0 warnings/errors), `npm run test` (exit 0, `10/10` files, `62/62` tests), `npm run build` (exit 0, `.output/public/sw.js` generated), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` generated with `./workbox-dcde9eb3` and relative precache entries), and static hygiene checks clean.

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | **`TECH PASS`** *(Round 2 Adversarial QA re-audit — 3/3 Round 1 bugs verified resolved; 0 open bugs)* |
| **Phase Audited** | Phase 2 — A Ghost That Really Reads You ("The Read") (Round 2) |
| **Auditor** | Adversarial QA Tester (`qa-tester`) |
| **Audit Date / Commit** | `2026-12-18` · Base `db53189` + uncommitted Phase 2 working tree |
| **Open Bugs** | None |

### Independent 6-Area Audit Evidence

| Area | Status | Verified Evidence |
| --- | --- | --- |
| **1. Phase Gating, Git Hygiene, Lovable & Server Decoupling** | **PASS** | `git diff db53189 --stat`: 22 Phase 2 files only; zero Phase 3–5 scope leaks (`ProfileSetupModal` intact, no 3 tutorials, no hit-stop/haptics/Read audio sting, no chapters/echo-race/Edge Functions). `LOVABLE:BEGIN..END` intact in `AGENTS.md`; zero edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`. `grep -rn "echo-grid-neon-survival" README.md .github/workflows src mobile scripts` -> 0 matches; `grep -rn "server/" src/components src/routes src/engine mobile` -> 0 matches. |
| **2. Typecheck, Lint, Web SSR + Mobile Builds & `sw.js`** | **PASS** | `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, 0 errors/warnings), `npm run build` (exit 0, `.output/public/sw.js` `2250` B with `./workbox-9e56adfa` & 16 precache entries), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` `1715` B with `./workbox-dcde9eb3` & 10 precache entries). |
| **3. Adversarial Code Audit, Bug Remediation & Full Test Suite** | **PASS** | `npm run test` passed cleanly (`10/10` files, `62/62` tests, zero uncaught errors). Verified all 3 Round 1 fixes: (1) Rewind locked across Read reveal (`EchoGrid.tsx:1174-1182, 1324-1353, 2101-2122`): `performAction` clears `undoStack`/`undoStackRef` on `active -> resolved`, `handleRewind` synchronously checks `undoStackRef`, `current.readState === "resolved"`, and `prevSnapshot.readState === "active"`, and `saveActiveRun` never persists `undoStack`, making peeking/rewinding across `active -> resolved` or `idle -> resolved -> active` (Easy 3 rewinds) impossible via Rewind button, `Z`, `Backspace`, or active-run reload; (2) `OUTSMARTED!` omits `+0` in both `[data-testid="read-status"]` (`EchoGrid.tsx:2172`) and `.fx-float` bursts (`EchoGrid.tsx:474-479`); (3) all transient timeouts and `rAF` handles in `EchoGrid.tsx` (`burstTimersRef`, `potTimerRef`, `summaryTimerRef`, `toastTimerRef`, `shake`/`logoPulse`/`scorePop`/`potGain` refs + `mountedRef`) are tracked and cleaned up on unmount. Read secrecy (`getDangerMap`, `BoardStage.tsx`), Read penalties/bonuses, `playerModel.ts` Context Predictor, `ghostAI.ts` exit-closing squad, Daily neutral brain, `RULES_VERSION = 3` isolation, telemetry Read Acc, and wildcard escaping verified clean. |
| **4. Offline `sw.js` & Static PWA Manifest *(No Live Browser)*** | **PASS** | `dist-mobile/sw.js` uses relative `define(["./workbox-dcde9eb3"],...)`, relative precache URLs (`index.html`, `app.webmanifest`, `assets/index-*.css`, `assets/index-*.js`, icons), and `NavigationRoute(createHandlerBoundToURL("index.html"))`. `dist-mobile/index.html` uses `./` relative script/CSS/manifest/icon paths. `public/app.webmanifest` uses `"start_url": "./"` and `"scope": "./"`. `src/engine/pwa.ts` uses `./sw.js` / `./` (live browser reload deferred to `PLAYTEST_CHECKLIST.md`). |
| **5. Responsive CSS Cascade & jsdom UI Audit *(No Live Browser)*** | **PASS** | `src/styles.css` places all Phase 2 rules (lines `2962–3130`) before `@media (max-width: 560px)` (`3132–3219`) and `@media (max-width: 400px)` (`3221–3317`), reserving board viewport height (`calc(100dvh - 326px)`) and wrapping `.pot-summary-strip` into 2 columns at `<= 400px`. All 11 jsdom UI tests in `src/test/echo-ui.test.tsx` pass cleanly including Read Rewind lock, `+0` omission, and unmount timer/rAF cleanup regressions (live `390x844` / `360x800` inspection deferred to `PLAYTEST_CHECKLIST.md`). |
| **6. Bot Benchmark Reproducibility & `>= 60%` Read Accuracy Gate** | **PASS** | `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` (`89.57s`) matched `ROADMAP_STATUS.md` identically across all tables: `Fixed-habit bot` Read Acc **79.9%** Easy (`1953/2445`), **78.8%** Medium (`1381/1753`), **80.0%** Hard (`1153/1441`), **79.6%** combined (`4487/5639`); `Anti-habit` dropped accuracy to **52.9%** (`3498/6617`) and outscored `Fixed-habit` on all tiers (`1,511` vs `1,063`, `673` vs `548`, `526` vs `498`); `Ignores gems` remained crushed at **60** (`3.4%`/`6.7%`/`10.6%`). `.github/workflows/{ci,deploy-web,build-apk}.yml` wired properly (Phase 0–2 commits remain local ahead of `origin/main`). |

### Open Bugs
None
