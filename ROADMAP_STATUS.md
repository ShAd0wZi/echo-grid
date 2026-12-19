# Echo Grid — Roadmap Status & Phase Gate Tracker

> **Living State Contract:** Every Builder task and every Adversarial QA Tester audit MUST update this file before finishing.
> **Phase Gate Law:** Zero code for Phase `N+1` until Phase `N` is marked **`PASS`** by the separate Tester Agent below.

---

## Live Status Summary

| Field | Value |
| --- | --- |
| **Current Phase** | **Phase 5 — Online Security & Launch Readiness** |
| **Phase Gate Status** | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Rules Version** | `RULES_VERSION = 4` (`src/engine/echoGrid.ts` — unchanged from Phase 4; Phase 5 changes online security, verification, sync codes, Habit Duels, and launch packaging only) |
| **Determinism Status** | **PASS (Core Engine + Chapters + Tutorial + Edge Function Verifier Pure)** — 0 `Math.random()` / 0 DOM globals / 0 Node `Buffer` in core simulation & `supabase/functions/verify-run/{handler,index}.ts`; 3 pinned `v4` golden replays + Daily divergent-`PlayerBrain` gem isolation + `v1`/`v2`/`v3` rejection checks + RFC 4648 base64url fallback + Echo/Chapter determinism tests passing |
| **Last Updated** | 2026-12-19 |

---

## Phase Gate Table

| Phase | Scope | Rules Version | Status |
| --- | --- | --- | --- |
| **Phase 0** | Fix the Base + Determinism Audit + Agent Infra | `v1` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 1** | Make Gems Matter (Near-Miss Pot + Playtest Telemetry) | `v2` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 2** | A Ghost That Really Reads You (The Read) | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 3** | First Minute & Game Feel | `v3` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 4** | Reasons to Come Back | `v4` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |
| **Phase 5** | Online Security & Launch Readiness | `v4` | `TECH PASS` *(Human Playtest: `PENDING` in `PLAYTEST_CHECKLIST.md`)* |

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

### Documented Caveats for Edge Function Verification (`RULES_VERSION = 4`)
1. **Deno-Pure `src/engine/replay.ts` (Fixed in Phase 5):** Removed Node `Buffer` fallback in `bytesToBase64Url` / `base64UrlToBytes` in favor of Web-standard `btoa`/`atob` + pure RFC 4648 base64url encoder/decoder. Verified Deno/Web compatible across `replay.ts` and `supabase/functions/verify-run/{handler,index}.ts` (with `deno.json` enabling `sloppy-imports`).
2. **Compact `?r=` links omit `playerBrainSnapshot` & `rival`:** `Daily` mode always resets `playerBrainSnapshot` to `createDefaultBrain()`, so Daily `?r=` replays are 100% self-contained. `Flow` and `Rival` Edge submissions verify against the submitted `brainSnapshot` / DB-authoritative `players.brain_json` + `best_adaptive_score`.
3. **Wall-clock default in `dailySeed(date = new Date())`:** `createGame` and `step` never call `Date.now()` / `new Date()`, and `supabase/functions/verify-run/handler.ts` checks `isAllowedDailySeedAt(seed, nowMs)` using explicit server time (`env.now ?? new Date()`).
4. **ES2019+ stable sort reliance:** `ghostAI.ts` (`selectNextHunterRole`, `planHunterSquadMoves`) and `playerModel.ts` rely on ES2019+ deterministic insertion-order `Object.entries()` + stable `Array.prototype.sort` for equal-weight tie-breaks (consistent across V8/Node/Deno and JSC/Bun).

---

## Latest Bot Benchmark Table

**Command:** `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` *(109.16s)*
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

**Latest UI/UX Update (2026-12-19):** Replaced the game screen presentation with the “Playable Score” direction while preserving gameplay and simulation behavior.
- Reworked `src/components/EchoGrid.tsx` and `src/styles.css` into a centered, board-led desktop layout with a compact, labeled hunter-intent readout and a board-first portrait layout; refreshed typography, colors, theme presentation, score cadence, and responsive controls.
- Updated the default theme presentation in `src/engine/storage.ts`, root theme metadata in `src/routes/__root.tsx`, and the accessible cadence/intent assertions in `src/test/echo-ui.test.tsx`; clarified the signal hint so it stays accurate across themes.
- Added `PRODUCT.md`, `DESIGN.md`, and `.impeccable/design.json`; refreshed final desktop (`1440x900`) and mobile (`390x844`) views under `.impeccable/review/`.
- Verification: web and mobile builds, lint, TypeScript, and all 25 focused `src/test/echo-ui.test.tsx` tests pass. `RULES_VERSION` remains `4`; no gameplay rules changed, so the existing v4 benchmark table and determinism results are unchanged.

