import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame, dailySeed, DEFAULT_MUTATORS, step, type Action } from "../engine/echoGrid";
import { queryDailyLeaderboard, verifyAndSubmitDailyRun } from "./dailyService";

function playFatalDailyRun(seed: string) {
  let state = createGame(seed, "daily", DEFAULT_MUTATORS, "medium");
  for (const act of ["U", "R", "D", "L"] as Action[]) {
    if (state.status !== "playing") break;
    const next = step(state, act);
    if (next !== state) state = next;
  }
  for (let i = 0; i < 200 && state.status === "playing"; i++) {
    if (state.echoes.length > 0) {
      let chosen = step(state, "P");
      const target = state.echoes[0]!.position;
      let bestDist = Math.abs(chosen.player.x - target.x) + Math.abs(chosen.player.y - target.y);
      if (chosen.status !== "dead") {
        for (const act of ["U", "D", "L", "R"] as Action[]) {
          const cand = step(state, act);
          if (cand === state) continue;
          if (cand.status === "dead") {
            chosen = cand;
            break;
          }
          if (cand.shields < state.shields) {
            chosen = cand;
            bestDist = -1;
            continue;
          }
          const candTarget = cand.echoes[0]?.position ?? target;
          const d = Math.abs(cand.player.x - candTarget.x) + Math.abs(cand.player.y - candTarget.y);
          if (d < bestDist) {
            chosen = cand;
            bestDist = d;
          }
        }
      }
      state = chosen;
    } else {
      state = step(state, "P");
    }
  }
  expect(state.status).toBe("dead");
  return state;
}

describe("Zero-Mock Online Daily Challenge Service", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("never injects fake Aria/Kairo/Sora bots when Supabase is unconfigured", async () => {
    const seed = dailySeed();
    const board = await queryDailyLeaderboard(seed, "test-player");
    expect(board.seed).toBe(seed);
    expect(board.status).toBe("unconfigured");
    expect(board.topRuns).toEqual([]);
    expect(board.totalRuns).toBe(0);
  });

  it("verifies legitimate move scores and rejects forged, unfinished, illegal, or stale submissions", async () => {
    const seed = dailySeed();
    const game = playFatalDailyRun(seed);

    // Without Supabase configured, replay still verifies score accurately and reports unconfigured cleanly
    const verifiedResult = await verifyAndSubmitDailyRun({
      seed,
      moves: game.moves,
      handle: "Tester",
      clientId: "unit-test-client",
      tokenHash: "0123456789abcdef0123456789abcdef",
    });
    expect(verifiedResult.verifiedScore).toBe(game.score);
    expect(verifiedResult.verifiedTurns).toBe(game.turn);
    expect(verifiedResult.status).toBe("unconfigured");
    expect(verifiedResult.accepted).toBe(false);

    // Unfinished 1-move run (status === "playing") is rejected immediately
    const unfinished = await verifyAndSubmitDailyRun({
      seed,
      moves: "U",
      handle: "EarlyExit",
      clientId: "early-client",
      tokenHash: "0123456789abcdef0123456789abcdef",
    });
    expect(unfinished.accepted).toBe(false);
    expect(unfinished.code).toBe("RUN_NOT_FINISHED");
    expect(unfinished.reason).toMatch(/RUN_NOT_FINISHED/);

    // Forged illegal wall sequence is rejected immediately by deterministic verification
    const rejected = await verifyAndSubmitDailyRun({
      seed,
      moves: "LLLLLLLLL",
      handle: "Cheater",
      clientId: "cheat-client",
      tokenHash: "0123456789abcdef0123456789abcdef",
    });
    expect(rejected.accepted).toBe(false);
    expect(rejected.reason).toMatch(/Illegal wall move/i);

    // Stale daily seed is rejected immediately
    const staleSeed = await verifyAndSubmitDailyRun({
      seed: "2020-01-01",
      moves: "U",
      handle: "Old",
      clientId: "old-client",
      tokenHash: "0123456789abcdef0123456789abcdef",
    });
    expect(staleSeed.accepted).toBe(false);
    expect(staleSeed.reason).toMatch(/outside today/i);
  });
});
