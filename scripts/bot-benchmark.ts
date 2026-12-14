import {
  ALL_ACTIONS,
  createGame,
  DEFAULT_MUTATORS,
  distance,
  resolveDestination,
  RULES_VERSION,
  sameTile,
  step,
  type Action,
  type Difficulty,
  type GameState,
  type Point,
} from "../src/engine/echoGrid";
import { createDefaultBrain } from "../src/engine/playerModel";

export type BotId = "gem-chaser" | "gem-grazer" | "graze-farmer" | "gem-ignorer";

export type BotContext = {
  grazesSinceSignal: number;
};

export type BotDefinition = {
  id: BotId;
  label: string;
  chooseAction: (state: GameState, ctx: BotContext) => Action;
};

export type BotRunSummary = {
  score: number;
  turns: number;
  signals: number;
  grazes: number;
  survivedCap: boolean;
};

export type BotDifficultyStats = {
  botId: BotId;
  label: string;
  difficulty: Difficulty;
  runs: number;
  medianScore: number;
  p25Score: number;
  p75Score: number;
  pctOfTop: number;
  medianTurns: number;
  medianSignals: number;
  medianGrazes: number;
  capSurvivalPct: number;
};

export type BenchmarkReport = {
  rulesVersion: number;
  runsPerBot: number;
  maxTurns: number;
  difficulties: Difficulty[];
  results: Record<Difficulty, BotDifficultyStats[]>;
};

type ProjectedEcho = {
  pos: Point;
  prev: Point;
  mid: Point | null;
};

type EvaluatedMove = {
  action: Action;
  dest: Point;
  tier: 0 | 1 | 2; // 0 = clean, 1 = shield hit, 2 = lethal
  signalCollected: boolean;
  signalPrism: boolean;
  signalInPar: boolean;
  grazeCount: number;
  triggersResonance: boolean;
  safeExits: number;
  distToSignal: number;
  nearestEchoDist: number;
};

function projectEchoes(state: GameState): ProjectedEcho[] {
  const out: ProjectedEcho[] = [];
  for (const echo of state.echoes) {
    if (echo.next && echo.next2) {
      out.push({ pos: echo.next2, prev: echo.position, mid: echo.next });
    } else {
      out.push({ pos: echo.next ?? echo.position, prev: echo.position, mid: null });
    }
  }
  return out;
}

function countOpenNeighbors(
  from: Point,
  projected: readonly ProjectedEcho[],
  state: GameState,
): number {
  const { gridSize, wrapGrid } = state.mutators;
  let open = 0;
  for (const dir of ["U", "D", "L", "R"] as const) {
    const nb = resolveDestination(from, dir, gridSize, wrapGrid, state.monoliths);
    if (!nb) continue;
    let blockedByEcho = false;
    for (const e of projected) {
      if (sameTile(nb, e.pos)) {
        blockedByEcho = true;
        break;
      }
    }
    if (!blockedByEcho) open += 1;
  }
  return open;
}

