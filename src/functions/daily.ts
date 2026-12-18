import { createServerFn } from "@tanstack/react-start";
import type {
  DailyEntry,
  DailyLeaderboardResponse,
  SubmitDailyInput,
  SubmitDailyResult,
} from "../server/onlineService";

export type { DailyEntry, DailyLeaderboardResponse, SubmitDailyInput, SubmitDailyResult };

export const getDailyLeaderboard = createServerFn({ method: "GET" })
  .inputValidator((input: { seed: string; playerId?: string; clientId?: string }) => ({
    seed: String(input?.seed ?? ""),
    ...(input?.playerId ? { playerId: String(input.playerId) } : {}),
  }))
  .handler(async ({ data }): Promise<DailyLeaderboardResponse> => {
    const { queryDailyLeaderboard } = await import("../server/dailyService");
    return queryDailyLeaderboard(data.seed, data.playerId);
  });

export const submitDailyRun = createServerFn({ method: "POST" })
  .inputValidator(
    (
      input: SubmitDailyInput & { playerId?: string },
    ): SubmitDailyInput & { playerId?: string } => ({
      seed: String(input?.seed ?? ""),
      moves: String(input?.moves ?? ""),
      clientId: String(input?.clientId ?? ""),
      ...(input?.handle ? { handle: String(input.handle) } : {}),
      ...(input?.tokenHash ? { tokenHash: String(input.tokenHash) } : {}),
      ...(input?.playerId ? { playerId: String(input.playerId) } : {}),
      ...(typeof input?.claimedScore === "number" ? { claimedScore: input.claimedScore } : {}),
      ...(typeof input?.claimedSignals === "number"
        ? { claimedSignals: input.claimedSignals }
        : {}),
      ...(typeof input?.claimedTurns === "number" ? { claimedTurns: input.claimedTurns } : {}),
      ...(typeof input?.claimedPeakFlow === "number"
        ? { claimedPeakFlow: input.claimedPeakFlow }
        : {}),
    }),
  )
  .handler(async ({ data }): Promise<SubmitDailyResult> => {
    const { verifyAndSubmitDailyRun } = await import("../server/dailyService");
    return verifyAndSubmitDailyRun(data, data.playerId);
  });
