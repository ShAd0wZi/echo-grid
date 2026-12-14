import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_MUTATORS,
  getDangerMap,
  hashSeed,
  RULES_VERSION,
  step,
  type Action,
  type Difficulty,
  type Mode,
} from "./echoGrid";
import { createDefaultBrain, type PlayerBrain, type RivalProfile } from "./playerModel";
import { buildReplayTimeline, decodeReplayCode, encodeReplayCode, verifyRun } from "./replay";
import { loadActiveRun, saveActiveRun } from "./storage";

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

type GoldenVector = {
  name: string;
  seed: string;
  mode: Mode;
  difficulty: Difficulty;
  moves: string;
  expected: {
    rulesVersion: number;
    turns: number;
    score: number;
    signals: number;
    peakFlow: number;
    grazes: number;
    echoesCleared: number;
    phase: number;
    status: "playing" | "dead";
    player: { x: number; y: number };
    stateHash: number;
  };
};

// Pinned golden replays for RULES_VERSION = 1.
// Any intentional gameplay rule change MUST bump RULES_VERSION and refresh these vectors.
const GOLDEN_REPLAYS_R1: readonly GoldenVector[] = [
  {
    name: "Flow Medium (80 turns, Overdrive + Phase 2)",
    seed: "golden-flow-medium-r1",
    mode: "flow",
    difficulty: "medium",
    moves: "UUUDDDDLDLUUUUUPDRRRRULLDDLURRDDDDRULUURDLUURDLDRULDRDLULLUDRRRUUULLDDDLUURRRULL",
    expected: {
      rulesVersion: 1,
      turns: 80,
      score: 984,
      signals: 6,
      peakFlow: 5,
      grazes: 70,
      echoesCleared: 1,
      phase: 2,
      status: "playing",
      player: { x: 2, y: 0 },
      stateHash: 1925370328,
    },
  },
  {
    name: "Daily Mode (62 turns to death, 3 clears, x6 peak flow)",
    seed: "2026-12-14",
    mode: "daily",
    difficulty: "medium",
    moves: "UURRUDLLLLRDDDRRRRLUULUURRDDLLDLULLURDDRDRRDLLURURDDLURRUUUDDD",
    expected: {
      rulesVersion: 1,
      turns: 62,
      score: 1287,
      signals: 6,
      peakFlow: 6,
      grazes: 40,
      echoesCleared: 3,
      phase: 2,
      status: "dead",
      player: { x: 5, y: 4 },
      stateHash: 145255196,
    },
  },
  {
    name: "Flow Hard (60 turns, 0 starting shields, Phase 2)",
    seed: "golden-flow-hard-r1",
    mode: "flow",
    difficulty: "hard",
    moves: "UULULRRRDPLLLPRDPDRULDRRRURULDDDDRLUPPDLLLUULUUURDRDDDLPDRRU",
    expected: {
      rulesVersion: 1,
      turns: 60,
      score: 1116,
      signals: 7,
      peakFlow: 3,
      grazes: 50,
      echoesCleared: 3,
      phase: 2,
      status: "playing",
      player: { x: 3, y: 4 },
      stateHash: 2500792653,
    },
  },
];

