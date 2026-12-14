import type { PlayerBrain } from "../engine/playerModel";
import type {
  OnlineAdaptiveEntry,
  OnlineConnectionStatus,
  OnlinePlayerProfile,
  OnlineRivalChallengeEntry,
} from "../engine/supabaseClient";
import {
  checkOnlineHandleAvailable,
  fetchAdaptiveLeaderboard,
  fetchOnlinePlayerByHandle,
  fetchOnlinePlayers,
  fetchPlayerRivalChallenges,
  restoreOnlineProfile,
  submitVerifiedAdaptiveRun,
  submitVerifiedRivalChallenge,
  syncOnlinePlayerBrain,
  upsertOnlineProfile,
  type AdaptiveLeaderboardResponse,
  type OnlinePlayersResponse,
  type RivalChallengesResponse,
  type SubmitAdaptiveInput,
  type SubmitAdaptiveResult,
  type SubmitRivalChallengeInput,
  type SubmitRivalChallengeResult,
  type UpsertProfileInput,
  type UpsertProfileResult,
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

export async function checkHandleAvailable(args: { data: { handle: string; clientId?: string } }) {
  return checkOnlineHandleAvailable(args.data.handle, args.data.clientId);
}

export async function saveOnlineProfile(args: {
  data: UpsertProfileInput;
}): Promise<UpsertProfileResult> {
  return upsertOnlineProfile(args.data);
}

export async function restoreProfileWithCode(args: {
  data: { syncCodeHash: string; newClientId: string; newTokenHash: string };
}): Promise<UpsertProfileResult> {
  return restoreOnlineProfile(args.data);
}

export async function syncPlayerBrainOnline(args: {
  data: {
    clientId: string;
    tokenHash: string;
    brain: PlayerBrain;
    ghostLevel: number;
    runsCount: number;
  };
}) {
  return syncOnlinePlayerBrain(args.data);
}

export async function getOnlinePlayers(args: {
  data: { search?: string; limit?: number; currentPlayerId?: string };
}): Promise<OnlinePlayersResponse> {
  return fetchOnlinePlayers(args.data);
}

export async function getPlayerByHandle(args: {
  data: { handle: string; currentPlayerId?: string };
}) {
  return fetchOnlinePlayerByHandle(args.data.handle, args.data.currentPlayerId);
}

export async function getPlayerChallenges(args: {
  data: { playerId: string; limit?: number };
}): Promise<RivalChallengesResponse> {
  return fetchPlayerRivalChallenges(args.data.playerId, args.data.limit);
}

export async function getAdaptiveLeaderboard(args: {
  data: { currentPlayerId?: string; limit?: number };
}): Promise<AdaptiveLeaderboardResponse> {
  return fetchAdaptiveLeaderboard(args.data.currentPlayerId, args.data.limit);
}

export async function submitAdaptiveRun(args: {
  data: SubmitAdaptiveInput;
}): Promise<SubmitAdaptiveResult> {
  return submitVerifiedAdaptiveRun(args.data);
}

export async function submitRivalChallenge(args: {
  data: SubmitRivalChallengeInput;
}): Promise<SubmitRivalChallengeResult> {
  return submitVerifiedRivalChallenge(args.data);
}