**Phase:** Phase 5 — Online Security & Launch Readiness (Code + Local Verification Only)
**Gameplay Rules:** `RULES_VERSION` remains `4` (zero gameplay simulation changes; verified identical 200-run/300-turn bot benchmark and golden replay hashes).

### Modified & Added Files (zero edits to `supabase/migrations/`, `drizzle/`, `src/routeTree.gen.ts`, or `AGENTS.md` `LOVABLE` block)
1. **Deno-Compatible Supabase Edge Function Replay Verifier (`supabase/functions/verify-run/{deno.json,handler.ts,index.ts}`, `src/engine/replay.ts`):**
   - Removed Node `Buffer` fallback from `src/engine/replay.ts` using Web `btoa`/`atob` + pure RFC 4648 base64url fallback (`bytesToBase64UrlFallback` / `base64UrlToBytesFallback`), keeping all core simulation modules 100% pure and Deno-compatible.
   - Created `handleVerifyRunRequest` in `supabase/functions/verify-run/handler.ts` (and thin Deno entrypoint `index.ts` + `deno.json` with `unstable: ["sloppy-imports"]`), reusing `verifyRun`, `RULES_VERSION`, `dailySeed`, `sanitizeBrain`, `deriveFriendHabitSummary`, and `deriveLearnedHabitInsight` directly from `src/engine/`.
   - Authenticates `(clientId, tokenHash)` against `public.player_secrets` using `SERVICE_ROLE_KEY`, enforces `rulesVersion === RULES_VERSION` (`400`), validates UTC daily seed window via `isAllowedDailySeedAt`, performs server-side defender lookup from `public.players` for rival/habit duels, replays `moves` via `verifyRun`, and rejects tampered payloads (`SCORE_MISMATCH`, `SIGNALS_MISMATCH`, `TURNS_MISMATCH`, `PEAK_FLOW_MISMATCH`, `WON_MISMATCH`, `TARGET_SCORE_MISMATCH`, `INVALID_REPLAY`, `UNAUTHORIZED_PROFILE`, `DAILY_ALREADY_RECORDED`).
   - Supports `action: "restore_profile"` routing to rate-limited `restore_profile_by_sync_code` and surfacing `429 RATE_LIMITED` / `404 PROFILE_NOT_FOUND`.
2. **Standalone SQL Migration & Schema Hardening (`docs/migrations/001_phase5_server_verification_and_security.sql`, `docs/supabase-schema.sql`):**
   - Revoked `public`, `anon`, `authenticated` execute privileges from `submit_daily_run_rpc`, `submit_adaptive_run_rpc`, and `submit_rival_challenge_rpc`, granting execute ONLY to `service_role`.
   - Hardened `submit_rival_challenge_rpc` so `target_score`, `defender_handle`, `defender_brain_snapshot`, and `won` are derived strictly server-side from `public.players`, and added backwards-compatible Habit Duel metadata columns (`challenge_mode`, `defender_habit_summary`, `challenger_habit_summary`).
   - Added `public.sync_restore_attempts` (RLS enabled, zero `anon`/`authenticated` grants), enforced 5-failed-attempts / 15-minute window rate-limiting inside `restore_profile_by_sync_code` (persisting failed attempts cleanly and raising `'RATE_LIMITED'`, resetting on success, enforcing 64-char SHA-256 sync-code hash validation), and fixed `upsert_player_profile` sync-code update (`set sync_code_hash = v_sync_hash` instead of `coalesce(...)`).
