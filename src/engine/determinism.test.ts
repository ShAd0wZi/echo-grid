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
import {
  createDefaultBrain,
  deriveFriendHabitSummary,
  type PlayerBrain,
  type RivalProfile,
} from "./playerModel";
import {
  buildReplayTimeline,
  decodeReplayCode,
  encodeReplayCode,
  packMoves,
  unpackMoves,
  verifyRun,
} from "./replay";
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
    potBanked: number;
    potLost: number;
    maxPot: number;
    nearMissPot: number;
    echoesCleared: number;
    phase: number;
    readHits: number;
    readAttempts: number;
    status: "playing" | "dead";
    player: { x: number; y: number };
    stateHash: number;
  };
};

// Pinned golden replays for RULES_VERSION = 4 (Chapters + Race Your Echo + Daily v4 alignment;
// Flow/Daily/Rival scoring, Read, and Near-Miss Pot rules unchanged from v3).
// Any intentional gameplay rule change MUST bump RULES_VERSION and refresh these vectors.
const GOLDEN_REPLAYS_R4: readonly GoldenVector[] = [
  {
    name: "Flow Medium (49 turns, Overdrive + The Read + Phase 2, 187 banked / 39 pot lost)",
    seed: "golden-flow-medium-r3",
    mode: "flow",
    difficulty: "medium",
    moves: "UUURDDRRDPULDLUULLDDDDUUUDLUUURDDDDDRUURRUURDDDDU",
    expected: {
      rulesVersion: 4,
      turns: 49,
      score: 716,
      signals: 8,
      peakFlow: 4,
      grazes: 15,
      potBanked: 187,
      potLost: 39,
      maxPot: 125,
      nearMissPot: 0,
      echoesCleared: 1,
      phase: 2,
      readHits: 5,
      readAttempts: 8,
      status: "dead",
      player: { x: 5, y: 4 },
      stateHash: 971741936,
    },
  },
  {
    name: "Daily Mode (60 turns to death, 523 banked / 93 lost, x7 peak flow, 8/10 reads)",
    seed: "2026-12-14",
    mode: "daily",
    difficulty: "medium",
    moves: "UUURRDLLLLDDDDRRUUURDDDRRUUUPDULUURDDDDLLLLUUUULDDDRURRUURRL",
    expected: {
      rulesVersion: 4,
      turns: 60,
      score: 1674,
      signals: 11,
      peakFlow: 7,
      grazes: 28,
      potBanked: 523,
      potLost: 93,
      maxPot: 308,
      nearMissPot: 0,
      echoesCleared: 1,
      phase: 3,
      readHits: 8,
      readAttempts: 10,
      status: "dead",
      player: { x: 4, y: 0 },
      stateHash: 2844821219,
    },
  },
  {
    name: "Flow Hard (38 turns, 8 banked / 96 lost, Phase 2, 6/6 reads)",
    seed: "golden-flow-hard-r3",
    mode: "flow",
    difficulty: "hard",
    moves: "URRRULDDDLUULLUURRRRDDDDDLLLUDURDLUUUU",
    expected: {
      rulesVersion: 4,
      turns: 38,
      score: 316,
      signals: 7,
      peakFlow: 4,
      grazes: 11,
      potBanked: 8,
      potLost: 96,
      maxPot: 56,
      nearMissPot: 0,
      echoesCleared: 1,
      phase: 2,
      readHits: 6,
      readAttempts: 6,
      status: "dead",
      player: { x: 2, y: 1 },
      stateHash: 3836693445,
    },
  },
];

