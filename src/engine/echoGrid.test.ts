import { describe, expect, it } from "vitest";
import {
  bestScore,
  createGame,
  currentMaxEchoes,
  dailyNumber,
  dailySeed,
  DEFAULT_MUTATORS,
  DIFFICULTY_CONFIGS,
  distance,
  getDangerMap,
  mulberry32,
  sameTile,
  step,
  swipeDirection,
  upcomingEchoSpawn,
  type Action,
  type GameState,
} from "./echoGrid";
import {
  buildReplayTimeline,
  buildShareCard,
  decodeReplayCode,
  encodeReplayCode,
  packMoves,
  unpackMoves,
  verifyRun,
} from "./replay";

function playActions(state: GameState, actions: Action[]): GameState {
  return actions.reduce((acc, act) => step(acc, act), state);
}

describe("Echo Grid 2.1 — Difficulty Tiers, Twists & Easter Eggs", () => {
  it("produces deterministic initial states and shared daily streams", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    expect(Array.from({ length: 16 }, first)).toEqual(Array.from({ length: 16 }, second));

    const a = createGame("2026-12-13", "daily");
    const b = createGame("2026-12-13", "daily");
    expect(a).toEqual(b);
    expect(a.difficulty).toBe("medium");
    expect(a.signals).toHaveLength(1);
    expect(a.nextSignal).not.toBeNull();
    expect(a.signals[0] && sameTile(a.signals[0].position, a.player)).toBe(false);
  });

  it("configures Easy, Medium, and Hard with progressively stricter shields, rewinds, and cadence", () => {
    const easy = createGame("tier-test", "flow", undefined, "easy");
    const medium = createGame("tier-test", "flow", undefined, "medium");
    const hard = createGame("tier-test", "flow", undefined, "hard");

    expect(easy.shields).toBe(2);
    expect(easy.rewindsLeft).toBe(3);
    expect(easy.nextEchoSpawnTurn).toBe(9);

    expect(medium.shields).toBe(1);
    expect(medium.rewindsLeft).toBe(1);
    expect(medium.nextEchoSpawnTurn).toBe(8);

    expect(hard.shields).toBe(0);
    expect(hard.maxShields).toBe(1);
    expect(hard.rewindsLeft).toBe(0);
    expect(hard.nextEchoSpawnTurn).toBe(7);
  });

  it("ignores out-of-bounds wall moves without advancing turns when wrapGrid is off", () => {
    const start = createGame("walls", "flow", undefined, "easy");
    const atEdge = playActions(start, ["L", "L"]);
    expect(atEdge.player.x).toBe(0);
    expect(step(atEdge, "L")).toBe(atEdge);
  });

  it("wraps around grid edges seamlessly when wrapGrid mutator is active", () => {
    const start = createGame("torus", "lab", { wrapGrid: true }, "medium");
    const wrapped = playActions(start, ["L", "L", "L"]);
    expect(wrapped.player.x).toBe(5);
    expect(distance({ x: 0, y: 0 }, { x: 5, y: 0 }, 6, true)).toBe(1);
  });

  it("supports Pulse (wait 1 turn) to break chessboard parity and advance echoes", () => {
    const start = createGame("pulse-parity", "flow", undefined, "medium");
    const pulsed = step(start, "P");
    expect(pulsed.turn).toBe(1);
    expect(pulsed.player).toEqual(start.player);
    expect(pulsed.moves).toBe("P");
    expect(pulsed.lastEvents.some((e) => e.type === "pulse")).toBe(true);
  });

  it("spawns echoes on odd cadence on Easy/Hard and catches legal head-on swaps", () => {
    let state = createGame("swap-test", "lab", { purist: true }, "easy");
    state = playActions(state, ["R", "P", "P", "P", "P", "P", "P", "P", "P"]);
    expect(state.turn).toBe(DIFFICULTY_CONFIGS.easy.baseEchoInterval);
    expect(state.player).toEqual({ x: 3, y: 3 });
    expect(state.echoes).toHaveLength(1);
    expect(state.echoes[0]?.position).toEqual({ x: 2, y: 3 });
    expect(state.echoes[0]?.next).toEqual({ x: 3, y: 3 });

    const dangers = getDangerMap(state);
    expect(dangers.L.lethal).toBe(true);
    expect(dangers.L.swap).toBe(true);

    const dead = step(state, "L");
    expect(dead.status).toBe("dead");
    expect(dead.fatalSwap).toBe(true);
  });

  it("accurately telegraphs the upcoming echo spawn tile before birth", () => {
    let state = createGame("telegraph", "flow", undefined, "easy");
    state = playActions(state, ["U", "R", "D", "R", "U", "L", "D"]);
    const upcoming = upcomingEchoSpawn(state);
    expect(upcoming.turnsUntil).toBe(2);
    expect(upcoming.tile).toEqual(state.history[0]);
  });

  it("protects players with Phase Shields and dissolves the colliding echo", () => {
    let state = createGame("shield-save", "flow", undefined, "medium");
    expect(state.shields).toBe(1);
    state = playActions(state, ["P", "P", "P", "P", "P", "P", "P", "P"]);
    expect(state.status).toBe("playing");
    expect(state.shields).toBe(0);
    expect(state.echoes).toHaveLength(0);
    expect(state.lastEvents.some((e) => e.type === "shield_break")).toBe(true);
  });

  it("kills cleanly on Hard mode when colliding with 0 starting shields", () => {
    let state = createGame("hard-lethal", "flow", undefined, "hard");
    expect(state.shields).toBe(0);
    // 7 pulses -> turn 7 spawns Echo #1 directly on (2,3)
    state = playActions(state, ["P", "P", "P", "P", "P", "P", "P"]);
    expect(state.status).toBe("dead");
  });

  it("never dies in Zen mode and gently phases through echoes", () => {
    let state = createGame("zen-flow", "zen");
    state = playActions(
      state,
      Array.from({ length: 18 }, () => "P" as Action),
    );
    expect(state.status).toBe("playing");
    expect(state.lastEvents.some((e) => e.type === "zen_phase")).toBe(true);
  });

  it("triggers the Zen Stillness (5 Pulses) and Konami (UUDDLRLR) Easter eggs", () => {
    // 1. Zen Stillness: 5 consecutive Pulses
    const still = playActions(createGame("egg-still", "flow", undefined, "easy"), [
      "P",
      "P",
      "P",
      "P",
      "P",
    ]);
    expect(still.secretsTriggered).toContain("stillness");
    expect(still.lastEvents.some((e) => e.type === "secret" && e.id === "stillness")).toBe(true);
    expect(still.score).toBeGreaterThanOrEqual(50);

    // 2. Konami sequence: U U D D L R L R (player starts at (2,3), all valid in-bounds!)
    const konami = playActions(createGame("egg-konami", "flow", undefined, "easy"), [
      "U",
      "U",
      "D",
      "D",
      "L",
      "R",
      "L",
      "R",
    ]);
    expect(konami.secretsTriggered).toContain("konami");
    expect(konami.lastEvents.some((e) => e.type === "secret" && e.id === "konami")).toBe(true);
    expect(konami.score).toBeGreaterThanOrEqual(100);
  });

  it("triggers the Four Corners Tour Easter egg when visiting all 4 board corners", () => {
    let state = createGame("egg-corners", "zen");
    // Start at (2,3): go to (0,0) -> (5,0) -> (5,5) -> (0,5)
    const tour: Action[] = [
      "L",
      "L",
      "U",
      "U",
      "U", // (0,0)
      "R",
      "R",
      "R",
      "R",
      "R", // (5,0)
      "D",
      "D",
      "D",
      "D",
      "D", // (5,5)
      "L",
      "L",
      "L",
      "L",
      "L", // (0,5)
    ];
    state = playActions(state, tour);
    expect(state.visitedCorners).toBe(15);
    expect(state.secretsTriggered).toContain("compass");
  });

  it("escalates to Phase 2+ on Hard with Inverse/Swift echoes and Shifting Monoliths", () => {
    let state = createGame("hard-twists", "flow", undefined, "hard");
    // Play greedy safe moves to collect >= 4 signals and reach Phase 2+
    let sawMonolithOrPending = false;
    let sawSpecialEcho = false;

    for (let t = 0; t < 60 && state.status === "playing"; t++) {
      const dangers = getDangerMap(state);
      const target = state.signals[0]?.position;
      const safe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      if (safe.length === 0) break;
      let pick = safe[0]!;
      if (target) {
        let bestD = Infinity;
        for (const a of safe) {
          const dest = dangers[a].target;
          if (!dest) continue;
          const d = distance(dest, target, 6, false) + (a === "P" ? 0.5 : 0);
          if (d < bestD) {
            bestD = d;
            pick = a;
          }
        }
      }
      state = step(state, pick);
      if (state.monoliths.length > 0 || state.pendingMonolith !== null) {
        sawMonolithOrPending = true;
      }
      if (state.echoes.some((e) => e.kind === "inverse" || e.kind === "swift")) {
        sawSpecialEcho = true;
      }
    }

    expect(state.signalsCollected).toBeGreaterThanOrEqual(3);
    expect(state.phase).toBeGreaterThanOrEqual(2);
    expect(sawMonolithOrPending || sawSpecialEcho).toBe(true);
  });

  it("bounds active echoes cleanly so the grid never explodes into unbounded soup", () => {
    let state = createGame("cap-test", "zen");
    const loop: Action[] = ["U", "U", "R", "R", "D", "D", "D", "L", "L", "U"];
    for (let i = 0; i < 80; i++) {
      state = step(state, loop[i % loop.length]!);
    }
    expect(state.echoes.length).toBeLessThanOrEqual(
      currentMaxEchoes(state.difficulty, 6, state.signalsCollected, state.mode),
    );
  });

  it("supports Twin Signals and Mirror Echo mutators cleanly in Lab mode", () => {
    const state = createGame(
      "lab-mix",
      "lab",
      {
        gridSize: 7,
        twinSignals: true,
        mirrorEcho: true,
      },
      "easy",
    );
    expect(state.signals).toHaveLength(2);
    const after9 = playActions(state, ["U", "R", "D", "L", "U", "R", "D", "R", "R"]);
    expect(after9.echoes).toHaveLength(1);
    expect(after9.echoes[0]?.mirrored).toBe(true);
    expect(after9.echoes[0]?.position).toEqual({ x: 3, y: 3 });
  });

  it("packs/unpacks moves and difficulty cleanly and verifies replays identically", () => {
    const sampleMoves = "UDLRPUDLRPRRLLUUDDPPPUDLR";
    expect(unpackMoves(packMoves(sampleMoves))).toBe(sampleMoves);

    let live = createGame("hard-replay-seed", "flow", undefined, "hard");
    const script: Action[] = ["U", "R", "D", "L", "U", "R"];
    for (const act of script) {
      const next = step(live, act);
      if (next !== live) live = next;
    }

    const code = encodeReplayCode({
      mode: live.mode,
      difficulty: live.difficulty,
      seed: live.seed,
      moves: live.moves,
      mutators: live.mutators,
      handle: "Nova",
    });
    const decoded = decodeReplayCode(code);
    expect(decoded?.difficulty).toBe("hard");
    expect(decoded?.handle).toBe("Nova");

    const verified = verifyRun(
      decoded!.seed,
      decoded!.moves,
      decoded!.mode,
      decoded!.mutators,
      decoded!.difficulty,
    );
    expect(verified.valid).toBe(true);
    expect(verified.score).toBe(live.score);

    const timeline = buildReplayTimeline(
      live.seed,
      live.moves,
      live.mode,
      live.mutators,
      live.difficulty,
    );
    expect(timeline).toHaveLength(live.turn + 1);

    const card = buildShareCard(live, { streak: 4 });
    expect(card).toContain("Hard");
    expect(card).toContain("4d streak");
  });

  it("rejects tampered moves and handles swipe thresholds & daily seeds", () => {
    expect(verifyRun("2026-12-13", "UDX", "daily", DEFAULT_MUTATORS).valid).toBe(false);
    expect(verifyRun("2026-12-13", "LLLLL", "daily", DEFAULT_MUTATORS).valid).toBe(false);

    expect(swipeDirection(23, -23)).toBeNull();
    expect(swipeDirection(24, 3)).toBe("R");
    expect(dailySeed(new Date("2026-12-12T23:59:59Z"))).toBe("2026-12-12");
    expect(dailyNumber("2026-12-13")).toBe(13);
    expect(bestScore(140, 210)).toBe(210);
  });
});