function evaluateLegalMoves(state: GameState): EvaluatedMove[] {
  const { gridSize, wrapGrid } = state.mutators;
  const projected = projectEchoes(state);
  const candidates: EvaluatedMove[] = [];

  for (const action of ALL_ACTIONS) {
    const dest = resolveDestination(state.player, action, gridSize, wrapGrid, state.monoliths);
    if (!dest) continue;

    let colliding = false;
    for (const e of projected) {
      const direct = sameTile(dest, e.pos) || (e.mid !== null && sameTile(dest, e.mid));
      const swap =
        !direct &&
        ((sameTile(state.player, e.pos) && sameTile(dest, e.prev)) ||
          (e.mid !== null && sameTile(state.player, e.mid) && sameTile(dest, e.prev)));
      if (direct || swap) {
        colliding = true;
        break;
      }
    }

    const tier: 0 | 1 | 2 = colliding ? (state.shields > 0 ? 1 : 2) : 0;

    let grazeCount = 0;
    if (!colliding) {
      for (const e of projected) {
        if (grazeCount >= 2) break;
        const nowAdj = distance(dest, e.pos, gridSize, wrapGrid) === 1;
        const slipstream = sameTile(dest, e.prev) && !sameTile(state.player, e.pos);
        const wasAlreadyAdj = distance(state.player, e.prev, gridSize, wrapGrid) === 1;
        if ((nowAdj && !wasAlreadyAdj) || slipstream) {
          grazeCount += 1;
        }
      }
    }

    let signalCollected = false;
    let signalPrism = false;
    let signalInPar = false;
    let distToSignal = 0;
    if (state.signals.length > 0) {
      let bestDist = Infinity;
      for (const sig of state.signals) {
        if (sameTile(dest, sig.position)) {
          signalCollected = true;
          signalPrism = sig.kind === "prism";
          signalInPar = sig.turnsSpent + 1 <= sig.parTurns;
          bestDist = 0;
        } else {
          const d = distance(dest, sig.position, gridSize, wrapGrid);
          if (d < bestDist) bestDist = d;
        }
      }
      distToSignal = bestDist;
    }

    let nearestEchoDist = gridSize * 2;
    for (const e of projected) {
      const d = distance(dest, e.pos, gridSize, wrapGrid);
      if (d < nearestEchoDist) nearestEchoDist = d;
    }

    const safeExits = tier < 2 ? countOpenNeighbors(dest, projected, state) : 0;
    const triggersResonance = grazeCount > 0 && state.resonance + grazeCount >= state.resonanceGoal;

    candidates.push({
      action,
      dest,
      tier,
      signalCollected,
      signalPrism,
      signalInPar,
      grazeCount,
      triggersResonance,
      safeExits,
      distToSignal,
      nearestEchoDist,
    });
  }

  return candidates;
}

function pickFromBestSafetyTier(
  state: GameState,
  scoreMove: (move: EvaluatedMove, state: GameState) => number,
): Action {
  const evaluated = evaluateLegalMoves(state);
  if (evaluated.length === 0) return "P";

  let minTier: 0 | 1 | 2 = 2;
  for (const m of evaluated) {
    if (m.tier < minTier) minTier = m.tier;
  }

  let bestAction: Action = evaluated[0]!.action;
  let bestScore = -Infinity;

  for (const move of evaluated) {
    if (move.tier !== minTier) continue;
    const s = scoreMove(move, state);
    if (s > bestScore) {
      bestScore = s;
      bestAction = move.action;
    }
  }
  return bestAction;
}

function isCenterish(pt: Point, gridSize: number): boolean {
  return pt.x > 0 && pt.x < gridSize - 1 && pt.y > 0 && pt.y < gridSize - 1;
}

export const BENCHMARK_BOTS: readonly BotDefinition[] = [
  {
    id: "gem-chaser",
    label: "Goes for gems",
    chooseAction: (state) =>
      pickFromBestSafetyTier(state, (m) => {
        let s = -m.distToSignal * 14;
        if (m.signalCollected) {
          s += 130 + (m.signalPrism ? 40 : 0) + (m.signalInPar ? 25 : 0);
        }
        s += m.safeExits === 0 ? -75 : Math.min(4, m.safeExits) * 5;
        if (m.action === "P") s -= 3;
        return s;
      }),
  },
  {
    id: "gem-grazer",
    label: "Goes for gems and takes near misses",
    chooseAction: (state) =>
      pickFromBestSafetyTier(state, (m) => {
        let s = -m.distToSignal * 12;
        if (m.signalCollected) {
          s += 130 + (m.signalPrism ? 45 : 0) + (m.signalInPar ? 25 : 0);
        }
        if (m.grazeCount > 0) {
          s += m.grazeCount * 24 + (m.triggersResonance ? 18 : 0);
        }
        s += m.safeExits === 0 ? -75 : Math.min(4, m.safeExits) * 5;
        if (m.action === "P") s -= 2;
        return s;
      }),
  },
  {
    id: "graze-farmer",
    label: "Farms near misses, then cashes in",
    chooseAction: (state, ctx) =>
      pickFromBestSafetyTier(state, (m) => {
        const shouldCashIn = ctx.grazesSinceSignal >= 4 || state.echoes.length === 0;
        let s = m.safeExits === 0 ? -80 : Math.min(4, m.safeExits) * 6;

        if (shouldCashIn) {
          s += -m.distToSignal * 14;
          if (m.signalCollected) {
            s += 145 + (m.signalPrism ? 45 : 0);
          }
          if (m.grazeCount > 0) {
            s += m.grazeCount * 16;
          }
        } else {
          if (m.signalCollected) {
            s += m.signalPrism ? 60 : -55;
          }
          if (m.grazeCount > 0) {
            s += m.grazeCount * 44 + (m.triggersResonance ? 22 : 0);
          } else if (m.nearestEchoDist === 2) {
            s += 11;
          } else if (m.nearestEchoDist === 1) {
            s += 5;
          } else {
            s -= m.nearestEchoDist * 2.5;
          }
          if (isCenterish(m.dest, state.mutators.gridSize)) s += 2;
        }
        if (m.action === "P") s -= 2;
        return s;
      }),
  },
  {
    id: "gem-ignorer",
    label: "Ignores gems",
    chooseAction: (state) =>
      pickFromBestSafetyTier(state, (m) => {
        let s = m.safeExits === 0 ? -90 : Math.min(4, m.safeExits) * 7;
        if (m.signalCollected) {
          s -= 600;
        }
        if (m.grazeCount > 0) {
          s += m.grazeCount * 46 + (m.triggersResonance ? 24 : 0);
        } else if (state.echoes.length > 0) {
          if (m.nearestEchoDist === 2) s += 13;
          else if (m.nearestEchoDist === 1) s += 6;
          else s -= m.nearestEchoDist * 2.5;
        }
        if (isCenterish(m.dest, state.mutators.gridSize)) s += 3;
        if (m.action === "P") s -= 3;
        return s;
      }),
  },
];

