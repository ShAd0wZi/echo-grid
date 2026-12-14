---
name: echo-grid-balancer
description: >-
  Run Echo Grid's deterministic headless bot benchmark suite (200 runs/bot,
  300-turn cap across Easy, Medium, and Hard) and format a paste-ready markdown
  median-score and percentage-vs-top-bot report for ROADMAP_STATUS.md. Use after
  any gameplay rule change or when establishing a phase baseline.
---

# Echo Grid Headless Bot Balancer

Use this skill whenever establishing a baseline or evaluating a single gameplay rule change in Echo Grid.

## Hard Rules
- Change **one gameplay rule at a time**.
- Bump `RULES_VERSION` in `src/engine/echoGrid.ts` before recording post-change numbers.
- Never alter bot behavior just to make numbers look better — compare apples-to-apples against the same 4 deterministic bots and seed family.
- Treat bot scores as early warnings: bots are scripted players and human testers may discover exploits bots miss.

## The 4 Benchmark Bots
Defined in `scripts/bot-benchmark.ts`:
1. **Goes for gems** (`gem-chaser`) — chases signals directly while staying safe.
2. **Goes for gems and takes near misses** (`gem-grazer`) — chases signals and actively takes safe grazes along the way.
3. **Farms near misses, then cashes in** (`graze-farmer`) — farms safe near misses first, then sprints for a signal to cash in.
4. **Ignores gems** (`gem-ignorer`) — actively avoids picking up signals while surviving and grazing.

## Exact Commands

### Standard Full Run (200 runs/bot, 300-turn cap, Easy / Medium / Hard)
With Bun (default in CI and Bun dev environments):
```sh
bun --bun run bench:bots
```

Equivalent explicit flags:
```sh
bun --bun run bench:bots -- --runs=200 --max-turns=300 --difficulties=easy,medium,hard
```

With Node.js 20.19+ / 22+ / 24+ (when `bun` is not on `PATH`):
```sh
node scripts/run-bot-benchmark.mjs --runs=200 --max-turns=300 --difficulties=easy,medium,hard
```

### Quick Diagnostic / JSON Modes
- Single difficulty sanity check:
  ```sh
  bun --bun run bench:bots -- --runs=50 --max-turns=300 --difficulties=medium
  ```
- Machine-readable JSON output:
  ```sh
  bun --bun run bench:bots -- --runs=200 --max-turns=300 --json
  ```

## Required Output Format (Paste-Ready for `ROADMAP_STATUS.md`)
Always capture and paste the primary summary table into the **Latest Bot Benchmark Table** section of `ROADMAP_STATUS.md`, preserving exact median scores and `% vs Top` values:

```markdown
### Bot Benchmark — Rules v<N> (200 runs/bot, 300-turn cap)

| Bot | Easy Median (% vs Top) | Medium Median (% vs Top) | Hard Median (% vs Top) |
| --- | ---: | ---: | ---: |
| Goes for gems | <score> (<pct>%) | <score> (<pct>%) | <score> (<pct>%) |
| Goes for gems and takes near misses | <score> (<pct>%) | <score> (<pct>%) | <score> (<pct>%) |
| Farms near misses, then cashes in | <score> (<pct>%) | <score> (<pct>%) | <score> (<pct>%) |
| Ignores gems | <score> (<pct>%) | <score> (<pct>%) | <score> (<pct>%) |
```

## Balance Evaluation Checklist
1. Confirm the output header matches the current `RULES_VERSION` in `src/engine/echoGrid.ts`.
2. Check **Gem Incentive**: compare `Ignores gems` `% vs Top` across Easy, Medium, and Hard (Phase 1 target: ignoring gems should drop dramatically so chasing gems is clearly required).
3. Check **Risk/Reward Lift**: compare `Goes for gems and takes near misses` vs `Goes for gems` — taking near misses on the way to gems should meaningfully lift median score without making gem-ignoring viable.
4. Check **Difficulty Scaling**: verify median turns, median score, and cap survival decrease smoothly from Easy -> Medium -> Hard.
5. Update `ROADMAP_STATUS.md` with the new table, rules version, and key delta observations.

