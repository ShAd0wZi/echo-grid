import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_MUTATORS,
  distance,
  getDangerMap,
  isHunterEchoKind,
  sameTile,
  step,
  type Action,
} from "./echoGrid";
import { computeBackgroundPressure, computeSquadProfile, planHunterSquadMoves } from "./ghostAI";
import {
  createDefaultBrain,
  createLiveLearner,
  type PlayerBrain,
  type RivalProfile,
} from "./playerModel";
import { verifyRun } from "./replay";

function makeCustomBrain(overrides: Partial<PlayerBrain["traits"]>): PlayerBrain {
  const base = createDefaultBrain();
  return {
    ...base,
    runsAnalyzed: 8,
    traits: {
      ...base.traits,
      ...overrides,
    },
  };
}

function makeRival(handle: string, brain: PlayerBrain, targetScore = 40): RivalProfile {
  return {
    playerId: `player-${handle.toLowerCase()}`,
    handle,
    avatarGlyph: "prism",
    avatarHue: 346,
    bio: "Try catching me",
    archetype: brain.archetype,
    ghostLevel: 6,
    targetScore,
    bestScore: targetScore,
    ghostWins: 3,
    ghostLosses: 1,
    brain,
  };
}

describe("Background Learning Hunter Ghosts & Rival Challenges", () => {
  it("silently scales difficulty pressure across Easy, Medium, and Hard according to play", () => {
    const freshBrain = createDefaultBrain();
    const learner = createLiveLearner();

    const easyStart = computeBackgroundPressure({
      difficulty: "easy",
      turn: 5,
      flow: 1,
      signalsCollected: 1,
      recentShieldBreak: false,
      learner,
      playerBrain: freshBrain,
    });
    const easyHot = computeBackgroundPressure({
      difficulty: "easy",
      turn: 30,
      flow: 6,
      signalsCollected: 8,
      recentShieldBreak: false,
      learner: { ...learner, predictability: 0.8 },
      playerBrain: freshBrain,
    });
    const afterShieldHit = computeBackgroundPressure({
      difficulty: "medium",
      turn: 20,
      flow: 1,
      signalsCollected: 4,
      recentShieldBreak: true,
      learner,
      playerBrain: freshBrain,
    });
    const hardStart = computeBackgroundPressure({
      difficulty: "hard",
      turn: 5,
      flow: 1,
      signalsCollected: 1,
      recentShieldBreak: false,
      learner,
      playerBrain: freshBrain,
    });

    expect(easyHot.intensity).toBeGreaterThan(easyStart.intensity);
    expect(easyHot.cadenceShift).toBe(-1); // silently tightens when cruising at ×6 Flow
    expect(afterShieldHit.cadenceShift).toBe(1); // silently gives breathing room after shield break
    expect(hardStart.intensity).toBeGreaterThan(easyStart.intensity);
  });

  it("spawns coordinated telegraphed Hunter Ghosts in standard Flow levels without clumping", () => {
    let state = createGame("hunter-coord", "flow", undefined, "medium");
    expect(state.hunterActive).toBe(true);

    for (let t = 0; t < 30 && state.status === "playing"; t++) {
      const dangers = getDangerMap(state);
      const target = state.signals[0]?.position;
      const safe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal && !dangers[a].shieldHit,
      );
      const fallback = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      const pool = safe.length > 0 ? safe : fallback;
      if (pool.length === 0) break;

      let chosen = pool[0]!;
      if (target) {
        chosen = pool.sort((a, b) => {
          const da = distance(dangers[a].target!, target, 6, false) + (a === "P" ? 0.5 : 0);
          const db = distance(dangers[b].target!, target, 6, false) + (b === "P" ? 0.5 : 0);
          return da - db;
        })[0]!;
      }

      const prevEchoes = state.echoes;
      state = step(state, chosen);

      for (const prev of prevEchoes) {
        const after = state.echoes.find((e) => e.id === prev.id);
        if (after && prev.next) {
          expect(sameTile(after.position, prev.next2 ?? prev.next)).toBe(true);
        }
      }

      if (state.echoes.length >= 2) {
        const nextKeys = state.echoes
          .map((e) => e.next2 ?? e.next)
          .filter(Boolean)
          .map((p) => `${p!.x},${p!.y}`);
        expect(new Set(nextKeys).size).toBe(nextKeys.length);
      }
    }

    expect(state.echoes.length).toBeGreaterThanOrEqual(2);
    expect(state.echoes.every((e) => isHunterEchoKind(e.kind))).toBe(true);
    expect(state.echoes.every((e) => e.next !== null)).toBe(true);

    const verified = verifyRun(state.seed, state.moves, "flow", DEFAULT_MUTATORS, "medium", {
      playerBrain: state.playerBrainSnapshot,
    });
    expect(verified.valid).toBe(true);
    expect(verified.score).toBe(state.score);
    expect(verified.turns).toBe(state.turn);
  });

  it("maps distinct friend playstyles to distinct Rival Ghost Squad tactics and tracks Rival Victory", () => {
    const sprinterBrain = makeCustomBrain({ aggression: 0.9, patience: 0.1, centerBias: 0.6 });
    const tacticianBrain = makeCustomBrain({ aggression: 0.25, patience: 0.85, centerBias: 0.25 });

    const sprinterSquad = computeSquadProfile(createDefaultBrain(), sprinterBrain);
    const tacticianSquad = computeSquadProfile(createDefaultBrain(), tacticianBrain);

    expect(sprinterSquad.roleWeights.interceptor).toBeGreaterThan(
      tacticianSquad.roleWeights.interceptor,
    );
    expect(sprinterSquad.surgeCadence).toBeLessThan(tacticianSquad.surgeCadence);
    expect(sprinterSquad.cadenceOffset).toBeLessThan(tacticianSquad.cadenceOffset);
    expect(tacticianSquad.roleWeights.herder).toBeGreaterThan(sprinterSquad.roleWeights.herder);

    const rival = makeRival("Maya", sprinterBrain, 25);
    let state = createGame("rival-duel-1", "rival", undefined, "medium", { rival });
    expect(state.mode).toBe("rival");
    expect(state.rival?.handle).toBe("Maya");
    expect(state.rivalCracked).toBe(false);

    for (let t = 0; t < 24 && state.status === "playing" && !state.rivalCracked; t++) {
      const dangers = getDangerMap(state);
      const target = state.signals[0]?.position;
      const safe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      if (safe.length === 0) break;
      const pick = target
        ? safe.sort(
            (a, b) =>
              distance(dangers[a].target!, target, 6, false) -
              distance(dangers[b].target!, target, 6, false),
          )[0]!
        : safe[0]!;
      state = step(state, pick);
    }

    expect(state.rivalCracked).toBe(true);

    const verified = verifyRun(state.seed, state.moves, "rival", DEFAULT_MUTATORS, "medium", {
      playerBrain: state.playerBrainSnapshot,
      rival,
    });
    expect(verified.valid).toBe(true);
    expect(verified.score).toBe(state.score);
    expect(verified.rivalCracked).toBe(true);
  });

  it("coordinates non-Predictor ghosts to pinch distinct escape exits without clumping", () => {
    const brain = makeCustomBrain({ aggression: 0.7, risk: 0.5, centerBias: 0.5 });
    const learner = createLiveLearner();
    const squadProfile = computeSquadProfile(brain, null);
    const pressure = computeBackgroundPressure({
      difficulty: "hard",
      turn: 28,
      flow: 4,
      signalsCollected: 5,
      recentShieldBreak: false,
      learner,
      playerBrain: brain,
    });

    const player = { x: 2, y: 2 };
    const plan = planHunterSquadMoves({
      seed: "coord-exits-seed",
      turn: 28,
      gridSize: 6,
      wrapGrid: false,
      player,
      history: [{ x: 2, y: 4 }, { x: 2, y: 3 }, player],
      signals: [{ position: { x: 5, y: 2 } }],
      nextSignal: { x: 0, y: 5 },
      monoliths: [],
      echoes: [
        {
          id: 1,
          role: "predictor",
          position: { x: 2, y: 0 },
          previous: null,
          swiftCharge: 0,
          bornTurn: 7,
        },
        {
          id: 2,
          role: "interceptor",
          position: { x: 4, y: 2 },
          previous: null,
          swiftCharge: 0,
          bornTurn: 14,
        },
        {
          id: 3,
          role: "herder",
          position: { x: 0, y: 2 },
          previous: null,
          swiftCharge: 0,
          bornTurn: 21,
        },
        {
          id: 4,
          role: "stalker",
          position: { x: 2, y: 4 },
          previous: null,
          swiftCharge: 0,
          bornTurn: 26,
        },
      ],
      learner,
      effectiveBrain: brain,
      squadProfile,
      pressure,
      phase: 2,
      difficulty: "hard",
      isRivalMode: false,
    });

    expect(plan.size).toBe(4);
    const landings = Array.from(plan.values()).map(
      (p) => `${p.next2?.x ?? p.next.x},${p.next2?.y ?? p.next.y}`,
    );
    // Every hunter targets a unique landing tile (zero stacking)
    expect(new Set(landings).size).toBe(4);
    // Non-Predictor ghosts actively step into distinct escape corridors around player (distance <= 2)
    const nonPredictorDists = [2, 3, 4].map((id) => {
      const stepPlan = plan.get(id)!;
      return distance(stepPlan.next, player, 6, false);
    });
    expect(nonPredictorDists.every((d) => d <= 2)).toBe(true);
    // Predictor move remains visibly telegraphed in plan
    expect(plan.get(1)?.next).toBeDefined();
  });
});
