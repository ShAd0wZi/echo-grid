<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Echo Grid Architecture

### Frontend & Build Targets
- **Web SSR App (`vite.config.ts` -> `.output/`):** React 19, TypeScript, TanStack Router/Start, TanStack Query, Tailwind CSS v4, Nitro (Cloudflare default target), and `vite-plugin-pwa` generating `.output/public/sw.js`.
- **Static Web PWA & Capacitor Android Bundle (`vite.mobile.config.ts` -> `dist-mobile/`):** Client SPA built with `base: "./"`, relative `public/app.webmanifest`, and `vite-plugin-pwa` generating `dist-mobile/sw.js` with relative precache URLs. Deployed to GitHub Pages (`https://shad0wzi.github.io/echo-grid/`) and wrapped into signed Android APKs via Capacitor (`capacitor.config.json`, `scripts/prepare-android.mjs`).
- **Board Rendering:** Use CSS Grid, transformed overlay entities, and lightweight SVG intent ribbons (`src/components/BoardStage.tsx`) — never a canvas engine.

### Deterministic Core Engine (`src/engine/`)
- Pure, React-free, DOM-free simulation modules: `src/engine/echoGrid.ts` (owns `RULES_VERSION`), `src/engine/ghostAI.ts`, `src/engine/director.ts`, `src/engine/playerModel.ts`, and `src/engine/replay.ts`.
- **Zero `Math.random()` or browser globals** (`window`, `document`, `localStorage`, `navigator`, `performance.now`) inside core turn logic so the engine runs identically in browsers, TanStack Start SSR, headless bot benchmarks, and future Supabase Edge Functions.
- Browser-only modules (`src/engine/sound.ts`, `src/engine/pwa.ts`, `src/engine/storage.ts`) must only be invoked in React effects or event handlers to preserve SSR safety.
- Register the offline service worker exclusively through the single preview-guarded `registerOfflineApp()` wrapper in `src/engine/pwa.ts` using relative paths (`./sw.js`, scope `./`); never register it in previews, iframes, or development.

### Backend & Supabase Architecture
- **Standalone Supabase PostgreSQL Backend (`docs/supabase-schema.sql`):**
  - Public read-only tables/views: `public.players`, `public.public_players` (`security_invoker = true`), `public.daily_runs`, `public.adaptive_runs`, `public.rival_challenges`.
  - Locked-down credentials table: `public.player_secrets` (RLS enabled, zero `anon`/`authenticated` grants).
  - Token-verified `SECURITY DEFINER` RPCs: `check_handle_available`, `upsert_player_profile`, `restore_profile_by_sync_code`, `sync_player_brain`, `submit_daily_run_rpc`, `submit_adaptive_run_rpc`, `submit_rival_challenge_rpc`.
- **Transport & Adapters:**
  - `src/engine/supabaseClient.ts`: REST/RPC HTTP client, SHA-256 hashing, shared online profile types, and `playerToRivalProfile` (kept outside `src/server/` so client builds pass TanStack Start import protection).
  - `src/server/onlineService.ts` & `src/server/dailyService.ts`: Server-side replay verification (`verifyRun`) and Supabase query/RPC orchestration. Never import `src/server/*` directly from client UI components.
  - `src/functions/daily.ts` & `src/functions/online.ts`: TanStack Start `createServerFn` bridges for SSR web builds; `src/functions/daily.mobile.ts` & `src/functions/online.mobile.ts` are aliased in `vite.mobile.config.ts` for GitHub Pages PWA / Capacitor Android builds.
- **Zero Mock Data:** Never inject fake bots into online leaderboards or rival lists. Local storage (`src/engine/storage.ts`) stores device preferences, local profile/sync credentials, active resumable runs (gated by `RULES_VERSION`), and device bests/progress.

---

## Hard Laws for Every Agent

1. **Strict Two-Track Phase Gating:**
   - **Track 1 — Automated Engineering Gate (`TECH PASS`):** Write **zero** code for Phase `N+1` until Phase `N` is explicitly marked **`TECH PASS`** (or `PASS`) by the separate Adversarial QA Tester (`qa-tester`) in `ROADMAP_STATUS.md`. Builder Agents must **never** mark a phase `TECH PASS` or `PASS`. Once `qa-tester` records `TECH PASS`, the Parent Orchestrator records Phase `N`'s human checks in `PLAYTEST_CHECKLIST.md`, creates one clean local forward commit (`feat(phase-N): ...`), unlocks Phase `N+1`, and may automatically advance engineering.
   - **Track 2 — Human Playtest Gate (`HUMAN PASS`):** Real-world player validation ("Done when" human criteria and telemetry targets from `Echo Grid the road to 10 out of 10.pdf`) is tracked separately in `PLAYTEST_CHECKLIST.md` so the user can run batch playtests across completed engineering phases without blocking automated engineering progression.
2. **3-Round Remediation Circuit Breaker:** If `qa-tester` returns `FAIL`, the Parent Orchestrator sends ONLY the `Open Bugs` list back to `builder` and re-runs `qa-tester` in a clean subagent call. Maximum **3 remediation rounds per phase** — if a phase still fails after round 3, STOP immediately and report the remaining blockers to the user.
3. **One Rule Change at a Time:** Any gameplay logic change MUST:
   - Change only one rule at a time.
   - Bump `RULES_VERSION` in `src/engine/echoGrid.ts`.
   - Update and pass the golden-replay determinism suite (`src/engine/determinism.test.ts`).
   - Rerun the full headless bot benchmark (`bun --bun run bench:bots`, 200 runs/bot, 300-turn cap across Easy, Medium, and Hard) and record the updated table in `ROADMAP_STATUS.md`.
4. **Git Safety (Lovable Sync):** NEVER rewrite pushed git history — no `git push --force`, `--force-with-lease`, or rebasing/amending/squashing commits that are already pushed. Forward commits only, and always keep `main` in a working state.
5. **Living State Rule:** Every Builder task AND every Tester audit MUST update `ROADMAP_STATUS.md` before finishing (recording Current Phase, Rules Version, Determinism Status, Latest Bot Benchmark Table, Last Builder Changes, and Last Tester Audit Verdict / Open Bugs).
6. **Builder vs. Adversarial Tester Separation:**
   - Use `.agents/agents/builder.md` (`builder`) for phase implementation and bug remediation.
   - Use `.agents/agents/qa-tester.md` (`qa-tester`) and `.agents/skills/echo-grid-qa-tester/SKILL.md` for adversarial phase sign-off audits — the Tester Agent must **never** edit application or gameplay source code.
   - Use `.agents/skills/echo-grid-balancer/SKILL.md` for headless bot balance runs.
   - Use `.agents/workflows/verify-phase.md` (`/verify-phase`) for repeatable verification and `.agents/workflows/run-all-phases.md` (`/run-all-phases`) for resumable multi-phase orchestration.
