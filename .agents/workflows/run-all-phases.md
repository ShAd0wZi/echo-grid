---
description: Resumable Parent Orchestrator workflow that sequentially builds, adversarially audits, commits, and advances Echo Grid phases 0 through 5 using the Two-Track Gate (TECH PASS auto-advances engineering; HUMAN PASS tracked in PLAYTEST_CHECKLIST.md) with a 3-round circuit breaker per phase.
---

# `/run-all-phases` — Resumable Multi-Phase Parent Orchestrator

Run this workflow to resume Echo Grid engineering from the earliest unfinished phase in `ROADMAP_STATUS.md` and progress strictly sequentially through Phase 5.

## State Detection (Resumable Entry)
1. Read `AGENTS.md`, `ROADMAP_STATUS.md`, `PLAYTEST_CHECKLIST.md`, and `Echo Grid the road to 10 out of 10.pdf`.
2. Check `git status -sb` and the **Phase Gate Table** in `ROADMAP_STATUS.md` to determine the current active phase `N` (the lowest phase `0..5` that is not yet both `TECH PASS` AND committed cleanly on `main`).
3. Determine entry point for phase `N`:
   - If `ROADMAP_STATUS.md` indicates Builder rework is already complete and awaiting QA (including Phase 0 QA-first re-audit before committing), **SKIP** the initial `builder` invocation and go straight to Step B (`qa-tester`).
   - Otherwise, start at Step A (`builder`).

## Sequential Phase Loop (`N = active phase .. 5`)

For each phase `N`:

### Step A — Build (Skip if QA-First)
1. Invoke the `builder` subagent (`.agents/agents/builder.md`) with:
   - Exact Phase `N` specification and automated gate targets.
   - Explicit prohibition against implementing any Phase `N+1` code.
   - Requirement to bump `RULES_VERSION` once per gameplay rule change, update golden replays, run `bench:bots` when rules change, run `/verify-phase` checks, and update `Last Builder Changes` in `ROADMAP_STATUS.md` (leaving verdict `PENDING`).
2. Wait for `builder` to finish and review `ROADMAP_STATUS.md`.

