import { describe, expect, it } from "vitest";
import {
  bestScore,
  createGame,
  dailyNumber,
  dailySeed,
  DEFAULT_MUTATORS,
  distance,
  ECHO_INTERVAL,
  getDangerMap,
  MAX_ECHOES_BY_SIZE,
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

describe("Echo Grid 2.0 — Harmonic Flow Engine", () => {
  it("produces deterministic initial states and shared daily streams", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    expect(Array.from({ length: 16 }, first)).toEqual(Array.from({ length: 16 }, second));

    const a = createGame("2026-12-13", "daily");
    const b = createGame("2026-12-13", "daily");
    expect(a).toEqual(b);
    expect(a.signals).toHaveLength(1);
    expect(a.nextSignal).not.toBeNull();
    expect(a.signals[0] && sameTile(a.signals[0].position, a.player)).toBe(false);
  });

  it("ignores out-of-bounds wall moves without advancing turns when wrapGrid is off", () => {
    const start = createGame("walls", "flow");
    // Move left to column 0
    const atEdge = playActions(start, ["L", "L"]);
    expect(atEdge.player.x).toBe(0);
    const bumped = step(atEdge, "L");
    expect(bumped).toBe(atEdge);
  });

  it("wraps around grid edges seamlessly when wrapGrid mutator is active", () => {
    const start = createGame("torus", "lab", { wrapGrid: true });
    const wrapped = playActions(start, ["L", "L", "L"]);
    expect(wrapped.player.x).toBe(5);
    expect(distance({ x: 0, y: 0 }, { x: 5, y: 0 }, 6, true)).toBe(1);
  });

  it("supports Pulse (wait 1 turn) to break chessboard parity and advance echoes", () => {
    const start = createGame("pulse-parity", "flow");
    const pulsed = step(start, "P");
    expect(pulsed.turn).toBe(1);
    expect(pulsed.player).toEqual(start.player);
    expect(pulsed.moves).toBe("P");
    expect(pulsed.lastEvents.some((e) => e.type === "pulse")).toBe(true);
  });

  it("spawns echoes on odd cadence (9 turns), breaking parity lockstep and allowing legal head-on swaps", () => {
    // Use Purist mode so shields don't absorb the test collision
    let state = createGame("swap-test", "lab", { purist: true });
    // Turn 1: move R from (2,3) -> (3,3). Turns 2..8: pulse in place or move around, then return to (3,3) on turn 9!
    // Wait: let's construct a completely legal step() sequence that causes a real head-on swap!
    // Turn 0: (2,3). Turn 1: R -> (3,3).
    // Echo #1 spawns on turn 9 at history[0]=(2,3) with next = history[1]=(3,3)!
    // If player stands on (3,3) on turn 9 and moves L to (2,3) on turn 10, while Echo #1 moves (2,3) -> (3,3),
    // that is a 100% LEGAL head-on swap!
    state = playActions(state, ["R", "P", "P", "P", "P", "P", "P", "P", "P"]);
    expect(state.turn).toBe(ECHO_INTERVAL);
    expect(state.player).toEqual({ x: 3, y: 3 });
    expect(state.echoes).toHaveLength(1);
    expect(state.echoes[0]?.position).toEqual({ x: 2, y: 3 });
    expect(state.echoes[0]?.next).toEqual({ x: 3, y: 3 });

    // Danger map must predict the swap BEFORE the player moves!
    const dangers = getDangerMap(state);
    expect(dangers.L.lethal).toBe(true);
    expect(dangers.L.swap).toBe(true);

    // Execute the legal head-on swap
    const dead = step(state, "L");
    expect(dead.status).toBe("dead");
    expect(dead.fatalSwap).toBe(true);
    expect(dead.player).toEqual({ x: 2, y: 3 });
    expect(dead.echoes[0]?.position).toEqual({ x: 3, y: 3 });
  });

  it("accurately telegraphs the upcoming echo spawn tile before turn 9", () => {
    let state = createGame("telegraph", "flow");
    state = playActions(state, ["U", "R", "D", "R", "U", "L", "D"]);
    const upcoming = upcomingEchoSpawn(state);
    expect(upcoming.turnsUntil).toBe(2);
    expect(upcoming.tile).toEqual(state.history[0]);
  });

  it("protects players with Phase Shields and dissolves the colliding echo", () => {
    let state = createGame("shield-save", "flow");
    expect(state.shields).toBe(2);
    // Walk 8 pulses on (2,3), then on turn 9 Echo #1 spawns right onto (2,3) while player is at (2,3)
    state = playActions(state, ["P", "P", "P", "P", "P", "P", "P", "P", "P"]);
    expect(state.status).toBe("playing");
    expect(state.shields).toBe(1);
    expect(state.echoes).toHaveLength(0); // Colliding echo was shattered!
    expect(state.lastEvents.some((e) => e.type === "shield_break")).toBe(true);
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

  it("awards Flow Multiplier on par signal pickups and promotes Foresight nextSignal", () => {
    let state = createGame("flow-par", "flow");
    const initialTarget = state.signals[0]!;
    const previewedNext = state.nextSignal;

    // Walk directly to initialTarget
    let safety = 0;
    while (!sameTile(state.player, initialTarget.position) && safety < 20) {
      const dx = initialTarget.position.x - state.player.x;
      const dy = initialTarget.position.y - state.player.y;
      const action: Action = dx > 0 ? "R" : dx < 0 ? "L" : dy > 0 ? "D" : "U";
      state = step(state, action);
      safety += 1;
    }

    expect(state.signalsCollected).toBe(1);
    expect(state.flow).toBe(2);
    expect(state.score).toBeGreaterThanOrEqual(20);
    // Foresight tile promoted cleanly unless blocked
    if (previewedNext) {
      expect(state.signals[0]?.position).toEqual(previewedNext);
    }
  });

  it("bounds active echoes cleanly to MAX_ECHOES_BY_SIZE so the grid never becomes unreadable soup", () => {
    let state = createGame("cap-test", "zen");
    // Move around a wide perimeter loop for 80 turns
    const loop: Action[] = ["U", "U", "R", "R", "D", "D", "D", "L", "L", "U"];
    for (let i = 0; i < 80; i++) {
      state = step(state, loop[i % loop.length]!);
    }
    expect(state.echoes.length).toBeLessThanOrEqual(MAX_ECHOES_BY_SIZE[6]);
  });

  it("supports Twin Signals and Mirror Echo mutators cleanly in Lab mode", () => {
    const state = createGame("lab-mix", "lab", {
      gridSize: 7,
      twinSignals: true,
      mirrorEcho: true,
    });
    expect(state.signals).toHaveLength(2);
    // Step away from center (3,3) on turn 9 so the mirrored echo at (3,3) spawns cleanly
    const after9 = playActions(state, ["U", "R", "D", "L", "U", "R", "D", "R", "R"]);
    expect(after9.echoes).toHaveLength(1);
    expect(after9.echoes[0]?.mirrored).toBe(true);
    expect(after9.echoes[0]?.position).toEqual({ x: 3, y: 3 });
  });

  it("packs and unpacks U/D/L/R/P moves compactly and verifies replays identically", () => {
    const sampleMoves = "UDLRPUDLRPRRLLUUDDPPPUDLR";
    const packed = packMoves(sampleMoves);
    expect(unpackMoves(packed)).toBe(sampleMoves);

    let live = createGame("2026-12-13", "daily");
    const script: Action[] = ["U", "R", "R", "P", "D", "L", "U", "R", "D", "D", "L"];
    for (const act of script) {
      const next = step(live, act);
      if (next !== live) live = next;
    }

    const code = encodeReplayCode({
      mode: live.mode,
      seed: live.seed,
      moves: live.moves,
      mutators: live.mutators,
      handle: "Nova",
    });
    const decoded = decodeReplayCode(code);
    expect(decoded).not.toBeNull();
    expect(decoded?.handle).toBe("Nova");

    const verified = verifyRun(decoded!.seed, decoded!.moves, decoded!.mode, decoded!.mutators);
    expect(verified.valid).toBe(true);
    expect(verified.score).toBe(live.score);
    expect(verified.turns).toBe(live.turn);
    expect(verified.signals).toBe(live.signalsCollected);

    const timeline = buildReplayTimeline(live.seed, live.moves, live.mode, live.mutators);
    expect(timeline).toHaveLength(live.turn + 1);
    expect(timeline.at(-1)?.score).toBe(live.score);

    const card = buildShareCard(live, { streak: 4, percentile: 92 });
    expect(card).toContain(`Daily #${dailyNumber("2026-12-13")}`);
    expect(card).toContain("4d streak");
  });

  it("rejects tampered or illegal move sequences in verifyRun", () => {
    const badChar = verifyRun("2026-12-13", "UDX", "daily", DEFAULT_MUTATORS);
    expect(badChar.valid).toBe(false);

    // Moving left 5 times from x=2 hits a wall on step 3
    const wallCheat = verifyRun("2026-12-13", "LLLLL", "daily", DEFAULT_MUTATORS);
    expect(wallCheat.valid).toBe(false);
  });

  it("handles swipe thresholds, UTC daily seeds, and monotonic best scores", () => {
    expect(swipeDirection(23, -23)).toBeNull();
    expect(swipeDirection(24, 3)).toBe("R");
    expect(swipeDirection(-28, 8)).toBe("L");
    expect(swipeDirection(4, -30)).toBe("U");
    expect(swipeDirection(4, 30)).toBe("D");

    expect(dailySeed(new Date("2026-12-12T23:59:59Z"))).toBe("2026-12-12");
    expect(dailySeed(new Date("2026-12-13T00:00:00Z"))).toBe("2026-12-13");
    expect(bestScore(140, 90)).toBe(140);
    expect(bestScore(140, 210)).toBe(210);
  });
});
