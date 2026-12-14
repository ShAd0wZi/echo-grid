import { describe, expect, it } from "vitest";
import { createGame, distance, getDangerMap, step, type Action } from "./echoGrid";
import {
  computeEffectiveBrain,
  createDefaultBrain,
  generateRunInsight,
  ghostLevelForBrain,
  predictNextActions,
  sanitizeBrain,
  updateBrainFromRun,
  type PlayerBrain,
} from "./playerModel";

function runBot(
  seed: string,
  brain: PlayerBrain,
  chooseAction: (state: ReturnType<typeof createGame>, turn: number) => Action,
  maxTurns = 36,
): PlayerBrain {
  let state = createGame(seed, "flow", undefined, "adaptive", { playerBrain: brain });
  for (let t = 0; t < maxTurns && state.status === "playing"; t++) {
    const act = chooseAction(state, t);
    const next = step(state, act);
    if (next !== state) state = next;
  }
  return updateBrainFromRun(brain, {
    score: state.score,
    turns: state.turn,
    signalsCollected: state.signalsCollected,
    peakFlow: state.peakFlow,
    grazes: state.grazes,
    learner: state.liveLearner,
    deathCause: state.deathCause,
    adaptationPeak: state.adaptationPeak,
  });
}

describe("Player Brain — Playstyle DNA & 4-Bot Learning Proof", () => {
  it("learns distinct Playstyle DNA for Perimeter, Tactician, and Sprinter bots", () => {
    // 1. Perimeter Clockwise Runner
    let perimeterBrain = createDefaultBrain();
    const cwPerimeter: Action[] = [
      "U",
      "U",
      "U",
      "R",
      "R",
      "R",
      "D",
      "D",
      "D",
      "D",
      "D",
      "L",
      "L",
      "L",
      "L",
      "L",
      "U",
      "U",
      "U",
      "U",
      "U",
      "R",
      "R",
      "R",
      "R",
      "R",
      "D",
      "D",
      "D",
      "D",
      "D",
    ];
    for (let i = 0; i < 4; i++) {
      perimeterBrain = runBot(
        `perim-${i}`,
        perimeterBrain,
        (_, t) => cwPerimeter[t % cwPerimeter.length]!,
        30,
      );
    }

    // 2. Stillness Tactician (heavy Pulse usage)
    let tacticianBrain = createDefaultBrain();
    for (let i = 0; i < 4; i++) {
      tacticianBrain = runBot(
        `tact-${i}`,
        tacticianBrain,
        (state, t) => {
          if (t % 2 === 0) return "P";
          const dangers = getDangerMap(state);
          const safe = (["U", "D", "L", "R"] as Action[]).filter(
            (a) => !dangers[a].blocked && !dangers[a].lethal,
          );
          return safe[t % Math.max(1, safe.length)] ?? "P";
        },
        24,
      );
    }

    // 3. Aggressive Overdrive Sprinter (chases every signal directly, zero Pulses)
    let sprinterBrain = createDefaultBrain();
    for (let i = 0; i < 4; i++) {
      sprinterBrain = runBot(
        `sprint-${i}`,
        sprinterBrain,
        (state) => {
          const dangers = getDangerMap(state);
          const target = state.signals[0]?.position;
          const safe = (["U", "D", "L", "R"] as Action[]).filter(
            (a) => !dangers[a].blocked && !dangers[a].lethal,
          );
          const pool =
            safe.length > 0
              ? safe
              : (["U", "D", "L", "R"] as Action[]).filter((a) => !dangers[a].blocked);
          if (!target || pool.length === 0) return "P";
          return pool.sort((a, b) => {
            const da = distance(dangers[a].target!, target, 6, false);
            const db = distance(dangers[b].target!, target, 6, false);
            return da - db;
          })[0]!;
        },
        36,
      );
    }

    // Verify clearly differentiated Playstyle DNA
    expect(perimeterBrain.runsAnalyzed).toBe(4);
    expect(perimeterBrain.traits.centerBias).toBeLessThan(0.38);
    expect(perimeterBrain.orbitBias).toBeGreaterThan(0.4);
    expect(perimeterBrain.archetype).toBe("perimeter");

    expect(tacticianBrain.pulseRate).toBeGreaterThan(0.35);
    expect(tacticianBrain.traits.patience).toBeGreaterThan(0.6);
    expect(tacticianBrain.archetype).toBe("tactician");

    expect(sprinterBrain.traits.aggression).toBeGreaterThan(tacticianBrain.traits.aggression);
    expect(sprinterBrain.pulseRate).toBeLessThan(0.1);

    // Ghost Level climbs as runs are learned
    expect(ghostLevelForBrain(sprinterBrain).level).toBeGreaterThan(1);
    expect(ghostLevelForBrain(sprinterBrain).tier).toBe("Learning");
  });

  it("predicts a habitual player's next action accurately and generates concrete insights", () => {
    let brain = createDefaultBrain();
    let state = createGame("habit-pred", "flow", undefined, "adaptive", { playerBrain: brain });
    // Repeat R -> U -> L -> D clockwise loop
    const loop: Action[] = ["R", "U", "L", "D", "R", "U", "L", "D", "R", "U", "L", "D"];
    for (const act of loop) {
      const next = step(state, act);
      if (next !== state) state = next;
    }

    const effective = computeEffectiveBrain(brain, state.liveLearner);
    expect(effective.orbitBias).toBeLessThan(0); // R->U->L->D is counter-clockwise on screen coords

    const probs = predictNextActions({
      player: state.player,
      gridSize: 6,
      wrapGrid: false,
      prevAction: "R",
      prevDir: "R",
      signalPos: null,
      nearestEchoPos: null,
      nearestEchoDist: 99,
      legalActions: ["U", "D", "L", "R", "P"],
      brain: effective,
    });
    expect(probs.U).toBeGreaterThan(probs.D);
    expect(probs.U).toBeGreaterThan(probs.P);

    brain = updateBrainFromRun(brain, {
      score: state.score,
      turns: state.turn,
      signalsCollected: state.signalsCollected,
      peakFlow: state.peakFlow,
      grazes: state.grazes,
      learner: state.liveLearner,
      deathCause: "swap",
      adaptationPeak: state.adaptationPeak,
    });
    const insight = generateRunInsight(
      {
        score: state.score,
        turns: state.turn,
        signalsCollected: state.signalsCollected,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        learner: state.liveLearner,
        deathCause: "swap",
        adaptationPeak: state.adaptationPeak,
      },
      brain,
    );
    expect(insight.focusTag).toBe("Swap Discipline");
    expect(sanitizeBrain(JSON.parse(JSON.stringify(brain)))).toEqual(brain);
  });
});