### Step B — Independent Adversarial QA Audit
1. Invoke the `qa-tester` subagent (`.agents/agents/qa-tester.md`) in a **fresh, clean subagent call** (never reuse the builder's context).
2. Instruct `qa-tester` to follow `.agents/skills/echo-grid-qa-tester/SKILL.md` PLUS all Phase `N` automated gates, without editing any code outside `ROADMAP_STATUS.md`, and log `TECH PASS` or `FAIL`.
3. Wait for `qa-tester` to finish and read `ROADMAP_STATUS.md`.

### Step C — Remediation Loop & 3-Round Circuit Breaker
- If `qa-tester` logged **`FAIL`**:
  1. Increment `remediation_round` (starts at `1`, max `3` per phase).
  2. If `remediation_round > 3`: **STOP IMMEDIATELY**. Do NOT advance to Phase `N+1` and do NOT commit broken code. Report the exact remaining `Open Bugs` and blockers from `ROADMAP_STATUS.md` to the user.
  3. Otherwise, send **ONLY** the `Open Bugs` list from `ROADMAP_STATUS.md` to `builder` to fix, then invoke a fresh `qa-tester` subagent to re-audit (Step B).

### Step D — Phase Completion, Commit & Auto-Advance (`TECH PASS`)
Once `qa-tester` logs **`TECH PASS`** in `ROADMAP_STATUS.md`:
1. Update `PLAYTEST_CHECKLIST.md` with Phase `N`'s human-only verification items, telemetry targets, and current `RULES_VERSION` / `TECH PASS` commit readiness (human status remains `PENDING HUMAN PLAYTEST`).
2. Unlock Phase `N+1` in `ROADMAP_STATUS.md` (if `N < 5`), recording Phase `N` as `TECH PASS` (and `HUMAN PLAYTEST: PENDING` referencing `PLAYTEST_CHECKLIST.md`).
3. Create **one clean local forward git commit** for Phase `N`:
   - Stage all phase files (never stage `.env.local` or secrets).
   - Commit with conventional message: `feat(phase-N): <concise phase summary>`.
   - **HARD GIT LAW:** NEVER force-push, rebase, amend, or squash pushed commits. Keep all commits strictly forward on `main`.
4. **Phase 5 Final Stop Condition:**
   - At Phase 5 `TECH PASS`, **STOP before pushing to live Supabase production or uploading to Google Play Store / itch.io**.
   - Log exact step-by-step manual deployment instructions (Supabase SQL + Edge Function deploy, secret setup, itch.io upload, Google Play `.aab` upload) in `ROADMAP_STATUS.md`.
5. If `N < 5`, immediately continue the loop to Phase `N+1` without waiting for user input.

## Phase Automated Gate Reference
*(Note: Per user directive, live `browser` subagent testing is disabled; UI/responsive/SW gates are verified via vitest jsdom integration tests, CSS/markup audits, and built `sw.js` artifact inspections, with live device/browser checks logged in `PLAYTEST_CHECKLIST.md`.)*
- **Phase 0:** All 5 prior QA bugs verified resolved + full `/verify-phase` + `sw.js` & CSS audits.
- **Phase 1 (`RULES_VERSION` bump):** Near-miss pot banked on gem / emptied on hit + HUD pot & bank animation + versioned/reset leaderboards + exportable local playtest telemetry. Automated gate: `bench:bots` (200 runs, 300 turns, Easy/Medium/Hard) confirms `Ignores gems` drops dramatically (target ~6% of top bot on Medium) and near-misses-on-the-way-to-gems outperforms pure gem rushing.
- **Phase 2 (`RULES_VERSION` bump):** "The Read" (1-turn warning, hidden Predictor guess revealed post-move, shield/pot penalty on hit, bonus on outsmart; other ghosts visible), deterministic context predictor (last 3 moves + gem dir + nearest ghost + baseline prior + recency decay), on-screen Read tally, post-run habit insight, exit-closing squad coordination. Automated gate: add fixed-habit bot and anti-habit/bait bot; verify Predictor >=60% accuracy vs fixed-habit bot with full determinism & golden replays.
- **Phase 3:** Boot straight onto playable board (ask profile name after first run), 3 tiny interactive tutorial levels (red tiles -> wait/Pulse -> gems & near misses), labeled shields/charge/countdown, distinct danger visual vs pink ghost (color + icon/hatching), juice (hit-stop freeze + haptics on near miss, rising gem chain notes, Read sting), bigger mobile board, fix secret pop-up covering end-of-run title, keep coaching tip + replay. Automated gate: jsdom UI/DOM & CSS checks verify clean responsive layout rules, fresh-storage direct-to-board boot, and completion of all 3 tutorial levels cleanly.
- **Phase 4:** Shared-seed Daily (identical gem positions, 1 counted attempt, shareable chat result card), short chapters introducing one ghost each + combined boss, "Race your echo" mode, goal-based unlocks (sigils, colors, themes), gated/cleanly tucked secrets/Lab/player types for new players. Automated gate: unit + jsdom UI tests verifying identical Daily layouts, chapter/boss progression, echo replay determinism, and unlock persistence.
- **Phase 5:** Deno-compatible Supabase Edge Function replaying submitted runs via pure core engine (`RULES_VERSION`-checked) rejecting spoofed scores, standalone SQL migrations (in `docs/`) revoking public access to direct score-submit RPCs, server-side rival target score lookup, hardened cryptographically secure longer sync codes + rate-limited restore attempts, friend habit-ghost challenges, CI workflows for itch.io web bundle and Google Play `.aab`. Automated gate: automated security test suite proving tampered/spoofed score payloads are rejected, plus clean web/itch.io/Android bundle builds. Stop before live prod deploy/upload and log manual steps in `ROADMAP_STATUS.md`.
