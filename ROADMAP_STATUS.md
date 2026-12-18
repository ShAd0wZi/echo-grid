# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 3 — First Minute & Game Feel** |
| **Phase Gate Status** | `TECH PASS` *(Phase 3 automated engineering gate passed with 0 open bugs; ready for Parent Orchestrator commit & Phase 4 unlock; Human Playtest `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Rules Version** | `RULES_VERSION = 3` (`src/engine/echoGrid.ts` — untouched in Phase 3; Flow/Daily/Rival simulation unchanged) |
| **Determinism Status** | **PASS (Core Engine + Tutorial Pure)** — 0 `Math.random()` / 0 DOM globals in all 5 core simulation modules + `src/engine/tutorial.ts`; 3 pinned `v3` golden replays + `v1`/`v2` rejection checks + deep-freeze immutability tests passing *(4 documented Edge/replay caveats below)* |
| **Last Updated** | 2026-12-18 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot + Playtest Telemetry) | `v2` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 2** | A Ghost That Really Reads You (The Read) | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 3** | First Minute & Game Feel | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 4** | Reasons to Come Back | — | `UNLOCKED` (Phase 3 `TECH PASS`) |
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

**Command:** `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` *(90.11s QA run — verified 100% identical to Phase 2 `v3` baseline)*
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

**Phase:** Phase 3 — First Minute & Game Feel
**Gameplay Rules:** `RULES_VERSION` remains `3` (`src/engine/echoGrid.ts`, `ghostAI.ts`, `director.ts`, `playerModel.ts`, `replay.ts` untouched — zero diff on Flow/Daily/Rival simulation).

### Modified & Added Files (12 total — zero Phase 4–5 leakage; zero edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`, or `LOVABLE` block)
1. **Pure Deterministic 3-Step Interactive Tutorial (`src/engine/tutorial.ts`, `src/engine/storage.ts`, `src/components/GuideModal.tsx`, `src/components/EchoGrid.tsx`):**
   - Added pure deterministic `src/engine/tutorial.ts` (0 `Math.random()`, 0 `Date.now()`, 0 DOM globals) implementing 3 bite-sized interactive grid lessons:
     - **Step 1 — Red Danger Tiles:** Dodge telegraphed red hatched `!` danger tiles to grab the green gem.
     - **Step 2 — Wait with Pulse:** Use Wait / Pulse (`Space`, `P`, Wait button, or tap player piece) so the patrolling ghost overshoots past the gem.
     - **Step 3 — Gems & Near Misses:** Graze 1 tile beside the ghost to charge `POT`, then grab the green gem to bank `POT` into Score (re-issuing a gem if grabbed before grazing so players can never softlock).
   - Added `stats.tutorialCompleted` + `markTutorialCompleted` in `src/engine/storage.ts` (fresh storage starts directly on Step 1; returning/migrated players retain `tutorialCompleted: true`), plus `Skip` button (`data-testid="tutorial-skip-btn"`) and `Replay Tutorial` trigger in `GuideModal.tsx` (`data-testid="replay-tutorial-btn"`).
2. **Boot Straight Onto Playable Board + Post-Run Profile Prompt (`src/components/EchoGrid.tsx`, `src/components/RunSummarySheet.tsx`):**
   - Removed blocking `ProfileSetupModal` on initial page load so new users boot straight onto the playable board and can start playing within seconds; preserved `/?rival=` deep-link immediate launch and manual Profile creation/editing.
   - Added lightweight optional **Name your Ghost** inline prompt inside `RunSummarySheet` (`data-testid="post-run-profile-prompt"`) after Run 1 completes without obscuring `#summary-title` or disabling `Play Again`, plus preserved coaching tip, learned habit insight, and `Watch Replay`.
