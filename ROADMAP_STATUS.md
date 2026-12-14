# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 0 — Fix the Base + Determinism Audit** |
| **Phase Gate Status** | `PASS` *(Phase 0 signed off by Adversarial QA Tester across all 6 audit areas — Phase 1 `UNLOCKED`)* |
| **Rules Version** | `RULES_VERSION = 1` (`src/engine/echoGrid.ts`) |
| **Determinism Status** | **PASS (Core Engine Pure)** — 0 `Math.random()` / 0 DOM globals in core simulation; 3 pinned golden replays + deep-freeze immutability tests passing *(4 documented Edge/replay caveats below)* |
| **Last Updated** | 2026-12-14 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot) | — | `UNLOCKED` (Phase 0 `TECH PASS`) |
| **Phase 2** | A Ghost That Really Reads You (The Read) | — | `LOCKED` (gated on Phase 1 `PASS`) |
| **Phase 3** | First Minute & Game Feel | — | `LOCKED` (gated on Phase 2 `PASS`) |
| **Phase 4** | Reasons to Come Back | — | `LOCKED` (gated on Phase 3 `PASS`) |
| **Phase 5** | Online Server Verification & Launch | — | `LOCKED` (gated on Phase 4 `PASS`) |

---

## Determinism Audit Report (Phase 0)

Audited core simulation modules: `src/engine/echoGrid.ts`, `src/engine/ghostAI.ts`, `src/engine/director.ts`, `src/engine/playerModel.ts`, `src/engine/replay.ts`.

### Verified Clean
- **Zero `Math.random()` inside turn logic:** All tile/spawn/tie-break randomness uses seeded FNV-1a (`hashSeed` / `deterministicTieBreak`) and `mulberry32`.
  - Non-simulation `Math.random()` calls are isolated outside core turn logic (`src/engine/storage.ts` fallback token/sync-code helpers — Phase 5 will harden sync codes — and `src/components/ProfileSetupModal.tsx` handle suggestion picker).
- **Zero DOM / browser globals inside core simulation:** Verified by automated static guardrail test in `src/engine/determinism.test.ts` (forbids `Math.random`, `window`, `document`, `localStorage`, `sessionStorage`, `navigator`, `performance.now`, `Date.now`).
- **Immutability verified:** Deep-freezing `GameState` before every `step()` and `getDangerMap()` call completes without throwing.
- **Golden Replays pinned (`src/engine/determinism.test.ts`):**
  - `golden-flow-medium-r1` (Flow Medium, 80 turns, score `984`, 6 signals, ×5 flow, 70 grazes, stateHash `1925370328`)
  - `2026-12-14` (Daily Mode, 62 turns to death, score `1287`, 6 signals, ×6 flow, 40 grazes, stateHash `145255196`; confirmed identical regardless of `playerBrain` input)
  - `golden-flow-hard-r1` (Flow Hard, 60 turns, score `1116`, 7 signals, ×3 flow, 50 grazes, stateHash `2500792653`)
  - Rival Mode custom player + rival brain replay verified identical across repeated executions.
- **Rules Versioning enforced:** `RULES_VERSION = 1` attached to `GameState`, `ReplayPayload`, `VerifiedRun`, `SavedActiveRun`, and `v3.r1.<mode>.<seed>.<cfg>.<moves>[.<handle>]` replay codes (legacy `v2` codes decode as `rulesVersion: 1`; mismatched versions are rejected cleanly).

### Documented Caveats for Phase 5 (Supabase Edge Function Verification)
1. **Node `Buffer` fallback in `src/engine/replay.ts` (lines 76 & 92):** `bytesToBase64Url` / `base64UrlToBytes` prefer Web-standard `btoa`/`atob` (natively supported in Deno / Supabase Edge Functions) and only fall back to `Buffer`. When porting `replay.ts` into a strict Deno Edge Function TypeScript context in Phase 5, remove or guard the `Buffer` type reference.
2. **Compact `?r=` links omit `playerBrainSnapshot` & `rival`:** `Daily` mode always resets `playerBrainSnapshot` to `createDefaultBrain()`, so Daily `?r=` replays are 100% self-contained. `Flow`, `Lab`, and `Rival` runs depend on `playerBrainSnapshot` (and `rival`), so server-side verification must replay against the submitted/stored `brain_snapshot` (as `adaptive_runs` and `rival_challenges` already store) rather than a compact `?r=` string alone.
3. **Wall-clock default in `dailySeed(date = new Date())`:** `createGame` and `step` never call `Date.now()` / `new Date()`, but `dailySeed()` defaults to `new Date()` when no date argument is passed. Server/Edge callers should pass an explicit server UTC `Date` or explicit `seed`.
4. **ES2019+ stable sort reliance:** `ghostAI.ts` (`selectNextHunterRole`, `planHunterSquadMoves`) and `playerModel.ts` rely on ES2019+ deterministic insertion-order `Object.entries()` + stable `Array.prototype.sort` for equal-weight tie-breaks (consistent across V8/Node/Deno and JSC/Bun).

