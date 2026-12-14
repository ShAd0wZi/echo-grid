import { describe, expect, it } from "vitest";
import { createGame, dailySeed, step, type Action } from "../engine/echoGrid";
import { queryDailyLeaderboard, verifyAndSubmitDailyRun } from "./dailyService";

describe("Zero-Mock Online Daily Challenge Service", () => {
  it("never injects fake Aria/Kairo/Sora bots when Supabase is unconfigured", async () => {
    const seed = dailySeed();
    const board = await queryDailyLeaderboard(seed, "test-player");
    expect(board.seed).toBe(seed);
    expect(board.status).toBe("unconfigured");
    expect(board.topRuns).toEqual([]);
    expect(board.totalRuns).toBe(0);
  });

  it("verifies legitimate move scores and rejects forged, illegal, or stale submissions", async () => {
    const seed = dailySeed();
    let game = createGame(seed, "daily");
    const script: Action[] = ["U", "R", "D", "L", "P", "U", "R", "R"];
    for (const act of script) {
      const next = step(game, act);
      if (next !== game) game = next;
    }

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
