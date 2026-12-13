import { describe, expect, it } from "vitest";
import { createGame, dailySeed, step, type Action } from "../engine/echoGrid";
import { queryDailyLeaderboard, verifyAndSubmitDailyRun } from "./dailyService";

describe("Verified Daily Challenge Service", () => {
  it("generates genuine verifiable benchmark runs for any daily seed", async () => {
    const seed = dailySeed();
    const board = await queryDailyLeaderboard(seed, "test-player");
    expect(board.seed).toBe(seed);
    expect(board.topRuns.length).toBeGreaterThanOrEqual(2);
    expect(board.topRuns.every((run) => run.score > 0 && run.moves.length > 0)).toBe(true);
  });

  it("verifies and accepts legitimate moves while rejecting forged/illegal submissions", async () => {
    const seed = dailySeed();
    let game = createGame(seed, "daily");
    const script: Action[] = ["U", "R", "D", "L", "P", "U", "R", "R"];
    for (const act of script) {
      const next = step(game, act);
      if (next !== game) game = next;
    }

    const accepted = await verifyAndSubmitDailyRun({
      seed,
      moves: game.moves,
      handle: "Tester",
      clientId: "unit-test-client",
    });

    expect(accepted.accepted).toBe(true);
    expect(accepted.verifiedScore).toBe(game.score);
    expect(accepted.verifiedTurns).toBe(game.turn);
    expect(accepted.rank).toBeGreaterThanOrEqual(1);

    const rejected = await verifyAndSubmitDailyRun({
      seed,
      moves: "LLLLLLLLL",
      handle: "Cheater",
      clientId: "cheat-client",
    });
    expect(rejected.accepted).toBe(false);

    const staleSeed = await verifyAndSubmitDailyRun({
      seed: "2020-01-01",
      moves: "U",
      handle: "Old",
      clientId: "old-client",
    });
    expect(staleSeed.accepted).toBe(false);
  });
});