export function simulateBotRun(
  bot: BotDefinition,
  seed: string,
  difficulty: Difficulty,
  maxTurns: number,
): BotRunSummary {
  let state = createGame(seed, "flow", DEFAULT_MUTATORS, difficulty, {
    playerBrain: createDefaultBrain(),
  });
  const ctx: BotContext = { grazesSinceSignal: 0 };

  for (let t = 0; t < maxTurns && state.status === "playing"; t++) {
    const action = bot.chooseAction(state, ctx);
    const next = step(state, action);
    if (next === state) break;
    let gotSignal = false;
    let turnGrazes = 0;
    for (const evt of next.lastEvents) {
      if (evt.type === "signal") gotSignal = true;
      else if (evt.type === "graze") turnGrazes += 1;
    }
    if (gotSignal) ctx.grazesSinceSignal = 0;
    else ctx.grazesSinceSignal += turnGrazes;
    state = next;
  }

  return {
    score: state.score,
    turns: state.turn,
    signals: state.signalsCollected,
    grazes: state.grazes,
    survivedCap: state.status === "playing" && state.turn >= maxTurns,
  };
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo] ?? 0;
  const weight = idx - lo;
  return Math.round((sorted[lo] ?? 0) * (1 - weight) + (sorted[hi] ?? 0) * weight);
}

export function runBotBenchmark(options?: {
  runsPerBot?: number;
  maxTurns?: number;
  difficulties?: Difficulty[];
}): BenchmarkReport {
  const runsPerBot = options?.runsPerBot ?? 200;
  const maxTurns = options?.maxTurns ?? 300;
  const difficulties: Difficulty[] = options?.difficulties ?? ["easy", "medium", "hard"];
  const results = {} as Record<Difficulty, BotDifficultyStats[]>;

  for (const difficulty of difficulties) {
    const diffRows: BotDifficultyStats[] = [];
    for (const bot of BENCHMARK_BOTS) {
      const scores: number[] = [];
      const turns: number[] = [];
      const signals: number[] = [];
      const grazes: number[] = [];
      let survived = 0;

      for (let i = 0; i < runsPerBot; i++) {
        const seed = `bench-r${RULES_VERSION}-${difficulty}-${String(i).padStart(4, "0")}`;
        const run = simulateBotRun(bot, seed, difficulty, maxTurns);
        scores.push(run.score);
        turns.push(run.turns);
        signals.push(run.signals);
        grazes.push(run.grazes);
        if (run.survivedCap) survived += 1;
      }

      scores.sort((a, b) => a - b);
      turns.sort((a, b) => a - b);
      signals.sort((a, b) => a - b);
      grazes.sort((a, b) => a - b);

      diffRows.push({
        botId: bot.id,
        label: bot.label,
        difficulty,
        runs: runsPerBot,
        medianScore: percentile(scores, 0.5),
        p25Score: percentile(scores, 0.25),
        p75Score: percentile(scores, 0.75),
        pctOfTop: 0,
        medianTurns: percentile(turns, 0.5),
        medianSignals: percentile(signals, 0.5),
        medianGrazes: percentile(grazes, 0.5),
        capSurvivalPct: Math.round((survived / runsPerBot) * 1000) / 10,
      });
    }

    const topMedian = Math.max(1, ...diffRows.map((r) => r.medianScore));
    for (const row of diffRows) {
      row.pctOfTop = Math.round((row.medianScore / topMedian) * 1000) / 10;
    }
    results[difficulty] = diffRows;
  }

  return {
    rulesVersion: RULES_VERSION,
    runsPerBot,
    maxTurns,
    difficulties,
    results,
  };
}