describe("Core Simulation Determinism & Golden Replay Suite", () => {
  it("replays every pinned golden vector identically across repeated runs", () => {
    for (const vec of GOLDEN_REPLAYS_R1) {
      const runA = verifyRun(vec.seed, vec.moves, vec.mode, DEFAULT_MUTATORS, vec.difficulty, {
        rulesVersion: vec.expected.rulesVersion,
      });
      const runB = verifyRun(vec.seed, vec.moves, vec.mode, DEFAULT_MUTATORS, vec.difficulty, {
        rulesVersion: vec.expected.rulesVersion,
      });

      expect(runA.valid, vec.name).toBe(true);
      expect(runA.rulesVersion, vec.name).toBe(RULES_VERSION);
      expect(runA.state, vec.name).toEqual(runB.state);

      expect(runA.turns, vec.name).toBe(vec.expected.turns);
      expect(runA.score, vec.name).toBe(vec.expected.score);
      expect(runA.signals, vec.name).toBe(vec.expected.signals);
      expect(runA.peakFlow, vec.name).toBe(vec.expected.peakFlow);
      expect(runA.grazes, vec.name).toBe(vec.expected.grazes);
      expect(runA.echoesCleared, vec.name).toBe(vec.expected.echoesCleared);
      expect(runA.state.phase, vec.name).toBe(vec.expected.phase);
      expect(runA.state.status, vec.name).toBe(vec.expected.status);
      expect(runA.state.player, vec.name).toEqual(vec.expected.player);
      expect(hashSeed(JSON.stringify(runA.state)), vec.name).toBe(vec.expected.stateHash);

      const timelineA = buildReplayTimeline(
        vec.seed,
        vec.moves,
        vec.mode,
        DEFAULT_MUTATORS,
        vec.difficulty,
      );
      const timelineB = buildReplayTimeline(
        vec.seed,
        vec.moves,
        vec.mode,
        DEFAULT_MUTATORS,
        vec.difficulty,
      );
      expect(timelineA).toEqual(timelineB);
      expect(timelineA.at(-1)).toEqual(runA.state);
    }
  });

  it("keeps Daily mode completely isolated from playerBrain prior for universal fairness", () => {
    const vec = GOLDEN_REPLAYS_R1[1]!;
    const heavilySkewedBrain: PlayerBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 25,
      orbitBias: 0.92,
      traits: {
        aggression: 0.95,
        patience: 0.1,
        risk: 0.9,
        centerBias: 0.15,
        unpredictability: 0.2,
        adaptation: 0.95,
      },
    };

    const neutral = verifyRun(vec.seed, vec.moves, "daily", DEFAULT_MUTATORS, "medium");
    const skewed = verifyRun(vec.seed, vec.moves, "daily", DEFAULT_MUTATORS, "medium", {
      playerBrain: heavilySkewedBrain,
    });

    expect(skewed.valid).toBe(true);
    expect(skewed.state).toEqual(neutral.state);
  });

  it("replays Rival mode with custom player + rival brains identically", () => {
    const rivalBrain: PlayerBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 12,
      archetype: "sprinter",
      orbitBias: -0.6,
      traits: {
        aggression: 0.88,
        patience: 0.2,
        risk: 0.72,
        centerBias: 0.65,
        unpredictability: 0.45,
        adaptation: 0.7,
      },
    };
    const rival: RivalProfile = {
      playerId: "rival-1",
      handle: "Kestrel",
      avatarGlyph: "crown",
      avatarHue: 82,
      bio: "",
      archetype: "sprinter",
      ghostLevel: 9,
      targetScore: 200,
      bestScore: 200,
      ghostWins: 4,
      ghostLosses: 2,
      brain: rivalBrain,
    };
    const moves = "URDLPPURDLURDLPPURDL";
    const a = verifyRun("rival-golden-1", moves, "rival", DEFAULT_MUTATORS, "medium", {
      playerBrain: createDefaultBrain(),
      rival,
      rulesVersion: RULES_VERSION,
    });
    const b = verifyRun("rival-golden-1", moves, "rival", DEFAULT_MUTATORS, "medium", {
      playerBrain: createDefaultBrain(),
      rival,
      rulesVersion: RULES_VERSION,
    });
    expect(a.valid).toBe(true);
    expect(a.state).toEqual(b.state);
  });

  it("never mutates GameState in place during step() or getDangerMap()", () => {
    let state = deepFreeze(createGame("immutability-seed", "flow", DEFAULT_MUTATORS, "medium"));
    const actions: Action[] = [
      "U",
      "R",
      "D",
      "L",
      "P",
      "U",
      "R",
      "R",
      "D",
      "D",
      "L",
      "U",
      "P",
      "L",
      "D",
      "R",
    ];
    for (const act of actions) {
      if (state.status !== "playing") break;
      const dangers = getDangerMap(state);
      expect(dangers[act]).toBeDefined();
      const next = step(state, act);
      state = deepFreeze(next);
    }
    expect(state.turn).toBeGreaterThan(0);
  });

  it("encodes, decodes, and enforces RULES_VERSION on replay codes and saved runs", () => {
    const vec = GOLDEN_REPLAYS_R1[0]!;
    const encoded = encodeReplayCode({
      rulesVersion: RULES_VERSION,
      mode: vec.mode,
      difficulty: vec.difficulty,
      seed: vec.seed,
      moves: vec.moves,
      mutators: DEFAULT_MUTATORS,
      handle: "EchoTester",
    });

    expect(encoded.startsWith(`v3.r${RULES_VERSION}.`)).toBe(true);
    const decoded = decodeReplayCode(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.rulesVersion).toBe(RULES_VERSION);
    expect(decoded?.moves).toBe(vec.moves);
    expect(decoded?.handle).toBe("EchoTester");

    // Legacy v2 code (no explicit rN segment) decodes as rulesVersion 1
    const v3Parts = encoded.split(".");
    const legacyV2 = ["v2", ...v3Parts.slice(2)].join(".");
    const decodedLegacy = decodeReplayCode(legacyV2);
    expect(decodedLegacy?.rulesVersion).toBe(1);
    expect(decodedLegacy?.moves).toBe(vec.moves);

    // Mismatched future rulesVersion is rejected by verifyRun
    const future = verifyRun(vec.seed, vec.moves, vec.mode, DEFAULT_MUTATORS, vec.difficulty, {
      rulesVersion: RULES_VERSION + 1,
    });
    expect(future.valid).toBe(false);
    expect(future.reason).toMatch(/Unsupported rules version/i);

    // Saved active run with mismatched rulesVersion is cleanly discarded on load
    localStorage.clear();
    const state = step(createGame("resume-version-test", "flow", DEFAULT_MUTATORS, "medium"), "U");
    saveActiveRun(state);
    expect(loadActiveRun("flow", "medium")?.rulesVersion).toBe(RULES_VERSION);

    const rawKey = "echo-grid:v2:active:flow:medium";
    const stored = JSON.parse(localStorage.getItem(rawKey) ?? "{}") as Record<string, unknown>;
    stored["rulesVersion"] = RULES_VERSION + 99;
    localStorage.setItem(rawKey, JSON.stringify(stored));
    expect(loadActiveRun("flow", "medium")).toBeNull();
  });

  it("has zero Math.random() or browser DOM globals inside core simulation modules", () => {
    const coreFiles = [
      "src/engine/echoGrid.ts",
      "src/engine/ghostAI.ts",
      "src/engine/director.ts",
      "src/engine/playerModel.ts",
      "src/engine/replay.ts",
    ];
    const forbiddenPatterns: Array<{ name: string; re: RegExp }> = [
      { name: "Math.random", re: /\bMath\.random\b/ },
      { name: "window", re: /\bwindow\b/ },
      { name: "document", re: /\bdocument\b/ },
      { name: "localStorage", re: /\blocalStorage\b/ },
      { name: "sessionStorage", re: /\bsessionStorage\b/ },
      { name: "navigator", re: /\bnavigator\b/ },
      { name: "performance.now", re: /\bperformance\.now\b/ },
      { name: "Date.now", re: /\bDate\.now\b/ },
    ];

    for (const rel of coreFiles) {
      const fullPath = path.resolve(process.cwd(), rel);
      const source = fs.readFileSync(fullPath, "utf8");
      for (const rule of forbiddenPatterns) {
        expect(rule.re.test(source), `${rel} must not reference ${rule.name}`).toBe(false);
      }
    }
  });
});
