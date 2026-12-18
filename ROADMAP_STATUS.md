# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 4 — Reasons to Come Back** |
| **Phase Gate Status** | `TECH PASS` *(Phase 4 Adversarial QA Round 2 passed — all 7/7 Round 1 bugs verified fixed; live browser checks deferred to `PLAYTEST_CHECKLIST.md`)* |
| **Rules Version** | `RULES_VERSION = 4` (`src/engine/echoGrid.ts` — bumped `3 -> 4` for deterministic `chapter` & `echo` modes + `status: "won"` / `maxPotBanked`; Flow/Daily/Rival scoring, Read, and Near-Miss Pot unchanged) |
| **Determinism Status** | **PASS (Core Engine + Chapters + Tutorial Pure)** — 0 `Math.random()` / 0 DOM globals in all 6 core simulation modules (`echoGrid.ts`, `ghostAI.ts`, `director.ts`, `playerModel.ts`, `replay.ts`, `chapters.ts`) + `tutorial.ts`; 3 pinned `v4` golden replays + Daily divergent-`PlayerBrain` gem isolation + `v1`/`v2`/`v3` rejection checks + Echo/Chapter determinism tests passing *(4 documented Edge/replay caveats below)* |
| **Last Updated** | 2026-12-18 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot + Playtest Telemetry) | `v2` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 2** | A Ghost That Really Reads You (The Read) | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 3** | First Minute & Game Feel | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 4** | Reasons to Come Back | `v4` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 5** | Online Server Verification & Launch | — | `UNLOCKED` (Phase 4 `TECH PASS`) |

---

## Determinism Audit Report (Phase 4 · `RULES_VERSION = 4`)

Audited core simulation modules: `src/engine/echoGrid.ts`, `src/engine/ghostAI.ts`, `src/engine/director.ts`, `src/engine/playerModel.ts`, `src/engine/replay.ts`, `src/engine/chapters.ts`.

### Verified Clean
- **Zero `Math.random()` inside turn logic:** All tile/spawn/tie-break randomness uses seeded FNV-1a (`hashSeed` / `deterministicTieBreak`) and `mulberry32`. Context Predictor counting, recency decay, Read guess commitment, chapter ghost-role isolation, and Echo phantom trajectory stepping are 100% deterministic.
  - Non-simulation `Math.random()` calls remain isolated outside core turn logic (`src/engine/storage.ts` fallback token/sync-code helpers — Phase 5 will harden sync codes — and `src/components/ProfileSetupModal.tsx` handle suggestion picker).