---

## Latest Bot Benchmark Table

**Command:** `bun --bun run bench:bots` *(executed locally via Node 24 wrapper `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard`)*
**Rules Version:** `v1` · **Runs/Bot:** `200` · **Turn Cap:** `300` · **Seeds:** deterministic (`bench-r1-<difficulty>-0000..0199`)

### Summary (Median Score & % vs Top Bot)

| Bot | Easy Median (% vs Top) | Medium Median (% vs Top) | Hard Median (% vs Top) |
| --- | ---: | ---: | ---: |
| Goes for gems | 3,140 (78.1%) | 1,525 (82.3%) | 782 (79.8%) |
| Goes for gems and takes near misses | 4,018 (100.0%) | 1,852 (100.0%) | 980 (100.0%) |
| Farms near misses, then cashes in | 2,889 (71.9%) | 1,347 (72.7%) | 764 (78.0%) |
| Ignores gems | 2,010 (50.0%) | 1,280 (69.1%) | 620 (63.3%) |

### Per-Difficulty Breakdown

#### Easy
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 3,140 | 78.1% | 2,450–3,798 | 244 | 21 | 136 | 25.0% |
| Goes for gems and takes near misses | 4,018 | 100.0% | 3,370–4,956 | 295 | 21 | 227 | 47.0% |
| Farms near misses, then cashes in | 2,889 | 71.9% | 2,391–3,269 | 300 | 19 | 216 | 58.5% |
| Ignores gems | 2,010 | 50.0% | 1,705–2,261 | 300 | 0 | 281 | 83.0% |

#### Medium
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 1,525 | 82.3% | 1,065–2,053 | 110 | 11 | 58 | 0.5% |
| Goes for gems and takes near misses | 1,852 | 100.0% | 1,377–2,354 | 127 | 11 | 96 | 0.5% |
| Farms near misses, then cashes in | 1,347 | 72.7% | 934–1,791 | 137 | 10 | 96 | 0.0% |
| Ignores gems | 1,280 | 69.1% | 734–1,778 | 169 | 0 | 161 | 10.0% |

#### Hard
| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goes for gems | 782 | 79.8% | 442–1,202 | 61 | 5 | 32 | 0.0% |
| Goes for gems and takes near misses | 980 | 100.0% | 588–1,533 | 68 | 5 | 47 | 0.0% |
| Farms near misses, then cashes in | 764 | 78.0% | 532–1,192 | 62 | 4 | 42 | 0.0% |
| Ignores gems | 620 | 63.3% | 380–1,070 | 78 | 0 | 61 | 1.0% |

> **Baseline Balance Takeaway (Pre-Phase 1):** Under `RULES_VERSION = 1`, `Ignores gems` earns **50.0% (Easy)**, **69.1% (Medium)**, and **63.3% (Hard)** of the top bot's median score while collecting **0 signals**. This establishes the exact pre-Phase-1 baseline before introducing the near-miss pot.

---

## Last Builder Changes

**Phase:** Phase 0 (Part A Agent Infrastructure + Part B "Fix the Base" & Determinism Audit)
**Gameplay Changes:** None (strictly Phase 0 — zero Phase 1–5 gameplay features implemented).