3. **Unmistakable HUD Labels & Danger Tile Visual Distinction (`src/components/EchoGrid.tsx`, `src/components/BoardStage.tsx`, `src/styles.css`):**
   - Explicitly labeled **Shields** (`data-testid="hud-shields-label"`), **Charge** (`data-testid="hud-charge-label"` with `role="progressbar"`), and **Ghosts X/Y · Next in Nt** (`data-testid="hud-ghost-label"`, `data-testid="hud-ghost-countdown"`, `{turnsUntil}t` inside `EchoCadenceRing`).
   - Separated danger tiles visually from pink/magenta ghosts (`danger-lethal` vivid crimson/red-orange & `danger-shield` amber-gold instead of `--echo` pink) with explicit diagonal `repeating-linear-gradient` hatching AND inline SVG hazard triangle `!` warning icons (`data-testid="tile-danger-icon"`).
4. **Juice & Sensory Feedback (`src/engine/sound.ts`, `src/components/EchoGrid.tsx`, `src/components/BoardStage.tsx`, `src/styles.css`):**
   - Added non-blocking `75ms` near-miss visual hit-stop freeze (`hitStop` / `.board-shell.hit-stop` / `data-hit-stop="true"`) on `graze` events (respecting `prefers-reduced-motion`, cleaned up on unmount, never dropping buffered inputs) + `[14, 16, 22]` haptic buzz.
   - Upgraded `playStepAudio` in `src/engine/sound.ts` (`PENTATONIC_HZ` D4→A6, `signalChainStreak`, `resetAudioChain`) so consecutive `inPar` gem pickups and rising `flow` chains play strictly ascending musical notes even past `×8` Flow.
   - Added signature sharp tritone-and-bass audio sting (`932.33 -> 659.25 Hz` + `185 -> 138.59 Hz` + `[24, 16, 36]` haptic) in `sound.ts` whenever `read_resolved` fires with `hit === true`.
5. **Larger Mobile Board & Secret Pop-up End-of-Run Fix (`src/styles.css`, `src/components/EchoGrid.tsx`, `src/components/RunSummarySheet.tsx`):**
   - Reclaimed horizontal/vertical padding in `@media (max-width: 560px)` / `@media (max-width: 400px)` (`width: min(100%, calc(100dvh - 276px))`, `--gap: 4px`, `6px–8px` shell padding) so `.board-shell` and tiles render noticeably larger on `390x844` and `360x800` phones with zero horizontal overflow; placed all Phase 3 base rules cleanly before `@media` blocks.
   - Fixed floating `.toast-banner` overlapping `#summary-title` by hiding/clearing floating toasts whenever `showSummary` opens (`{toast && !showSummary && ...}`) and docking triggered secret notices inside `RunSummarySheet` (`data-testid="summary-secret-banner"`) below the header.
6. **Tests (`src/engine/tutorial.test.ts`, `src/engine/sound.test.ts`, `src/engine/storage.test.ts`, `src/test/echo-ui.test.tsx`):**
   - Added unit tests for all 3 tutorial steps + purity check, `sound.ts` rising gem chains / Read hit sting / near-miss haptics via mocked `AudioContext` + `navigator.vibrate`, `storage.ts` `tutorialCompleted` checks, and jsdom UI tests for straight-to-board boot, 3-step tutorial + Guide replay, post-run profile prompt, HUD labels & danger tile attributes, non-blocking near-miss hit-stop, secret banner non-overlap, `/?rival=` deep-link, and CSS cascade ordering (**12/12 test files, 73/73 tests passing**).

- **Pre-Handoff Verification:** `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, 0 errors/warnings), `npm run test` (exit 0, `12/12` files, `73/73` tests), `npm run build` (exit 0, `.output/public/sw.js` generated, `2250` B), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` generated, `1715` B, relative `./workbox-dcde9eb3` & relative precache entries), static hygiene checks clean (`0` legacy slug / `0` `server/` client imports), `git diff` on core v3 engine files empty, and full 200-run/300-turn bot benchmark verified (`122.63s`).

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | `TECH PASS` |
| **Phase Audited** | Phase 3 — First Minute & Game Feel *(Automated Engineering Gate; live browser/device checks deferred to `PLAYTEST_CHECKLIST.md` per no-browser directive)* |
| **Auditor** | `qa-tester` (Independent Adversarial QA Tester Subagent) |
| **Audit Date / Commit** | 2026-12-18 · Uncommitted Phase 3 working tree atop `c900d38` |
| **Open Bugs** | None |