- **Zero DOM / browser globals inside core simulation:** Verified by automated static guardrail test in `src/engine/determinism.test.ts` (forbids `Math.random`, `window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `performance.now`, `Date.now`) across all 6 core modules including `src/engine/chapters.ts`.
- **Immutability verified:** Deep-freezing `GameState` before every `step()` and `getDangerMap()` call completes without throwing.
- **Hidden Read Guess & Daily Brain Isolation verified:** `getDangerMap(state)` produces identical output regardless of `pendingReadGuess`, and divergent `PlayerBrain` profiles on the same Daily seed produce byte-for-byte identical initial boards and successive signal/gem trajectories.
- **Golden Replays pinned (`src/engine/determinism.test.ts`, `RULES_VERSION = 4`):**
  - `golden-flow-medium-r3` (Flow Medium, 49 turns to death, score `716`, `187` pot banked, `39` pot lost, `125` max pot, `0` unbanked pot, 8 signals, ×4 flow, 15 grazes, `5/8` Reads, stateHash `971741936`)
  - `2026-12-14` (Daily Mode, 60 turns to death, score `1674`, `523` pot banked, `93` pot lost, `308` max pot, `0` unbanked pot, 11 signals, ×7 flow, 28 grazes, `8/10` Reads, stateHash `2844821219`; confirmed identical regardless of `playerBrain` input)
  - `golden-flow-hard-r3` (Flow Hard, 38 turns to death, score `316`, `8` pot banked, `96` pot lost, `56` max pot, `0` unbanked pot, 7 signals, ×4 flow, 11 grazes, `6/6` Reads, stateHash `3836693445`)
  - Rival Mode custom player + rival brain replay, Chapters `ch1`–`ch5`, and Race Your Echo (`~<packedEchoMoves>`) replay code round-trips verified deterministic across repeated runs.
- **Rules Versioning enforced:** `RULES_VERSION = 4` attached to `GameState`, `ReplayPayload`, `VerifiedRun`, `SavedActiveRun`, `PlayerProgress`, `PlaytestTelemetryStore`, and `v3.r4.<mode>.<seed>.<cfg>.<moves>[.<handle>][.~<echoMoves>]` replay codes (`v2` legacy, `v3.r1`, `v3.r2`, and `v3.r3` replay codes decode cleanly with their original `rulesVersion` and fail `verifyRun` under `RULES_VERSION = 4`).

### Documented Caveats for Phase 5 (Supabase Edge Function Verification)
1. **Node `Buffer` fallback in `src/engine/replay.ts`:** `bytesToBase64Url` / `base64UrlToBytes` prefer Web-standard `btoa`/`atob` (natively supported in Deno / Supabase Edge Functions) and only fall back to `Buffer`. When porting `replay.ts` into a strict Deno Edge Function TypeScript context in Phase 5, remove or guard the `Buffer` type reference.
2. **Compact `?r=` links omit `playerBrainSnapshot` & `rival`:** `Daily` mode always resets `playerBrainSnapshot` to `createDefaultBrain()`, so Daily `?r=` replays are 100% self-contained. `Flow`, `Lab`, and `Rival` runs depend on `playerBrainSnapshot` (and `rival`), so server-side verification must replay against the submitted/stored `brain_snapshot` (as `adaptive_runs` and `rival_challenges` already store) rather than a compact `?r=` string alone.
3. **Wall-clock default in `dailySeed(date = new Date())`:** `createGame` and `step` never call `Date.now()` / `new Date()`, but `dailySeed()` defaults to `new Date()` when no date argument is passed. Server/Edge callers should pass an explicit server UTC `Date` or explicit `seed`.
4. **ES2019+ stable sort reliance:** `ghostAI.ts` (`selectNextHunterRole`, `planHunterSquadMoves`) and `playerModel.ts` rely on ES2019+ deterministic insertion-order `Object.entries()` + stable `Array.prototype.sort` for equal-weight tie-breaks (consistent across V8/Node/Deno and JSC/Bun).

---

## Latest Bot Benchmark Table

**Command:** `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` *(177.55s)*
**Rules Version:** `v4` · **Runs/Bot:** `200` · **Turn Cap:** `300` · **Seeds:** deterministic (`bench-r4-<difficulty>-0000..0199`)

### Bot Benchmark — Rules v4 (200 runs/bot, 300-turn cap)

| Bot | Easy Median (% vs Top) | Medium Median (% vs Top) | Hard Median (% vs Top) |
| --- | ---: | ---: | ---: |
| Goes for gems | 1,233 (74.6%) | 653 (75.5%) | 564 (89.8%) |
| Goes for gems and takes near misses | 1,652 (100.0%) | 865 (100.0%) | 628 (100.0%) |
| Farms near misses, then cashes in | 898 (54.4%) | 539 (62.3%) | 421 (67.0%) |
| Ignores gems | 82 (5.0%) | 60 (6.9%) | 60 (9.6%) |
| Fixed-habit bot | 924 (55.9%) | 524 (60.6%) | 508 (80.9%) |
| Anti-habit / bait bot | 1,523 (92.2%) | 765 (88.4%) | 543 (86.5%) |

#### Easy Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 1,233 | 74.6% | 844–1,633 | 71 | 12 | 20 | 74.4% (1833/2463) | 0.0% |
| Goes for gems and takes near misses | 1,652 | 100.0% | 1,119–2,375 | 84 | 13 | 40 | 68.4% (2045/2988) | 0.0% |
| Farms near misses, then cashes in | 898 | 54.4% | 521–1,303 | 93 | 9 | 55 | 61.1% (2165/3543) | 0.0% |
| Ignores gems | 82 | 5.0% | 60–480 | 143 | 0 | 130 | 50.4% (2761/5478) | 5.0% |
| Fixed-habit bot | 924 | 55.9% | 617–1,365 | 68 | 10 | 17 | 81.6% (1851/2268) | 0.0% |
| Anti-habit / bait bot | 1,523 | 92.2% | 1,037–2,206 | 89 | 13 | 34 | 54.0% (1684/3116) | 0.0% |

#### Medium Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 653 | 75.5% | 447–917 | 55 | 8 | 17 | 75.5% (1463/1939) | 0.0% |
| Goes for gems and takes near misses | 865 | 100.0% | 604–1,314 | 62 | 9 | 32 | 68.8% (1520/2209) | 0.0% |
| Farms near misses, then cashes in | 539 | 62.3% | 388–799 | 62 | 5 | 32 | 57.6% (1355/2352) | 0.0% |
| Ignores gems | 60 | 6.9% | 60–271 | 72 | 0 | 47 | 48.1% (1360/2830) | 0.0% |
| Fixed-habit bot | 524 | 60.6% | 336–839 | 52 | 7 | 15 | 78.4% (1436/1831) | 0.0% |
| Anti-habit / bait bot | 765 | 88.4% | 537–1,070 | 61 | 9 | 24 | 52.0% (1141/2194) | 0.0% |

#### Hard Breakdown
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Read Acc | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 564 | 89.8% | 341–794 | 43 | 7 | 14 | 73.3% (1117/1523) | 0.0% |
| Goes for gems and takes near misses | 628 | 100.0% | 395–951 | 46 | 7 | 21 | 69.3% (1141/1647) | 0.0% |
| Farms near misses, then cashes in | 421 | 67.0% | 321–592 | 47 | 4 | 23 | 57.5% (1056/1837) | 0.0% |
| Ignores gems | 60 | 9.6% | 60–208 | 58 | 0 | 36 | 48.4% (1067/2203) | 0.0% |
| Fixed-habit bot | 508 | 80.9% | 303–727 | 44 | 7 | 16 | 77.8% (1185/1523) | 0.0% |
| Anti-habit / bait bot | 543 | 86.5% | 398–808 | 46 | 6 | 19 | 55.9% (935/1672) | 0.0% |

### Predictor Read Accuracy Summary — Rules v4

| Bot | Easy Read Acc | Medium Read Acc | Hard Read Acc | Combined Read Acc |
| --- | ---: | ---: | ---: | ---: |
| Goes for gems | 74.4% (1833/2463) | 75.5% (1463/1939) | 73.3% (1117/1523) | 74.5% (4413/5925) |
| Goes for gems and takes near misses | 68.4% (2045/2988) | 68.8% (1520/2209) | 69.3% (1141/1647) | 68.8% (4706/6844) |
| Farms near misses, then cashes in | 61.1% (2165/3543) | 57.6% (1355/2352) | 57.5% (1056/1837) | 59.2% (4576/7732) |
| Ignores gems | 50.4% (2761/5478) | 48.1% (1360/2830) | 48.4% (1067/2203) | 49.4% (5188/10511) |
| **Fixed-habit bot** *(>=60% gate)* | **81.6% (1851/2268)** | **78.4% (1436/1831)** | **77.8% (1185/1523)** | **79.5% (4472/5622)** |
| **Anti-habit / bait bot** | **54.0% (1684/3116)** | **52.0% (1141/2194)** | **55.9% (935/1672)** | **53.9% (3760/6982)** |

#### Phase 4 Gate & Balance Notes (`v4`)
- **Fixed-habit prediction gate passed:** Predictor achieves **79.5% combined Read accuracy** (`81.6%` Easy, `78.4%` Medium, `77.8%` Hard), well above the `>= 60%` gate, while `Anti-habit / bait bot` drops Read accuracy by **25.6 percentage points** (`53.9%`) and beats `Fixed-habit bot` on all difficulties.
- **Gems + Near-Miss hierarchy preserved:** `Goes for gems and takes near misses` remains #1 across Easy/Medium/Hard (`1,652` / `865` / `628`) while `Ignores gems` remains crushed (`82` / `60` / `60`).

---

## Last Builder Changes

**Phase:** Phase 4 — Reasons to Come Back
**Gameplay Rules:** `RULES_VERSION` bumped from `3` to `4` in `src/engine/echoGrid.ts` (`chapter` & `echo` modes, `status: "won"`, `maxPotBanked`; existing `flow`/`daily`/`rival` scoring, Read, and Near-Miss Pot unchanged).

### Modified & Added Files (22 total — zero Phase 5 leakage; zero edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`, or `LOVABLE` block)
1. **Shared-Seed Daily Run, 1 Counted Attempt & Shareable Chat Result Card (`src/engine/storage.ts`, `src/engine/replay.ts`, `src/server/onlineService.ts`, `docs/supabase-schema.sql`, `src/components/EchoGrid.tsx`, `src/components/RunSummarySheet.tsx`, `src/components/OnlineHubModal.tsx`):**
   - Verified `Daily` mode determinism across divergent `PlayerBrain` profiles (initial board & successive gem spawns byte-for-byte identical).
   - Enforced strict 1 counted Daily attempt per UTC date locally (`dailyAttemptsByDate`, `hasCompletedDailyToday`, `dailyCounted` in Playtest Telemetry, `markDailySubmittedOnline`), in `onlineService.ts` (`daily_runs` lookup + duplicate rejection), and in `docs/supabase-schema.sql` (`on conflict (id) do nothing`); re-entering Daily same day displays `Daily Attempt Complete · Practice Mode` without overwriting Daily bests or re-submitting scores.
   - Added `formatDailyShareCard` + shareable card preview & `Copy Result` buttons (with copy confirmation feedback) in `RunSummarySheet` (`data-testid="daily-share-card"`, `data-testid="copy-daily-result-btn"`) and `OnlineHubModal` (`data-testid="daily-hub-share-card"`, `data-testid="hub-copy-daily-result-btn"`).
