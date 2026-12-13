import {
  queryDailyLeaderboard,
  verifyAndSubmitDailyRun,
  type DailyEntry,
  type DailyLeaderboardResponse,
  type SubmitDailyInput,
  type SubmitDailyResult,
} from "../server/dailyService";

export type { DailyEntry, DailyLeaderboardResponse, SubmitDailyInput, SubmitDailyResult };

const LOCAL_DAILY_CACHE_PREFIX = "echo-grid:apk-daily:";

function hydrateLocalRuns(seed: string, clientId?: string): void {
  if (!clientId) return;
  try {
    const raw = localStorage.getItem(`${LOCAL_DAILY_CACHE_PREFIX}${seed}`);
    if (!raw) return;
    const saved = JSON.parse(raw) as SubmitDailyInput;
    if (saved?.seed === seed && saved?.moves) {
      void verifyAndSubmitDailyRun(saved);
    }
  } catch {
    // ignore storage errors
  }
}

export async function getDailyLeaderboard(args: {
  data: { seed: string; clientId?: string };
}): Promise<DailyLeaderboardResponse> {
  hydrateLocalRuns(args.data.seed, args.data.clientId);
  return queryDailyLeaderboard(args.data.seed, args.data.clientId);
}

export async function submitDailyRun(args: { data: SubmitDailyInput }): Promise<SubmitDailyResult> {
  const result = await verifyAndSubmitDailyRun(args.data);
  if (result.accepted) {
    try {
      localStorage.setItem(
        `${LOCAL_DAILY_CACHE_PREFIX}${args.data.seed}`,
        JSON.stringify(args.data),
      );
    } catch {
      // ignore
    }
  }
  return result;
}
