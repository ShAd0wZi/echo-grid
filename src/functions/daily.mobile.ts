import {
  queryDailyLeaderboard,
  verifyAndSubmitDailyRun,
  type DailyEntry,
  type DailyLeaderboardResponse,
  type SubmitDailyInput,
  type SubmitDailyResult,
} from "../server/dailyService";

export type { DailyEntry, DailyLeaderboardResponse, SubmitDailyInput, SubmitDailyResult };

export async function getDailyLeaderboard(args: {
  data: { seed: string; playerId?: string; clientId?: string };
}): Promise<DailyLeaderboardResponse> {
  return queryDailyLeaderboard(args.data.seed, args.data.playerId);
}

export async function submitDailyRun(args: {
  data: SubmitDailyInput & { playerId?: string };
}): Promise<SubmitDailyResult> {
  return verifyAndSubmitDailyRun(args.data, args.data.playerId);
}