2. **Short Progression Chapters (`src/engine/chapters.ts`, `src/engine/echoGrid.ts`, `src/engine/storage.ts`, `src/engine/sound.ts`, `src/components/EchoGrid.tsx`, `src/components/RunSummarySheet.tsx`):**
   - Created pure deterministic 5-stage Chapter catalog (`ch1` Stalker, `ch2` Interceptor, `ch3` Herder, `ch4` Predictor + The Read, `ch5` Boss combining full squad + Monoliths + The Read), sequential unlock & completion persistence (`PlayerProgress.chapters`), inline `.chapter-strip` selector, `.chapter-brief` goal tracker, and Chapter Clear + `Next Chapter` CTA.
3. **Race Your Echo Mode (`src/engine/echoGrid.ts`, `src/engine/replay.ts`, `src/engine/storage.ts`, `src/components/BoardStage.tsx`, `src/components/EchoGrid.tsx`):**
   - Added deterministic `"echo"` mode where an active Player Echo phantom (`traceEchoTrajectory`, `echoPhantom`, visible `.echo-trail-hazard` tiles & `data-testid="echo-phantom-entity"`) replays your `lastCompletedRun` trajectory (or `DEFAULT_ECHO_FALLBACK_MOVES` seeded fallback when no prior run exists), round-trips deterministically through `encodeReplayCode` / `decodeReplayCode` (`~<packedEchoMoves>`), and records `echoRacesCompleted` / `bestEchoTurns`.