3. **Hardened Sync Codes, Edge Submission Routing & Friend Habit-Ghost Challenges (`src/engine/storage.ts`, `src/engine/supabaseClient.ts`, `src/engine/playerModel.ts`, `src/server/onlineService.ts`, `src/functions/daily.ts`, `src/routes/index.tsx`, `mobile/main.tsx`, `src/components/{EchoGrid,OnlineHubModal,ProfileModal,ProfileSetupModal,RunSummarySheet}.tsx`, `src/styles.css`):**
   - Replaced `Math.random()` in `src/engine/storage.ts` (`randomHex` / `generateSyncCode`) with strict `crypto.getRandomValues` rejection sampling producing 16-char Crockford-style `ECHO-XXXX-XXXX-XXXX-XXXX` codes (`80` bits entropy) + `isLegacySyncCode` / `isValidSyncCodeFormat` / `normalizeSyncCode` backwards-compatibility.
   - Added `Rotate Sync Code` / `Upgrade Legacy Code` action in `ProfileModal` and clean `429 RATE_LIMITED` display + 28-char input handling in `ProfileSetupModal`.
   - Added `invokeEdgeFunction` in `src/engine/supabaseClient.ts` and routed `daily`, `adaptive`, `rival`/`habit`, and `restore_profile` calls in `src/server/onlineService.ts` through `/functions/v1/verify-run`, never bypassing `4xx` security rejections.
   - Added `deriveFriendHabitSummary(brain)` in `src/engine/playerModel.ts`, displaying friend habit summaries on Online Arena Rivals cards, Profile Modal, Rival HUD bar, and Run Summary, plus `?rival=<handle>&challenge=habit` Habit Duel links and SSR metadata.
4. **itch.io HTML5 Web Bundle & Google Play `.aab` CI Workflows (`scripts/build-itch.mjs`, `package.json`, `eslint.config.js`, `src/engine/pwa.ts`, `.github/workflows/deploy-itch.yml`, `.github/workflows/build-apk.yml`, `scripts/prepare-android.mjs`):**
   - Added `npm run build:itch` (`scripts/build-itch.mjs`) building relative `./` HTML5 web output into `dist-itch/` (excluding SW files, verifying zero root `/assets/` URLs) and packaging `dist-itch/echo-grid-itch-web.zip` with pure Node deflate/CRC32; hardened `isEmbeddedIframe()` in `src/engine/pwa.ts`.
   - Added `.github/workflows/deploy-itch.yml` (`workflow_dispatch` + `v*` tags) uploading `echo-grid-itch-web.zip` and gating optional Butler push strictly on `secrets.ITCHIO_API_KEY` + `secrets.ITCHIO_TARGET`.
   - Updated `.github/workflows/build-apk.yml` and `scripts/prepare-android.mjs` to build, `jarsigner -verify`, and publish Google Play Android App Bundles (`./gradlew bundleRelease` -> `app-release.aab` / `echo-grid-play-aab-v...` artifact) alongside signed sideload APKs.
5. **Security & Launch Verification Tests (`src/server/edgeVerify.test.ts`, `src/test/launch-builds.test.ts`, `src/server/onlineService.test.ts`, `src/engine/storage.test.ts`, `src/engine/pwa.test.ts`, `src/engine/determinism.test.ts`, `src/test/app-routing.test.tsx`, `src/test/echo-ui.test.tsx`):**
   - Verified `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run test` (**15/15 files, 107/107 tests passing**), `npm run build` (`.output/public/sw.js` generated), `npm run build:mobile` (`dist-mobile/sw.js` relative precache), `npm run build:itch` (`dist-itch/echo-grid-itch-web.zip` passes `unzip -t`), static hygiene checks clean, and full 200-run/300-turn bot benchmark (`109.16s`) identical to Phase 4 `v4` baseline.

### Phase 5 QA Remediation (Round 1 — 3/3 Bugs Fixed)
1. **Bug 1 (HIGH) — Enforced Fatal Run Completion (`status === "dead"`) in Replay Verifiers (`supabase/functions/verify-run/handler.ts`, `src/server/onlineService.ts`, `src/server/edgeVerify.test.ts`, `src/server/onlineService.test.ts`, `src/server/dailyService.test.ts`):**
   - Enforced `verified.valid && verified.finished && verified.state.status === "dead"` across `handleVerifyRunRequest` (`daily`, `adaptive`, `rival`) and `onlineService.ts` (`submitVerifiedAdaptiveRun`, `submitVerifiedRivalChallenge`, `verifyAndSubmitOnlineDailyRun`), rejecting incomplete runs with HTTP `422` / `code: "RUN_NOT_FINISHED"` (`accepted: false, reason: "RUN_NOT_FINISHED: ..."`).
   - Replaced all incomplete test run fixtures in `edgeVerify.test.ts`, `onlineService.test.ts`, and `dailyService.test.ts` with genuine deterministic fatal runs ending in `status === "dead"`, and added security tests verifying `moves: "U"` / unfinished runs are rejected across `daily`, `adaptive`, and `rival`.
