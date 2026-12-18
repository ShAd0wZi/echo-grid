import { describe, expect, it } from "vitest";
import { createGame, distance, getDangerMap, step, type Action } from "./echoGrid";
import {
  computeEffectiveBrain,
  createDefaultBrain,
  createLiveLearner,
  deriveLearnedHabitInsight,
  generateRunInsight,
  ghostLevelForBrain,
  predictNextActions,
  recordLiveStep,
  sanitizeBrain,
  updateBrainFromRun,
  type MoveAction,
  type PlayerBrain,
} from "./playerModel";

function runBot(
  seed: string,
  brain: PlayerBrain,
  chooseAction: (state: ReturnType<typeof createGame>, turn: number) => Action,
  maxTurns = 36,
): PlayerBrain {
  let state = createGame(seed, "flow", undefined, "medium", { playerBrain: brain });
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
    let state = createGame("habit-pred", "flow", undefined, "medium", { playerBrain: brain });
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
    expect(insight.learnedHabit.length).toBeGreaterThan(8);
    expect(sanitizeBrain(JSON.parse(JSON.stringify(brain)))).toEqual(brain);
  });

  it("predicts fixed-habit sequences (>= 60%), adapts to mid-run flips via recency decay, and uses cold-start priors", () => {
    // 1. Cold-start baseline prior favors legal signal-aligned move and zeroes illegal moves
    const coldProbs = predictNextActions({
      player: { x: 0, y: 2 },
      gridSize: 6,
      wrapGrid: false,
      prevAction: null,
      prevDir: null,
      signalPos: { x: 4, y: 2 },
      nearestEchoPos: null,
      nearestEchoDist: 99,
      legalActions: ["U", "D", "R", "P"], // "L" illegal on left edge
      brain: createDefaultBrain(),
      learner: createLiveLearner(),
    });
    expect(coldProbs.L).toBe(0);
    expect(coldProbs.R).toBeGreaterThan(coldProbs.U);
    expect(coldProbs.R).toBeGreaterThan(coldProbs.P);

    // 2. Fixed 3-move + gem/threat pattern achieves >= 60% accuracy deterministically
    let learner = createLiveLearner();
    const brain = createDefaultBrain();
    const seq: MoveAction[] = ["U", "R", "D", "L"];
    let pos = { x: 2, y: 3 };
    const deltas: Record<MoveAction, { x: number; y: number }> = {
      U: { x: 0, y: -1 },
      D: { x: 0, y: 1 },
      L: { x: -1, y: 0 },
      R: { x: 1, y: 0 },
      P: { x: 0, y: 0 },
    };
    let hits = 0;
    let samples = 0;

    for (let t = 0; t < 32; t++) {
      const actual = seq[t % seq.length]!;
      const nextPos = {
        x: Math.max(0, Math.min(5, pos.x + deltas[actual].x)),
        y: Math.max(0, Math.min(5, pos.y + deltas[actual].y)),
      };
      if (t >= 8) {
        const probs = predictNextActions({
          player: pos,
          gridSize: 6,
          wrapGrid: false,
          prevAction: learner.prevAction,
          prevDir: learner.prevDir,
          signalPos: { x: 3, y: 2 },
          nearestEchoPos: { x: 5, y: 5 },
          nearestEchoDist: 5,
          legalActions: ["U", "D", "L", "R", "P"],
          brain: computeEffectiveBrain(brain, learner),
          learner,
        });
        const top = (["U", "D", "L", "R", "P"] as MoveAction[]).sort(
          (a, b) => probs[b] - probs[a],
        )[0]!;
        samples += 1;
        if (top === actual) hits += 1;
      }
      learner = recordLiveStep(learner, {
        prevPlayer: pos,
        nextPlayer: nextPos,
        action: actual,
        gridSize: 6,
        wrapGrid: false,
        signalPos: { x: 3, y: 2 },
        nearestEchoPos: { x: 5, y: 5 },
        nearestEchoDist: 5,
        openExits: 4,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
      });
      pos = nextPos;
    }
    expect(hits / samples).toBeGreaterThanOrEqual(0.6);

    // 3. Recency decay adapts quickly when habit flips mid-run
    let flipLearner = createLiveLearner();
    // Turns 0..19: whenever gem is NE (x:5, y:0) from (2,3), always go R (horizontal-first)
    for (let i = 0; i < 18; i++) {
      flipLearner = recordLiveStep(flipLearner, {
        prevPlayer: { x: 2, y: 3 },
        nextPlayer: { x: 3, y: 3 },
        action: "R",
        gridSize: 6,
        wrapGrid: false,
        signalPos: { x: 5, y: 0 },
        nearestEchoPos: null,
        nearestEchoDist: 99,
        openExits: 4,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
      });
    }
    const beforeFlip = predictNextActions({
      player: { x: 2, y: 3 },
      gridSize: 6,
      wrapGrid: false,
      prevAction: flipLearner.prevAction,
      prevDir: flipLearner.prevDir,
      signalPos: { x: 5, y: 0 },
      nearestEchoPos: null,
      nearestEchoDist: 99,
      legalActions: ["U", "D", "L", "R", "P"],
      brain,
      learner: flipLearner,
    });
    expect(beforeFlip.R).toBeGreaterThan(beforeFlip.U);

    // Flip habit to U (vertical-first) for just 6 steps -> recency decay must overtake stale R counts
    for (let i = 0; i < 6; i++) {
      flipLearner = recordLiveStep(flipLearner, {
        prevPlayer: { x: 2, y: 3 },
        nextPlayer: { x: 2, y: 2 },
        action: "U",
        gridSize: 6,
        wrapGrid: false,
        signalPos: { x: 5, y: 0 },
        nearestEchoPos: null,
        nearestEchoDist: 99,
        openExits: 4,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
      });
    }
    const afterFlip = predictNextActions({
      player: { x: 2, y: 3 },
      gridSize: 6,
      wrapGrid: false,
      prevAction: flipLearner.prevAction,
      prevDir: flipLearner.prevDir,
      signalPos: { x: 5, y: 0 },
      nearestEchoPos: null,
      nearestEchoDist: 99,
      legalActions: ["U", "D", "L", "R", "P"],
      brain,
      learner: flipLearner,
    });
    expect(afterFlip.U).toBeGreaterThan(afterFlip.R);
  });

  it("derives concrete post-run learned habit insights from recorded behavior", () => {
    let cornerLearner = createLiveLearner();
    for (let i = 0; i < 4; i++) {
      cornerLearner = recordLiveStep(cornerLearner, {
        prevPlayer: { x: 5, y: 0 },
        nextPlayer: { x: 4, y: 0 },
        action: "L",
        gridSize: 6,
        wrapGrid: false,
        signalPos: { x: 1, y: 5 },
        nearestEchoPos: { x: 5, y: 1 },
        nearestEchoDist: 1,
        openExits: 2,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
      });
    }
    expect(deriveLearnedHabitInsight(cornerLearner)).toBe("You go left when cornered");

    let gemRusher = createLiveLearner();
    for (let i = 0; i < 5; i++) {
      gemRusher = recordLiveStep(gemRusher, {
        prevPlayer: { x: 2, y: 3 },
        nextPlayer: { x: 2, y: 2 },
        action: "U",
        gridSize: 6,
        wrapGrid: false,
        signalPos: { x: 2, y: 0 },
        nearestEchoPos: null,
        nearestEchoDist: 99,
        openExits: 4,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
      });
    }
    expect(deriveLearnedHabitInsight(gemRusher)).toBe("You rush straight toward gems");
  });
});