4. **Goal-Based Unlocks for Themes, Sigils & Colors + Progression Gating (`src/engine/storage.ts`, `src/components/StudioDrawer.tsx`, `src/components/ProfileSetupModal.tsx`, `src/components/ProfileModal.tsx`, `src/components/GuideModal.tsx`, `src/components/RunSummarySheet.tsx`, `src/styles.css`):**
   - Added `aurora` theme (`[data-theme="aurora"]`), `SIGIL_DEFINITIONS`, `COLOR_DEFINITIONS`, and `getCosmeticCatalog` unlocking themes, sigils, and colors from concrete goals (starter defaults unlocked Turn 1; lock badges & progress labels shown in Studio & Profile Setup and persisted across reloads).
   - Focused new players on core modes (`Flow`, `Daily`, `Chapters`, `Echo`) while hiding Secrets pop-ups/trackers, `Lab` / `Zen` mode pills, and Playstyle DNA / Player Types panels until unlocked (`runsPlayed >= 3` or `ch5` clear) OR enabled via `"Show Advanced (Lab, Secrets & DNA)"` (`data-testid="toggle-show-advanced"`).
5. **Tests & Builds (`src/engine/chapters.test.ts`, `src/engine/echoGrid.test.ts`, `src/engine/determinism.test.ts`, `src/engine/storage.test.ts`, `src/server/onlineService.test.ts`, `src/test/echo-ui.test.tsx`):**
   - Added unit + jsdom integration tests for all 5 Chapters, Race Your Echo mode & replay round-trip, Daily divergent-brain gem equality + 1-attempt lock + shareable chat result card copy feedback, goal cosmetic unlocks, and Advanced/Secrets/Lab/DNA gating (**13/13 test files, 83/83 tests passing**).
   - **Pre-Handoff Verification:** `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, 0 errors/warnings), `npm run test` (exit 0, `13/13` files, `83/83` tests), `npm run build` (exit 0, `.output/public/sw.js` 2250 B), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` 1715 B, relative `./workbox-dcde9eb3` & relative precache entries), static hygiene checks clean, and full 200-run/300-turn bot benchmark complete (`177.55s`).