### Phase 3 QA Audit Evidence Table (All 6 Non-Browser Areas)

| Audit Area | Result | Verified Evidence |
| --- | --- | --- |
| 1. Phase Gating, Git Hygiene, Lovable Boundaries & Server Decoupling | `PASS` | `git diff c900d38 --stat` touches Phase 3 files only; `RULES_VERSION = 3` and core `v3` simulation files (`echoGrid.ts`, `ghostAI.ts`, `director.ts`, `playerModel.ts`, `replay.ts`) have zero diff; zero Phase 4–5 features leaked; `LOVABLE` block in `AGENTS.md`, `src/routeTree.gen.ts`, `supabase/migrations/`, and `drizzle/` untouched; `grep` confirms 0 `echo-grid-neon-survival` refs in repo source/CI and 0 `server/` client imports. |
| 2. Typecheck, Lint, Web SSR + Mobile Builds & `sw.js` Artifacts | `PASS` | `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, 0 errors/warnings), `npm run build` (exit 0, `.output/public/sw.js` 2250 B, 16 precache entries), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` 1715 B). |
| 3. Full Unit, UI, Wildcard Fuzzing, Determinism & Adversarial Code Audit | `PASS` | `npm run test` passed `12/12` files (`73/73` tests), including `tutorial.test.ts` (4 tests + 0 `Math.random`/DOM globals check), `sound.test.ts` (3 tests), `storage.test.ts` (3 tests), `determinism.test.ts` (6 tests), `onlineService.test.ts` (10 wildcard/versioning tests), and `echo-ui.test.tsx` (15 tests). Direct-to-board boot, 3-step tutorial isolation (no `activeRun`/`PlayerBrain`/`PlaytestTelemetry`/leaderboard pollution), Skip/Replay Tutorial, post-run handle prompt, `/?rival=` deep-link, HUD labels, danger tile hatching+icon, non-blocking 75ms `hitStop` + unmount cleanup, and secret-banner non-overlap verified. |
| 4. Offline `sw.js` & Static PWA Manifest Audit *(No Live Browser)* | `PASS` | `dist-mobile/sw.js` imports relative `./workbox-dcde9eb3`, precaches 10 relative URLs (`index.html`, `app.webmanifest`, icons, `assets/*`), and binds `NavigationRoute` to `index.html`; `public/app.webmanifest` & `dist-mobile/app.webmanifest` use `./` `start_url`/`scope`/icons; `src/engine/pwa.ts` + `pwa.test.ts` resolve `./sw.js` & `./`. |
| 5. Responsive CSS Cascade & jsdom UI Audit *(No Live Browser)* | `PASS` | `src/styles.css` places all Phase 3 base rules (lines 3172–3321) before `@media (max-width: 560px)` (3323–3442) and `@media (max-width: 400px)` (3444–3558); mobile board sizing (`width: min(100%, calc(100dvh - 276px))`, `6px` padding, `4px` gap) yields larger tiles on `390x844` and `360x800` with zero horizontal overflow; `{toast && !showSummary}` + `summary-secret-banner` prevents `#summary-title` overlap; `echo-ui.test.tsx` verifies all flows. |
| 6. Bot Benchmark Consistency & CI Status | `PASS` | `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` (`90.11s`) reproduces exact `v3` table (`79.6%` fixed-habit Read Acc, `1,783`/`892`/`568` top gem+graze medians, `60` gem-ignorer). `.github/workflows/{ci,deploy-web,build-apk}.yml` wire tests, builds, `sw.js`, and bot benchmarks cleanly. *(Live device/browser checks remain deferred in `PLAYTEST_CHECKLIST.md`.)* |

*(Previous Phase 2 Round 2 Audit passed with `TECH PASS` and 0 open bugs prior to Phase 3 unlock.)*
