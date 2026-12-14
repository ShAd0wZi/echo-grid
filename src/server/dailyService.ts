import {
  queryOnlineDailyLeaderboard,
  verifyAndSubmitOnlineDailyRun,
  type DailyEntry,
  type DailyLeaderboardResponse,
  type SubmitDailyInput,
  type SubmitDailyResult,
} from "./onlineService";

export type { DailyEntry, DailyLeaderboardResponse, SubmitDailyInput, SubmitDailyResult };

/**
 * 100% real online Daily leaderboard backed directly by Supabase (zero mock bots).
 */
export async function queryDailyLeaderboard(
  seed: string,
  playerId?: string,
): Promise<DailyLeaderboardResponse> {
  return queryOnlineDailyLeaderboard(seed, playerId);
}

/**
 * Deterministically replays and verifies the submitted moves before persisting
 * the player's Daily score to Supabase.
 */
export async function verifyAndSubmitDailyRun(
  input: SubmitDailyInput,
  playerId?: string,
): Promise<SubmitDailyResult> {
  return verifyAndSubmitOnlineDailyRun(input, playerId);
}
