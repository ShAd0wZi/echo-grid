import { createServerFn } from "@tanstack/react-start";
import type { PlayerBrain } from "../engine/playerModel";
import type {
  OnlineAdaptiveEntry,
  OnlineConnectionStatus,
  OnlinePlayerProfile,
  OnlineRivalChallengeEntry,
} from "../engine/supabaseClient";
import type {
  AdaptiveLeaderboardResponse,
  OnlinePlayersResponse,
  RivalChallengesResponse,
  SubmitAdaptiveInput,
  SubmitAdaptiveResult,
  SubmitRivalChallengeInput,
  SubmitRivalChallengeResult,
  UpsertProfileInput,
  UpsertProfileResult,
} from "../server/onlineService";

export type {
  AdaptiveLeaderboardResponse,
  OnlineAdaptiveEntry,
  OnlineConnectionStatus,
  OnlinePlayerProfile,
  OnlinePlayersResponse,
  OnlineRivalChallengeEntry,
  RivalChallengesResponse,
  SubmitAdaptiveInput,
  SubmitAdaptiveResult,
  SubmitRivalChallengeInput,
  SubmitRivalChallengeResult,
  UpsertProfileInput,
  UpsertProfileResult,
};

export const checkHandleAvailable = createServerFn({ method: "GET" })
  .inputValidator((input: { handle: string; clientId?: string }) => ({
    handle: String(input?.handle ?? ""),
    ...(input?.clientId ? { clientId: String(input.clientId) } : {}),
  }))
  .handler(async ({ data }) => {
    const { checkOnlineHandleAvailable } = await import("../server/onlineService");
    return checkOnlineHandleAvailable(data.handle, data.clientId);
  });

export const saveOnlineProfile = createServerFn({ method: "POST" })
  .inputValidator((input: UpsertProfileInput): UpsertProfileInput => input)
  .handler(async ({ data }): Promise<UpsertProfileResult> => {
    const { upsertOnlineProfile } = await import("../server/onlineService");
    return upsertOnlineProfile(data);
  });

export const restoreProfileWithCode = createServerFn({ method: "POST" })
  .inputValidator((input: { syncCodeHash: string; newClientId: string; newTokenHash: string }) => ({
    syncCodeHash: String(input?.syncCodeHash ?? ""),
    newClientId: String(input?.newClientId ?? ""),
    newTokenHash: String(input?.newTokenHash ?? ""),
  }))
  .handler(async ({ data }): Promise<UpsertProfileResult> => {
    const { restoreOnlineProfile } = await import("../server/onlineService");
    return restoreOnlineProfile(data);
  });

export const syncPlayerBrainOnline = createServerFn({ method: "POST" })
  .inputValidator(
    (input: {
      clientId: string;
      tokenHash: string;
      brain: PlayerBrain;
      ghostLevel: number;
      runsCount: number;
    }) => input,
  )
  .handler(async ({ data }) => {
    const { syncOnlinePlayerBrain } = await import("../server/onlineService");
    return syncOnlinePlayerBrain(data);
  });

export const getOnlinePlayers = createServerFn({ method: "GET" })
  .inputValidator((input: { search?: string; limit?: number; currentPlayerId?: string }) => ({
    ...(input?.search ? { search: String(input.search) } : {}),
    ...(input?.limit ? { limit: Number(input.limit) } : {}),
    ...(input?.currentPlayerId ? { currentPlayerId: String(input.currentPlayerId) } : {}),
  }))
  .handler(async ({ data }): Promise<OnlinePlayersResponse> => {
    const { fetchOnlinePlayers } = await import("../server/onlineService");
    return fetchOnlinePlayers(data);
  });

export const getPlayerByHandle = createServerFn({ method: "GET" })
  .inputValidator((input: { handle: string; currentPlayerId?: string }) => ({
    handle: String(input?.handle ?? ""),
    ...(input?.currentPlayerId ? { currentPlayerId: String(input.currentPlayerId) } : {}),
  }))
  .handler(async ({ data }) => {
    const { fetchOnlinePlayerByHandle } = await import("../server/onlineService");
    return fetchOnlinePlayerByHandle(data.handle, data.currentPlayerId);
  });

export const getPlayerChallenges = createServerFn({ method: "GET" })
  .inputValidator((input: { playerId: string; limit?: number }) => ({
    playerId: String(input?.playerId ?? ""),
    ...(input?.limit ? { limit: Number(input.limit) } : {}),
  }))
  .handler(async ({ data }): Promise<RivalChallengesResponse> => {
    const { fetchPlayerRivalChallenges } = await import("../server/onlineService");
    return fetchPlayerRivalChallenges(data.playerId, data.limit);
  });

export const getAdaptiveLeaderboard = createServerFn({ method: "GET" })
  .inputValidator((input: { currentPlayerId?: string; limit?: number }) => ({
    ...(input?.currentPlayerId ? { currentPlayerId: String(input.currentPlayerId) } : {}),
    ...(input?.limit ? { limit: Number(input.limit) } : {}),
  }))
  .handler(async ({ data }): Promise<AdaptiveLeaderboardResponse> => {
    const { fetchAdaptiveLeaderboard } = await import("../server/onlineService");
    return fetchAdaptiveLeaderboard(data.currentPlayerId, data.limit);
  });

export const submitAdaptiveRun = createServerFn({ method: "POST" })
  .inputValidator((input: SubmitAdaptiveInput): SubmitAdaptiveInput => input)
  .handler(async ({ data }): Promise<SubmitAdaptiveResult> => {
    const { submitVerifiedAdaptiveRun } = await import("../server/onlineService");
    return submitVerifiedAdaptiveRun(data);
  });

export const submitRivalChallenge = createServerFn({ method: "POST" })
  .inputValidator((input: SubmitRivalChallengeInput): SubmitRivalChallengeInput => input)
  .handler(async ({ data }): Promise<SubmitRivalChallengeResult> => {
    const { submitVerifiedRivalChallenge } = await import("../server/onlineService");
    return submitVerifiedRivalChallenge(data);
  });