### Part A — Agent Infrastructure & Tracker
1. Updated `AGENTS.md` (preserving `<!-- LOVABLE:BEGIN --> ... <!-- LOVABLE:END -->` verbatim) with accurate frontend/PWA + standalone Supabase architecture and the 5 hard laws (phase gating, one rule change at a time + `RULES_VERSION` + bot reruns, Lovable git safety, living `ROADMAP_STATUS.md` updates, builder/tester separation).
2. Created `ROADMAP_STATUS.md` (this tracker).
3. Created `.agents/skills/echo-grid-balancer/SKILL.md` documenting exact headless bot benchmark commands and paste-ready markdown output format.
4. Created `.agents/skills/echo-grid-qa-tester/SKILL.md` defining the adversarial QA Tester's read-only boundary and full verification checklist.
5. Created `.agents/workflows/verify-phase.md` (`/verify-phase`) as a single repeatable verification runbook.

### Part B — Phase 0 Fixes & Automation
1. **Fixed Web SSR Build:** Moved `playerToRivalProfile` from `src/server/onlineService.ts` to `src/engine/supabaseClient.ts` and updated `src/components/EchoGrid.tsx` to import it from `../engine/supabaseClient` (resolving TanStack Start `import-protection` build error).
2. **Offline Service Worker Bundling & Relative Registration:** Added `VitePWA` to `vite.mobile.config.ts` (generating `dist-mobile/sw.js` with relative `./workbox-*.js`, relative precache manifest, and `index.html` offline navigation fallback) and updated `src/engine/pwa.ts` (`resolveServiceWorkerPaths`) to register `./sw.js` with scope `./` and cache relative `./` page URLs. Added unit test `src/engine/pwa.test.ts`.
3. **Removed Legacy `echo-grid-neon-survival` Links:** Updated `.github/workflows/deploy-web.yml`, `.github/workflows/build-apk.yml` (`VITE_PUBLIC_APP_URL: "https://shad0wzi.github.io/echo-grid/"`), and `README.md` (`https://github.com/ShAd0wZi/echo-grid.git`).
4. **Hardened Rival Handle Lookup Against Wildcards:** Added `normalizeLookupHandle` and `escapePostgrestLikePattern` in `src/server/onlineService.ts` so `_`, `%`, `*`, `\`, and non-handle punctuation cannot act as SQL/PostgREST wildcards in `fetchOnlinePlayerByHandle` or `fetchOnlinePlayers`, plus exact case-insensitive defense-in-depth verification. Updated `EchoGrid.tsx` deep-link handling to avoid silently stripping invalid wildcard chars into another handle. Added fuzzing tests in `src/server/onlineService.test.ts`.
5. **Added `RULES_VERSION = 1`:** Exported `RULES_VERSION` in `src/engine/echoGrid.ts`; attached `rulesVersion` to `GameState`, `ReplayPayload`, `VerifiedRun`, `SavedActiveRun`, and `v3.r<N>` encoded replay codes (`src/engine/replay.ts`, `src/engine/storage.ts`, `src/components/EchoGrid.tsx`, `src/routes/index.tsx`), with backward-compatible `v2` decoding and mismatch rejection.
6. **Determinism Audit & Golden Replays:** Added `src/engine/determinism.test.ts` with 3 pinned golden replays, Daily brain-isolation test, Rival replay test, deep-freeze immutability check, `RULES_VERSION` enforcement tests, and static engine purity guardrails. Also fixed `.env.local` leakage in `src/server/dailyService.test.ts` via `vi.stubEnv`.
7. **Headless Bot Benchmarks & CI Wiring:** Added `scripts/bot-benchmark.ts`, universal Bun/Node launcher `scripts/run-bot-benchmark.mjs`, `bench:bots` script in `package.json`, `.github/workflows/ci.yml` (typecheck, lint, tests, web + mobile builds + `sw.js` assertions, 200-run bot benchmark summary, and zero legacy link check), and test + `sw.js` checks in `.github/workflows/deploy-web.yml`.

### Phase 0 QA Remediation (5/5 Bugs Resolved)
1. **[HIGH] Fixed ESLint / Prettier trailing-newline errors:** Formatted `scripts/run-bot-benchmark.mjs`, `src/engine/pwa.test.ts`, and `src/server/onlineService.test.ts`; verified `eslint .` exits `0` with zero errors/warnings.
2. **[MEDIUM] Hardened `fetchOnlinePlayers` search against wildcards/punctuation:** Updated `src/server/onlineService.ts` so non-empty searches (after trimming whitespace and an optional leading `@`) must strictly match `/^[a-zA-Z0-9_-]{1,14}$/`, returning `{ status, players: [] }` immediately without querying Supabase on disallowed characters (`%`, `*`, `\`, `.`, `,`, `(`, `)`, `@`, etc.). Added unit tests in `src/server/onlineService.test.ts`.
3. **[LOW] Fixed legacy `SavedActiveRun` version check:** Updated `src/engine/storage.ts` (`loadActiveRun`) to check `(saved.rulesVersion ?? 1) !== RULES_VERSION` so pre-Phase-0 saved runs without `rulesVersion` are cleanly discarded once `RULES_VERSION` bumps in Phase 1.
4. **[LOW] Rival deep-link & determinism polish:** Moved `normalizeLookupHandle` to `src/engine/supabaseClient.ts` (re-exported from `src/server/onlineService.ts` to keep client builds free of `src/server/` imports), gated rival OG metadata in `src/routes/index.tsx` and `pendingRivalHandle` / onboarding copy in `src/components/EchoGrid.tsx` on valid normalized handles (safely toasting invalid links), added `Date.now` to `forbiddenPatterns` in `src/engine/determinism.test.ts`, and corrected the `src/engine/replay.ts` `Buffer` caveat lines to `76 & 92`.
5. **[LOW] Mobile modal CSS & form attribute polish (`390x844` & `360x800`):** Updated `.tab-bar` in `src/styles.css` to `grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr)` (2 equal columns on Profile Setup, 3 equal columns on Online Arena/Studio), added `flex-shrink: 0` to `.icon-btn` and `.sheet-header .icon-btn`, tuned `@media (max-width: 400px)` `.topbar`/`.top-actions` spacing so `ECHO` + 6 icons (including PWA Install) stay on one row at `360x800`, and added `name`/`autoComplete`/`id` attributes to inputs in `src/components/ProfileSetupModal.tsx` (`username`/`off`) and `src/components/OnlineHubModal.tsx`.

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | **`PASS`** *(All 6 audit areas passed and all 5 prior Phase 0 bugs independently verified fixed — Phase 1 `UNLOCKED`)* |
| **Phase Audited** | Phase 0 — Fix the Base + Determinism Audit (Remediation Re-Audit) |
| **Auditor** | Adversarial QA Tester Agent (`.agents/skills/echo-grid-qa-tester/SKILL.md`) |
| **Audit Date / Commit** | 2026-12-14 · Base `7a56afa` + uncommitted Phase 0 working tree *(CLI checks run on Node `v22.24.0`; live browser checks executed in Brave via `chrome_devtools` MCP)* |
| **Open Bugs** | `None` *(all 5 bugs from initial Phase 0 audit verified resolved)* |

### Audit Checklist Summary (6 Areas — Re-Audit)

| # | Audit Area | Status | Evidence |
| --- | --- | --- | --- |
| 1 | **Phase Gating, Git Hygiene, Legacy Refs & Server Decoupling** | **PASS** | Zero Phase 1–5 gameplay features leaked. Lovable block (`<!-- LOVABLE:BEGIN --> ... <!-- LOVABLE:END -->`) intact in `AGENTS.md`; no hand edits to `supabase/migrations/`, `drizzle/`, or `src/routeTree.gen.ts`. Zero `echo-grid-neon-survival` links across `README.md`, `.github/workflows/`, `src/`, `mobile/`, and `scripts/`. Both `playerToRivalProfile` and `normalizeLookupHandle` cleanly live in `src/engine/supabaseClient.ts`; zero `src/server/` imports inside `src/components`, `src/routes`, `src/engine`, or `mobile`. |
| 2 | **Web + Mobile Production Builds, Typecheck, Lint & `sw.js` Artifacts** | **PASS** | `npx tsc --noEmit`: exit `0`. `npm run lint` (`eslint .`): exit `0` (**0 errors, 0 warnings** — Bug #1 fixed). Clean `npm run build`: exit `0` (generated `.output/public/sw.js` + `workbox-9e56adfa.js`, zero `import-protection` errors). Clean `npm run build:mobile`: exit `0` (generated `dist-mobile/sw.js` importing `./workbox-dcde9eb3`, relative precache manifest for `index.html`, `app.webmanifest`, `assets/index-CmbGX6fB.css`, `assets/index-BX5vzGTK.js`, and icons, plus `NavigationRoute` bound to `"index.html"`). |
| 3 | **Unit, UI, Wildcard Fuzzing, Determinism & Golden Replays** | **PASS** | `npm run test`: **9/9 test files, 43/43 tests passing** (`28.05s`). Independent adversarial fuzz harness verified all 21 hostile payloads (`%`, `*`, `%%`, `**`, `\`, `@`, `@%`, `@*`, `@@Maya`, `Ma%ya`, `Maya*`, `M*ya`, `a.b`, `a,b`, `a(b)`, `a)b`, SQLi, newline, null, overlong, `@ `) return empty results with **0 Supabase `fetch` calls** in both `fetchOnlinePlayers` and `fetchOnlinePlayerByHandle`, while literal `_` handles (`M_ya`, `____`) escape properly and never match `Maya` (Bug #2 fixed). Verified `loadActiveRun` (`src/engine/storage.ts:774`) normalizes missing `rulesVersion` to `1` (`(saved.rulesVersion ?? 1) !== RULES_VERSION`, Bug #3 fixed). Verified `Route.options.head` (`src/routes/index.tsx:17-18`) returns default OG metadata on `/?rival=%%%` and `/?rival=*`, `determinism.test.ts:320` guards `Date.now`, and `ROADMAP_STATUS.md:50` accurately cites `src/engine/replay.ts` lines `76 & 92` (Bug #4 fixed). |
| 4 | **Offline `sw.js` Reload Test & `/?rival=%%%` (Browser Subagent)** | **PASS** | Freshly rebuilt `dist-mobile/` (`index-BX5vzGTK.js`, `index-CmbGX6fB.css`) served at `http://127.0.0.1:4179/echo-grid/` in Brave. Active SW registered at `http://127.0.0.1:4179/echo-grid/sw.js` with scope `/echo-grid/` (zero 404s for root `/sw.js`), precaching all 10 entries. Under DevTools **Offline** emulation, reload served HTML/JS/CSS from SW (`transferSize: 0`, HTTP `200`, `workerStart: 17.2ms`), rendered the 6×6 board, and played 4 keyboard moves (`ArrowUp`, `ArrowRight`, `ArrowDown`, `ArrowLeft`; `(3,4)->(3,3)->(4,3)->(4,4)->(3,4)`, countdown `8->4`) with **0 console errors**. Live `/?rival=%25%25%25` verified pre-onboarding (no `@%%%` leaked into Profile Setup modal + `"Invalid rival link handle."` toast) and post-onboarding (`"Invalid rival link handle."` toast, `activeMode: "flow"`, `activeRival: null`, 0 errors). |
| 5 | **Mobile Viewport Layout Check (`390x844` & `360x800`, Browser Subagent)** | **PASS** | Audited both `390x844` (iPhone) and `360x800` (Android) live in Brave across Profile Setup, Main Board, and Online Arena (Bug #5 fixed): `scrollWidth === innerWidth` (`390` and `360`, 0px horizontal overflow), `.tab-bar` renders 2 equal single-line columns on Profile Setup (`147px × 2` at `390x844`, `132px × 2` at `360x800`) and 3 equal columns on Online Arena, `.sheet-header .icon-btn` ("Close Online Arena") renders crisp **`44×44`** at both viewports, `.topbar` fits `ECHO` + all 6 `.top-actions` icons (including Install) on **one single row** (`y: 12..48`, `23.98px` clearance at `360x800`, 0 overlaps), and all form inputs carry valid `id`/`name`/`autocomplete` (`username`/`off`) with **0 console errors, 0 warnings, and 0 DevTools issues**. |
| 6 | **Bot Benchmark Consistency & CI Status** | **PASS** | `npm run bench:bots` (200 runs/bot, 300-turn cap, Easy/Medium/Hard) completed in `121.22s` on Node `v22.24.0` with **100% identical** medians, IQRs, turns, signals, grazes, and cap survival rates to the baseline table above. `.github/workflows/ci.yml`, `deploy-web.yml`, and `build-apk.yml` are properly wired (tests, lint, web + mobile builds, `sw.js` checks, bot benchmark, zero legacy links) and all local CI gates exit `0` *(Phase 0 commits ready to commit & push to `main`)*. |

### Open Bugs (Phase 0)

None. All 5 bugs from the initial Phase 0 audit are independently verified fixed.