2. **Bug 2 (HIGH) — Closed Sync-Code Rate-Limit Bypass & Revoked `anon`/`authenticated` RPC Access (`docs/migrations/001_phase5_server_verification_and_security.sql`, `docs/supabase-schema.sql`, `supabase/functions/verify-run/handler.ts`, `src/server/edgeVerify.test.ts`):**
   - Revoked `execute` on `public.restore_profile_by_sync_code(text, text, text, text)` from `public, anon, authenticated` and granted execute ONLY to `service_role` in both SQL migration and schema.
   - Removed client-spoofable `x-forwarded-for` and attacker-controlled `newClientId` / `'anon:' || v_client_id` fallbacks from `extractClientIp` / `handleVerifyRunRequest` and SQL `restore_profile_by_sync_code`, bucketing requests without trusted `cf-connecting-ip` / `x-real-ip` headers into a shared `'ip:unverified'` bucket alongside a secondary `'code:' || v_sync_hash` bucket (10 misses / 15m).
   - Added automated tests in `edgeVerify.test.ts` proving both `newClientId` rotation without IP headers and `X-Forwarded-For` header spoofing hit `429 RATE_LIMITED` on the 6th attempt, plus SQL privilege/fallback assertions.
3. **Bug 3 (MEDIUM) — Prevented Local Sync Code Overwrite & False Invalidation on Offline Rotation (`src/components/EchoGrid.tsx`, `src/components/ProfileModal.tsx`, `src/test/echo-ui.test.tsx`):**
   - Updated `syncProfileToSupabase` (`options?: { requireLiveSync?: boolean }`, returning `status: OnlineConnectionStatus`) and `onRotateSyncCode` so rotating/upgrading a Sync Code on any online-capable profile (`isSupabaseConfigured()`, existing `playerId`, `onlineSynced`, or `status === "offline"`) requires confirmed `status === "live"` sync; offline failures preserve the existing `syncCode` and surface `"Offline: couldn't reach server to rotate Sync Code. Your previous code remains active."`.
   - Restricted offline-only local rotation strictly to unconfigured local-only profiles (`!onlineProfile && !isSupabaseConfigured()`), reporting `"Local Sync Code rotated (offline mode)."` without claiming server invalidation, and added regression tests in `src/test/echo-ui.test.tsx`.

### Live Supabase Deployment (`cdwikugcuipljubcnqto` — Applied 2026-12-19)
- **PostgreSQL Schema & Security Migrations Applied:** `20261218143057_echo_grid_v4_tables_and_indexes`, `20261218143648_echo_grid_v4_upsert_player_profile`, `20261218145151_echo_grid_v4_restore_profile_by_sync_code`, `20261218145250_echo_grid_v4_submit_run_rpcs`, and `20261218145355_echo_grid_v4_privilege_lockdown`.
  - Added `sync_restore_attempts`, `best_rules_version`, per-version `adaptive_runs` uniqueness, `daily_runs.rules_version`, and `rival_challenges` habit/mode columns.
  - Revoked all `EXECUTE` privileges on obsolete pre-Phase-5 RPC overloads (`public, anon, authenticated, service_role`) and restricted the 4 sensitive Phase 5 RPCs (`submit_daily_run_rpc`, `submit_adaptive_run_rpc`, `submit_rival_challenge_rpc`, `restore_profile_by_sync_code`) exclusively to `service_role` (verified via live `anon` REST calls returning HTTP `401` `42501 permission denied` / `300 PGRST203` and Supabase Security Advisors showing zero sensitive `SECURITY DEFINER` warnings).
- **Deno Core Module Compatibility & `verify-run` Edge Function v2 Deployed (`ACTIVE`, `--no-verify-jwt`):**
  - Added explicit `.ts` relative import extensions inside pure core modules (`src/engine/{chapters,director,echoGrid,ghostAI,replay}.ts`) so Deno Edge Runtime bundles `src/engine/` natively without requiring `sloppy-imports`.
  - Live HTTP smoke checks against `https://cdwikugcuipljubcnqto.supabase.co/functions/v1/verify-run`: `OPTIONS` -> `204` + CORS, malformed JSON -> `400 INVALID_JSON`, `rulesVersion: 1` -> `400 RULES_VERSION_MISMATCH` (`expected r4`), unauthenticated `rulesVersion: 4` -> `401 UNAUTHORIZED_PROFILE` (verifying `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` lookup against `player_secrets`), invalid sync restore -> `400 INVALID_SYNC_CODE`, `public_players` -> `200 []`, `player_secrets` / `sync_restore_attempts` -> `401 42501 permission denied`.