describe("Core Simulation Determinism & Golden Replay Suite", () => {
  it("replays every pinned golden vector identically across repeated runs", () => {
    for (const vec of GOLDEN_REPLAYS_R4) {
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
      expect(runA.potBanked, vec.name).toBe(vec.expected.potBanked);
      expect(runA.potLost, vec.name).toBe(vec.expected.potLost);
      expect(runA.maxPot, vec.name).toBe(vec.expected.maxPot);
      expect(runA.state.nearMissPot, vec.name).toBe(vec.expected.nearMissPot);
      expect(runA.echoesCleared, vec.name).toBe(vec.expected.echoesCleared);
      expect(runA.state.phase, vec.name).toBe(vec.expected.phase);
      expect(runA.readHits, vec.name).toBe(vec.expected.readHits);
      expect(runA.readAttempts, vec.name).toBe(vec.expected.readAttempts);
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

  it("keeps Daily mode and initial/successive gem positions completely identical across divergent PlayerBrains", () => {
    const vec = GOLDEN_REPLAYS_R4[1]!;
    const brainA: PlayerBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 25,
      archetype: "architect",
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
    const brainB: PlayerBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 40,
      archetype: "tactician",
      orbitBias: -0.95,
      dirBias: [0.85, 0.05, 0.05, 0.05],
      pulseRate: 0.45,
      traits: {
        aggression: 0.05,
        patience: 0.95,
        risk: 0.08,
        centerBias: 0.92,
        unpredictability: 0.95,
        adaptation: 0.1,
      },
    };

    const neutral = verifyRun(vec.seed, vec.moves, "daily", DEFAULT_MUTATORS, "medium");
    const skewedA = verifyRun(vec.seed, vec.moves, "daily", DEFAULT_MUTATORS, "medium", {
      playerBrain: brainA,
    });
    const skewedB = verifyRun(vec.seed, vec.moves, "daily", DEFAULT_MUTATORS, "medium", {
      playerBrain: brainB,
    });

    expect(skewedA.valid).toBe(true);
    expect(skewedB.valid).toBe(true);
    expect(skewedA.state).toEqual(neutral.state);
    expect(skewedB.state).toEqual(neutral.state);

    // Explicitly verify initial & successive gem positions across full timeline on today's style seed
    const framesA = buildReplayTimeline(
      "2026-12-18",
      vec.moves,
      "daily",
      DEFAULT_MUTATORS,
      "medium",
      {
        playerBrain: brainA,
      },
    );
    const framesB = buildReplayTimeline(
      "2026-12-18",
      vec.moves,
      "daily",
      DEFAULT_MUTATORS,
      "medium",
      {
        playerBrain: brainB,
      },
    );
    expect(framesA.length).toBeGreaterThan(10);
    expect(framesA.map((f) => ({ signals: f.signals, nextSignal: f.nextSignal }))).toEqual(
      framesB.map((f) => ({ signals: f.signals, nextSignal: f.nextSignal })),
    );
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
    const moves = "UUULDDDDDRRRUUDDLUUUURRD";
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
    expect(RULES_VERSION).toBe(4);
    const vec = GOLDEN_REPLAYS_R4[0]!;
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

    // Legacy v2 code (no explicit rN segment) decodes as rulesVersion 1 and fails v4 version check
    const v3Parts = encoded.split(".");
    const legacyV2 = ["v2", ...v3Parts.slice(2)].join(".");
    const decodedLegacy = decodeReplayCode(legacyV2);
    expect(decodedLegacy?.rulesVersion).toBe(1);
    expect(decodedLegacy?.moves).toBe(vec.moves);
    const legacyRejected = verifyRun(
      decodedLegacy!.seed,
      decodedLegacy!.moves,
      decodedLegacy!.mode,
      decodedLegacy!.mutators,
      decodedLegacy!.difficulty,
      { rulesVersion: decodedLegacy!.rulesVersion },
    );
    expect(legacyRejected.valid).toBe(false);
    expect(legacyRejected.reason).toMatch(/Unsupported rules version r1/i);

    // Explicit v3.r1, v3.r2, and v3.r3 codes are also rejected cleanly under RULES_VERSION = 4
    for (const oldVer of [1, 2, 3] as const) {
      const oldCode = encodeReplayCode({
        rulesVersion: oldVer,
        mode: vec.mode,
        difficulty: vec.difficulty,
        seed: vec.seed,
        moves: vec.moves,
        mutators: DEFAULT_MUTATORS,
      });
      expect(oldCode.startsWith(`v3.r${oldVer}.`)).toBe(true);
      const decodedOld = decodeReplayCode(oldCode);
      expect(decodedOld?.rulesVersion).toBe(oldVer);
      const rejected = verifyRun(
        decodedOld!.seed,
        decodedOld!.moves,
        decodedOld!.mode,
        decodedOld!.mutators,
        decodedOld!.difficulty,
        { rulesVersion: decodedOld!.rulesVersion },
      );
      expect(rejected.valid).toBe(false);
      expect(rejected.reason).toMatch(new RegExp(`Unsupported rules version r${oldVer}`, "i"));
    }

    // Mismatched future rulesVersion is rejected by verifyRun
    const future = verifyRun(vec.seed, vec.moves, vec.mode, DEFAULT_MUTATORS, vec.difficulty, {
      rulesVersion: RULES_VERSION + 1,
    });
    expect(future.valid).toBe(false);
    expect(future.reason).toMatch(/Unsupported rules version/i);

    // Round-trip encode/decode preserves Echo mode echoMoves cleanly
    const echoMoves = "RRRDDD";
    const echoCode = encodeReplayCode({
      rulesVersion: RULES_VERSION,
      mode: "echo",
      difficulty: "medium",
      seed: "echo-determinism-seed",
      moves: "LLUURR",
      mutators: DEFAULT_MUTATORS,
      echoMoves,
    });
    const decodedEcho = decodeReplayCode(echoCode);
    expect(decodedEcho?.mode).toBe("echo");
    expect(decodedEcho?.echoMoves).toBe(echoMoves);
    const echoVerifiedA = verifyRun(
      decodedEcho!.seed,
      decodedEcho!.moves,
      "echo",
      decodedEcho!.mutators,
      decodedEcho!.difficulty,
      decodedEcho?.echoMoves ? { echoMoves: decodedEcho.echoMoves } : undefined,
    );
    const echoVerifiedB = verifyRun(
      "echo-determinism-seed",
      "LLUURR",
      "echo",
      DEFAULT_MUTATORS,
      "medium",
      { echoMoves },
    );
    expect(echoVerifiedA.valid).toBe(true);
    expect(echoVerifiedA.state).toEqual(echoVerifiedB.state);

    // Saved active run with mismatched rulesVersion is cleanly discarded on load
    localStorage.clear();
    const state = step(createGame("resume-version-test", "flow", DEFAULT_MUTATORS, "medium"), "U");
    saveActiveRun(state);
    expect(loadActiveRun("flow", "medium")?.rulesVersion).toBe(RULES_VERSION);

    const rawKey = "echo-grid:v2:active:flow:medium";
    const stored = JSON.parse(localStorage.getItem(rawKey) ?? "{}") as Record<string, unknown>;
    stored["rulesVersion"] = 3;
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
      "src/engine/chapters.ts",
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

  it("round-trips base64url replay packing without Node Buffer even when btoa/atob are absent", () => {
    const sampleMoves = "URDLPUURRDDLLPPURDL";
    const expectedPacked = packMoves(sampleMoves);
    const origBtoa = globalThis.btoa;
    const origAtob = globalThis.atob;
    Object.defineProperty(globalThis, "btoa", { configurable: true, value: undefined });
    Object.defineProperty(globalThis, "atob", { configurable: true, value: undefined });
    try {
      const fallbackPacked = packMoves(sampleMoves);
      expect(fallbackPacked).toBe(expectedPacked);
      expect(unpackMoves(fallbackPacked)).toBe(sampleMoves);
    } finally {
      Object.defineProperty(globalThis, "btoa", { configurable: true, value: origBtoa });
      Object.defineProperty(globalThis, "atob", { configurable: true, value: origAtob });
    }

    const brain = { ...createDefaultBrain(), runsAnalyzed: 6, orbitBias: 0.65 };
    expect(deriveFriendHabitSummary(brain)).toBe(deriveFriendHabitSummary(brain));
  });
});