### Phase 4 QA Remediation (Round 1 — 7/7 Bugs Fixed)
- **Bug #1 (`src/components/BoardStage.tsx`):** Removed duplicated `{game.echoPhantom}` SVG block from inside `<svg className="tile-danger-icon" viewBox="0 0 24 24">`, keeping Echo phantom trail/preview SVG exclusively in `.ribbon-layer`.
- **Bug #2 (`src/components/EchoGrid.tsx`):** Updated the HUD Rewind button visibility predicate to render whenever `displayedGame.mode !== "zen" && !displayedGame.mutators.purist && (displayedGame.rewindsLeft > 0 || displayedGame.rewindsUsed > 0 || (displayedGame.mode === "chapter" && displayedGame.chapterId ? getChapterById(displayedGame.chapterId).initialRewinds > 0 : DIFFICULTY_CONFIGS[displayedGame.difficulty].initialRewinds > 0))` so Chapter 5 Boss (`initialRewinds: 1`) displays and uses its 1 rewind cleanly while keeping the Read-reveal rewind lock intact.
- **Bug #3 (`src/styles.css`):** Added `position: relative;` (and `.locked` states) to `.sigil-choice` and `.hue-swatch` plus `pointer-events: none;` on `.cosmetic-lock-pill` before `@media (max-width: 560px)` so lock pills anchor inside their respective sigil buttons.
- **Bug #4 (`src/engine/storage.ts`, `src/components/ProfileSetupModal.tsx`, `src/components/EchoGrid.tsx`):** Added `sanitizeUnlockedTheme` and reconciled `prefs.theme` against `progress.unlockedThemes` on hydration, effect application, and `updatePrefs`; restricted `avatarGlyph`/`avatarHue` legacy grandfathering in `loadProgress()` strictly to `storedRulesVersion < 4` while sanitizing locked `v4` equipped sigils/colors back to starter defaults; removed `|| glyph === item.id` / `|| hue === c.hue` lock bypasses and clamped initial state in `ProfileSetupModal.tsx`; guarded `onSelectCosmetic` and `syncProfileToSupabase` against locked sigils/colors.
- **Bug #5 (`src/engine/storage.ts`):** Isolated `recordRunProgress()` for Daily mode so intermediate `!finished` steps and Practice runs after `hasCompletedDailyToday(current, state.seed)` never mutate `bests.dailyByDate`, `bestSignals.dailyByDate`, `bestRunReplay.dailyByDate`, or `dailyStreak`; Daily bests, streak, and `dailyAttemptsByDate[seed]` are now recorded atomically only on `finished && state.turn > 0` for the uncompleted Daily attempt.
- **Bug #6 (`src/components/EchoGrid.tsx`):** Filtered secret themes (`!def.secret || allowSecretsNow`) in the mid-run unlock toast branch so Konami/Stillness secret theme names do not toast while Secrets/Advanced are gated.
- **Bug #7 (`src/components/EchoGrid.tsx`, `src/routes/index.tsx`):** Passed `practice: summaryMeta.dailyCounted === false` into `buildShareCard()` for Daily runs in `onShareCard`, and passed `decoded.options` + `decoded.echoMoves` (`echoIsFallback: false`) into `verifyRun()` in `src/routes/index.tsx` for accurate `?r=` Echo/Chapter SSR `<meta>` verification.
- **Remediation Regression Tests & Verification (`src/engine/storage.test.ts`, `src/test/app-routing.test.tsx`, `src/test/echo-ui.test.tsx`):** Added 7 regression tests covering all 7 fixes. Verified `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run test` (**13/13 files, 90/90 tests**), `npm run build` (exit 0, `.output/public/sw.js` 2.2 KB), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` 1.7 KB with relative `./workbox-dcde9eb3` and relative precache entries), static hygiene checks clean, and `src/engine/{echoGrid,ghostAI,director,playerModel}.ts` untouched (`RULES_VERSION` stays `4`).

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | `TECH PASS` *(Round 2 Adversarial QA — all 7/7 Round 1 Open Bugs verified resolved; live browser disabled per user directive)* |
| **Phase Audited** | Phase 4 — Reasons to Come Back |
| **Auditor** | `qa-tester` *(Adversarial QA Subagent — non-browser mode)* |
| **Audit Date / Commit** | 2026-12-18 *(based on `97522df` + uncommitted Phase 4 working tree)* |

### 6-Area Audit Summary (Non-Browser Mode)

| Audit Area | Status | Verified Evidence |
| --- | --- | --- |
| **1. Phase Gating, Git Hygiene, Lovable Boundaries, Legacy Refs & Server Decoupling** | `PASS` | `git diff 97522df --stat` (23 modified tracked files incl. `ROADMAP_STATUS.md` + 2 new chapter files `chapters.ts`/`chapters.test.ts`) strictly scoped to Phase 4 with zero Phase 5 leakage (`supabase/functions/` absent; `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts` untouched; `<!-- LOVABLE:BEGIN --> ... <!-- LOVABLE:END -->` intact in `AGENTS.md`; 0 `echo-grid-neon-survival` matches; 0 `server/` imports in `src/components`, `src/routes`, `src/engine`, or `mobile`). |
| **2. Typecheck, Lint, Web SSR + Mobile Builds & `sw.js` Artifacts** | `PASS` | `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0, zero warnings/errors), `npm run build` (exit 0, `.output/public/sw.js` 2,250 B + `workbox-9e56adfa.js` generated), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` 1,715 B + `workbox-dcde9eb3.js` generated). |
| **3. Adversarial Code Audit, Regression Checks & Full Test Suite** | `PASS` | `npm run test` passed **13/13** files (**90/90** tests, 0 skipped), including `RULES_VERSION = 4` enforcement, Daily divergent-`PlayerBrain` isolation, Chapters 1–5, Race Your Echo round-trip, wildcard fuzzing (`onlineService.test.ts`), and all 7 Round 1 bug fixes verified by code inspection + regression tests (`BoardStage.tsx`, `EchoGrid.tsx`, `storage.ts`, `ProfileSetupModal.tsx`, `routes/index.tsx`, `styles.css`). |
| **4. Offline `sw.js` & Static PWA Manifest Audit *(No Live Browser)*** | `PASS` | `dist-mobile/sw.js` imports relative `./workbox-dcde9eb3`, precaches relative entries (`index.html`, `app.webmanifest`, icons, hashed `assets/index-*.{css,js}`), and binds `NavigationRoute` to `index.html`; `dist-mobile/index.html` and `public/app.webmanifest` use `./` relative URLs; `src/engine/pwa.ts` + `pwa.test.ts` verified. *(Live airplane-mode reload remains deferred to `PLAYTEST_CHECKLIST.md`.)* |
| **5. Responsive CSS Cascade & jsdom UI Audit *(No Live Browser)*** | `PASS` | `echo-ui.test.tsx` (**22/22**) and `app-routing.test.tsx` (**2/2**) pass. Verified in `src/styles.css` that `.sigil-choice` (`line 2394`) and `.hue-swatch` (`line 2425`) have `position: relative` before `@media (max-width: 560px)` (`line 3616`) and `@media (max-width: 400px)` (`line 3741`), `.cosmetic-lock-pill` uses `pointer-events: none` (`line 3605`), `.cosmetic-goal-grid` uses `minmax(0, 1fr)`, and Phase 4 rules precede responsive `@media` overrides. *(Live `390x844` / `360x800` visual check deferred to `PLAYTEST_CHECKLIST.md`.)* |
| **6. Bot Benchmark Reproducibility & CI** | `PASS` | `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` (`104.07s`) reproduced the `v4` table **identically** (`Goes for gems + near misses` #1 at `1,652`/`865`/`628`, `Ignores gems` at `82`/`60`/`60`, `Fixed-habit` Read Acc `79.5%` combined [`81.6%`/`78.4%`/`77.8%`], `Anti-habit` Read Acc `53.9%`). `.github/workflows/{ci,deploy-web,build-apk}.yml` cleanly wired; `gh run list --limit 5` shows remote `origin/main` workflows (local Phase 0–4 commits unpushed). |

### Open Bugs

None *(All 7 Round 1 Open Bugs independently verified resolved in Round 2).*
