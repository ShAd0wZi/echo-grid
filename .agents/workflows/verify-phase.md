---
description: Repeatable phase verification checklist running typecheck, lint, unit/UI/wildcard/golden-replay tests, web + mobile builds with sw.js verification, and the headless bot balance suite.
---

# `/verify-phase` — Echo Grid Phase Verification Workflow

Run this repeatable verification checklist at the end of every Builder task and during every Tester audit.
*(If `bun` is not installed locally, substitute `node` 20.19+/22+/24+ equivalents as noted in parentheses.)*

## 1. Typecheck & Lint
```sh
bunx tsc --noEmit
bun --bun run lint
```
*(Node fallback: `npx tsc --noEmit && npm run lint`)*

## 2. Unit, UI, Wildcard Fuzzing & Golden-Replay Determinism Suite
```sh
bun --bun run test
```
*(Node fallback: `npm run test`)*

Confirm all test files pass, specifically:
- `src/engine/determinism.test.ts` (golden replays, `RULES_VERSION`, immutability, zero `Math.random`/DOM in core engine)
- `src/server/onlineService.test.ts` (rival handle wildcard fuzzing & escaping)
- `src/engine/pwa.test.ts` (relative `./sw.js` resolution)
- `src/engine/echoGrid.test.ts`, `src/engine/ghostAI.test.ts`, `src/engine/playerModel.test.ts`
- `src/server/dailyService.test.ts`
- `src/test/app-routing.test.tsx`, `src/test/echo-ui.test.tsx`

## 3. Production Builds (Web SSR + Mobile/GitHub Pages PWA) & Offline Worker Check
```sh
bun --bun run build
test -f .output/public/sw.js

bun --bun run build:mobile
test -f dist-mobile/sw.js
```
Confirm:
- TanStack Start client + SSR build succeeds with zero `import-protection` errors.
- Both `.output/public/sw.js` and `dist-mobile/sw.js` are generated.
- `dist-mobile/sw.js` uses relative `./workbox-*.js` and relative precache entries (no broken root `/assets/...` paths).

## 4. Static Hygiene Checks
```sh
# Must return no matches:
! grep -rn "echo-grid-neon-survival" README.md .github/workflows src mobile scripts
! grep -rn "server/" src/components src/routes src/engine mobile
```

## 5. Headless Bot Balance Suite (200 runs/bot, 300-turn cap across Easy, Medium, Hard)
```sh
bun --bun run bench:bots
```
*(Node fallback: `node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard`)*

Capture the generated markdown median-score table (`% vs Top Bot` across Easy, Medium, Hard).

## 6. Living State Tracker Update
- Update `ROADMAP_STATUS.md` with:
  - Current Phase & `RULES_VERSION`
  - Determinism Status & any caveats
  - Latest Bot Benchmark Table
  - Last Builder Changes (if Builder) OR Last Tester Audit Verdict (`PASS`/`FAIL` + Open Bugs, if Tester)
- **Remember:** Builder Agents NEVER mark a phase `PASS`; leave the verdict slot `PENDING` for the separate Adversarial QA Tester Agent.