---

## Remaining Manual Launch Steps (CI / Storefronts Only — Supabase Already Live)

1. **Supabase SQL Migration (DONE on `cdwikugcuipljubcnqto`):**
   - Already applied on 2026-12-19 (`20261218143057`–`20261218145355`) and verified via REST privilege checks (`401 42501`) and Supabase Security Advisors. Source of truth remains `docs/migrations/001_phase5_server_verification_and_security.sql` and `docs/supabase-schema.sql`.
2. **Deploy Supabase Edge Function `verify-run` (DONE on `cdwikugcuipljubcnqto`, v2 `ACTIVE`):**
   - Already deployed (`verify_jwt: false`) and live-tested. If you re-deploy via CLI later, run `npx supabase functions deploy verify-run --no-verify-jwt` (Supabase sets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` automatically).
3. **GitHub Actions Secrets & CI Deployment:**
   - Configure repository secrets in GitHub -> **Settings -> Secrets and variables -> Actions**:
     - Web / Mobile / itch.io Supabase client env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
     - Optional itch.io automated Butler upload: `ITCHIO_API_KEY`, `ITCHIO_TARGET` (e.g. `username/echo-grid`).
     - Google Play Upload Keystore (required before Play Console upload): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
   - Push commits / tag `v*` to trigger CI, GitHub Pages PWA deploy (`deploy-web.yml`), Android `.aab` + `.apk` workflow (`build-apk.yml`), and itch.io bundle workflow (`deploy-itch.yml`).
4. **itch.io Manual Upload (if not using Butler):**
   - Run `npm run build:itch` locally (with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set) or download the `echo-grid-itch-web` artifact from GitHub Actions.
   - Upload `dist-itch/echo-grid-itch-web.zip` to itch.io -> **Kind of project: HTML**, check **"This file will be played in the browser"**, enable **Mobile friendly** / **Fullscreen button**, and save.
5. **Google Play Console Upload:**
   - Download `echo-grid-play-aab-v2.0.<run>` (signed with permanent `ANDROID_KEYSTORE_*` secrets) from GitHub Actions `build-apk.yml`.
   - Upload `echo-grid-v2.0.<run>.aab` to Google Play Console -> **Testing -> Internal testing** (or Production) release track.

---

## Last Tester Audit Verdict

| Field | Value |
| --- | --- |
| **Verdict** | `TECH PASS` |
| **Phase Audited** | Phase 5 — Online Security & Launch Readiness |
| **Auditor** | Adversarial QA Tester (`.agents/agents/qa-tester.md`) |
| **Audit Date / Commit** | 2026-12-18 (Round 2) · base `a675a9e` + Phase 5 working tree |

### Phase 5 Adversarial Audit Evidence (6 Areas — No Live Browser / No Live Deploy)

| Audit Area | Result | Evidence |
| --- | --- | --- |
| **1. Lovable Boundaries, Secrets, Hygiene & Decoupling** | **PASS** | `supabase/migrations/` & `drizzle/` absent; `git diff AGENTS.md src/routeTree.gen.ts PLAYTEST_CHECKLIST.md` clean; 0 `echo-grid-neon-survival` matches across `README.md`, `.github/workflows`, `src`, `mobile`, `scripts`, `supabase`, `docs`; 0 `server/` imports in `src/{components,routes,engine}`, `mobile/`, or `supabase/functions/`; 0 direct `submit_*_rpc` / `restore_profile_by_sync_code` calls in `src/` non-test files; 0 leaked secret values in `dist-mobile/`, `dist-itch/`, `.output/public/` (only env var key string `"SUPABASE_SERVICE_ROLE_KEY"` inside `readProcessEnv` returning `undefined` in browsers). |
| **2. Typecheck, Lint, Builds & `sw.js` / `itch.io` Artifacts** | **PASS** | `npx tsc --noEmit` (exit 0), `npm run lint` (exit 0), `npm run build` (exit 0, `.output/public/sw.js` generated with `./workbox-9e56adfa.js` & 16 precache entries), `npm run build:mobile` (exit 0, `dist-mobile/sw.js` imports `./workbox-dcde9eb3`, precaches 10 relative entries including `index.html`, `app.webmanifest`, `assets/*`, icons, binds `NavigationRoute` to `index.html`), `npm run build:itch` (exit 0, `dist-itch/index.html` relative `./assets/`, zero SW files, `unzip -t dist-itch/echo-grid-itch-web.zip` clean with 11 files, 271.3 KB / 277,774 bytes). |
| **3. Security, SQL, Edge Verifier & Round 1 Bug Remediation + Test Suite** | **PASS** | `npm run test` passed (**15/15 files, 107/107 tests**, 0 skipped). Verified all 3 Round 1 Open Bugs resolved: **(1)** `handleVerifyRunRequest` (`supabase/functions/verify-run/handler.ts:468-474`) & `onlineService.ts` (`642-652`, `722-733`, `904-917`) enforce `verified.valid && verified.finished && verified.state.status === "dead"` (`422 RUN_NOT_FINISHED`) across `daily`, `adaptive`, and `rival`, with fatal fixtures & unfinished-run rejections tested in `edgeVerify.test.ts`, `onlineService.test.ts`, and `dailyService.test.ts`; **(2)** `restore_profile_by_sync_code(text, text, text, text)` is revoked from `public, anon, authenticated` and granted ONLY to `service_role` in `docs/migrations/001_phase5_server_verification_and_security.sql:471,476` & `docs/supabase-schema.sql:886,894`, `extractClientIp` ignores `x-forwarded-for` and `newClientId` using `cf-connecting-ip` / `x-real-ip` or `'ip:unverified'` alongside `'code:' \|\| v_sync_hash` in SQL, and `edgeVerify.test.ts:635-781` proves both `newClientId` rotation and `X-Forwarded-For` spoofing hit `429 RATE_LIMITED`; **(3)** `EchoGrid.tsx` (`syncProfileToSupabase:862-875`, `onRotateSyncCode:3077-3117`) & `ProfileModal.tsx:520-540` require `status === "live"` before overwriting `syncCode` on online-capable profiles, keep previous code intact on offline failures, restrict local rotation to unconfigured local-only profiles, and pass regression tests in `echo-ui.test.tsx:1457-1546`. |
| **4. Offline `sw.js`, itch.io Bundle & Android `.aab` CI** | **PASS** | Inspected `dist-mobile/sw.js`, `.output/public/sw.js`, `dist-itch/index.html`, `src/engine/pwa.ts` (`isEmbeddedIframe`), `.github/workflows/{ci,deploy-web,deploy-itch,build-apk}.yml`, and `scripts/prepare-android.mjs` (`bundleRelease` -> `app-release.aab`, `jarsigner -verify`, `echo-grid-play-aab-v...` artifact). *(Live browser offline/subpath verification deferred to `PLAYTEST_CHECKLIST.md` per no-browser directive.)* |
| **5. Responsive CSS Cascade & jsdom UI Audit** | **PASS** | `src/styles.css` places all Phase 5 base classes (`3616-3708`) before `@media (max-width: 560px)` (`3710`), `@media (max-width: 400px)` (`3849`), and `@media (prefers-reduced-motion: reduce)` (`3965`), including responsive `.rival-card` wrapping and `.sync-code-value` break rules; all 24 tests in `src/test/echo-ui.test.tsx` and 3 tests in `src/test/app-routing.test.tsx` pass. *(Live mobile viewport checks deferred to `PLAYTEST_CHECKLIST.md`.)* |
| **6. Bot Benchmark & Manual Deploy Docs** | **PASS** | `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard` (`104.29s`) matched `ROADMAP_STATUS.md` `v4` table identically (`1,652` / `865` / `628` top bot; `79.5%` Fixed-habit combined Read Acc vs `53.9%` Anti-habit). Manual deployment instructions in `ROADMAP_STATUS.md:162-182` accurately cover SQL migration, `service_role`-only verification for `restore_profile_by_sync_code` & `submit_*_rpc`, `verify-run` Edge Function (`--no-verify-jwt`), GitHub Actions secrets, itch.io zip, and Play Console `.aab`. |

### Open Bugs

None.
