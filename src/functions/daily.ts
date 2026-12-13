import { createServerFn } from "@tanstack/react-start";

export type DailyEntry = {
  id: string;
  seed: string;
  handle: string;
  score: number;
  signals: number;
  turns: number;
  peakFlow: number;
  moves: string;
  isCurrentUser?: boolean;
  isBenchmark?: boolean;
  createdAt: string;
};

export type DailyLeaderboardResponse = {
  seed: string;
  source: "supabase" | "memory";
  totalRuns: number;
  topRuns: DailyEntry[];
  myBest?: DailyEntry;
  myRank?: number;
  myPercentile?: number;
};

export type SubmitDailyInput = {
  seed: string;
  moves: string;
  handle?: string;
  clientId: string;
};

export type SubmitDailyResult = {
  accepted: boolean;
  reason?: string;
  verifiedScore: number;
  verifiedSignals: number;
  verifiedTurns: number;
  rank?: number;
  totalRuns: number;
  percentile?: number;
  leaderboard: DailyLeaderboardResponse;
};

export const getDailyLeaderboard = createServerFn({ method: "GET" })
  .inputValidator((input: { seed: string; clientId?: string }) => ({
    seed: String(input?.seed ?? ""),
    ...(input?.clientId ? { clientId: String(input.clientId) } : {}),
  }))
  .handler(async ({ data }): Promise<DailyLeaderboardResponse> => {
    const { queryDailyLeaderboard } = await import("../server/dailyService");
    return queryDailyLeaderboard(data.seed, data.clientId);
  });

export const submitDailyRun = createServerFn({ method: "POST" })
  .inputValidator((input: SubmitDailyInput): SubmitDailyInput => ({
    seed: String(input?.seed ?? ""),
    moves: String(input?.moves ?? ""),
    clientId: String(input?.clientId ?? ""),
    ...(input?.handle ? { handle: String(input.handle) } : {}),
  }))
  .handler(async ({ data }): Promise<SubmitDailyResult> => {
    const { verifyAndSubmitDailyRun } = await import("../server/dailyService");
    return verifyAndSubmitDailyRun(data);
  });