function fmtInt(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtPct(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

export function formatBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [];
  lines.push(
    `### Bot Benchmark — Rules v${report.rulesVersion} (${report.runsPerBot} runs/bot, ${report.maxTurns}-turn cap)`,
  );
  lines.push("");

  const headerCols = report.difficulties.map(
    (d) => `${d[0]!.toUpperCase()}${d.slice(1)} Median (% vs Top)`,
  );
  lines.push(`| Bot | ${headerCols.join(" | ")} |`);
  lines.push(`| --- | ${report.difficulties.map(() => "---:").join(" | ")} |`);

  for (const bot of BENCHMARK_BOTS) {
    const cells = report.difficulties.map((diff) => {
      const row = report.results[diff]?.find((r) => r.botId === bot.id);
      if (!row) return "—";
      return `${fmtInt(row.medianScore)} (${fmtPct(row.pctOfTop)})`;
    });
    lines.push(`| ${bot.label} | ${cells.join(" | ")} |`);
  }

  lines.push("");

  for (const diff of report.difficulties) {
    const title = `${diff[0]!.toUpperCase()}${diff.slice(1)}`;
    lines.push(`#### ${title} Breakdown`);
    lines.push(
      "| Bot | Median Score | % vs Top Bot | IQR (P25–P75) | Med Turns | Med Signals | Med Grazes | Cap Survival |",
    );
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const row of report.results[diff] ?? []) {
      lines.push(
        `| ${row.label} | ${fmtInt(row.medianScore)} | ${fmtPct(row.pctOfTop)} | ${fmtInt(row.p25Score)}–${fmtInt(row.p75Score)} | ${row.medianTurns} | ${row.medianSignals} | ${row.medianGrazes} | ${row.capSurvivalPct.toFixed(1)}% |`,
      );
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

function parseCliArgs(argv: string[]): {
  runsPerBot: number;
  maxTurns: number;
  difficulties: Difficulty[];
  json: boolean;
} {
  let runsPerBot = 200;
  let maxTurns = 300;
  let difficulties: Difficulty[] = ["easy", "medium", "hard"];
  let json = false;

  for (const arg of argv) {
    if (arg.startsWith("--runs=")) {
      const parsed = Number.parseInt(arg.slice("--runs=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) runsPerBot = parsed;
    } else if (arg.startsWith("--max-turns=")) {
      const parsed = Number.parseInt(arg.slice("--max-turns=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) maxTurns = parsed;
    } else if (arg.startsWith("--difficulties=")) {
      const list = arg
        .slice("--difficulties=".length)
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s): s is Difficulty => s === "easy" || s === "medium" || s === "hard");
      if (list.length > 0) difficulties = list;
    } else if (arg === "--json") {
      json = true;
    }
  }

  return { runsPerBot, maxTurns, difficulties, json };
}

const isCliEntry =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv.some(
    (arg) => arg.endsWith("bot-benchmark.ts") || arg.endsWith("run-bot-benchmark.mjs"),
  );

if (isCliEntry) {
  const opts = parseCliArgs(process.argv.slice(2));
  const t0 = Date.now();
  const report = runBotBenchmark(opts);
  const elapsedMs = Date.now() - t0;

  if (opts.json) {
    console.log(JSON.stringify({ ...report, elapsedMs }, null, 2));
  } else {
    console.log(formatBenchmarkMarkdown(report));
    console.log(`\n_Completed in ${(elapsedMs / 1000).toFixed(2)}s (deterministic seeds)._`);
  }
}
