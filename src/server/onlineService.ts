import { dailySeed, DEFAULT_MUTATORS, RULES_VERSION } from "../engine/echoGrid";
import {
  sanitizeBrain,
  type ArchetypeId,
  type AvatarGlyph,
  type PlayerBrain,
  type RivalProfile,
} from "../engine/playerModel";
import { verifyRun } from "../engine/replay";
import {
  invokeEdgeFunction,
  isSupabaseConfigured,
  normalizeLookupHandle,
  supabaseRpc,
  supabaseSelect,
  type OnlineAdaptiveEntry,
  type OnlineConnectionStatus,
  type OnlinePlayerProfile,
  type OnlineRivalChallengeEntry,
} from "../engine/supabaseClient";

export { normalizeLookupHandle };

export type DailyEntry = {
  id: string;
  seed: string;
  playerId?: string;
  handle: string;
  avatarGlyph?: AvatarGlyph;
  avatarHue?: number;
  score: number;
  signals: number;
  turns: number;
  peakFlow: number;
  moves: string;
  rulesVersion?: number;
  isCurrentUser?: boolean;
  createdAt: string;
};

export type DailyLeaderboardResponse = {
  rulesVersion?: number;
  seed: string;
  status: OnlineConnectionStatus;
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
  tokenHash?: string;
  claimedScore?: number;
  claimedSignals?: number;
  claimedTurns?: number;
  claimedPeakFlow?: number;
};

export type SubmitDailyResult = {
  accepted: boolean;
  reason?: string;
  code?: string;
  status: OnlineConnectionStatus;
  verifiedScore: number;
  verifiedSignals: number;
  verifiedTurns: number;
  rank?: number;
  totalRuns: number;
  percentile?: number;
  leaderboard: DailyLeaderboardResponse;
};

export type UpsertProfileInput = {
  clientId: string;
  tokenHash: string;
  handle: string;
  avatarGlyph: AvatarGlyph;
  avatarHue: number;
  bio: string;
  syncCodeHash?: string;
  brain?: PlayerBrain;
  archetype?: ArchetypeId;
  ghostLevel?: number;
};

export type UpsertProfileResult = {
  ok: boolean;
  status: OnlineConnectionStatus;
  profile?: OnlinePlayerProfile;
  code?: string;
  error?: string;
};

export type SubmitAdaptiveInput = {
  clientId: string;
  tokenHash: string;
  seed: string;
  moves: string;
  difficulty?: "easy" | "medium" | "hard";
  brainSnapshot: PlayerBrain;
  claimedScore?: number;
  claimedSignals?: number;
  claimedTurns?: number;
  claimedPeakFlow?: number;
};

export type SubmitAdaptiveResult = {
  accepted: boolean;
  status: OnlineConnectionStatus;
  reason?: string;
  code?: string;
  verifiedScore: number;
  verifiedSignals: number;
  verifiedTurns: number;
};

export type SubmitRivalChallengeInput = {
  clientId: string;
  tokenHash: string;
  defenderId: string;
  seed: string;
  moves: string;
  playerBrainSnapshot: PlayerBrain;
  rival: RivalProfile;
  challengeMode?: "rival" | "habit";
  claimedScore?: number;
  claimedSignals?: number;
  claimedTurns?: number;
  claimedWon?: boolean;
  claimedTargetScore?: number;
};

export type SubmitRivalChallengeResult = {
  accepted: boolean;
  status: OnlineConnectionStatus;
  reason?: string;
  code?: string;
  won: boolean;
  challengeMode?: "rival" | "habit";
  targetScore?: number;
  defenderHabitSummary?: string;
  challengerHabitSummary?: string;
  verifiedScore: number;
  verifiedSignals: number;
  verifiedTurns: number;
};

export type OnlinePlayersResponse = {
  status: OnlineConnectionStatus;
  players: OnlinePlayerProfile[];
};

export type AdaptiveLeaderboardResponse = {
  rulesVersion?: number;
  status: OnlineConnectionStatus;
  runs: OnlineAdaptiveEntry[];
};

export type RivalChallengesResponse = {
  status: OnlineConnectionStatus;
  challenges: OnlineRivalChallengeEntry[];
};

type RawPlayerRow = {
  id: string;
  handle: string;
  avatar_glyph: string;
  avatar_hue: number;
  bio: string;
  archetype: string;
  ghost_level: number;
  brain_json: unknown;
  runs_count: number;
  best_adaptive_score: number;
  best_daily_score: number;
  ghost_wins: number;
  ghost_losses: number;
  rival_wins: number;
  best_rules_version?: number;
  created_at: string;
  updated_at: string;
};

type RawDailyRow = {
  id: string;
  seed: string;
  player_id: string;
  handle: string;
  avatar_glyph: string;
  avatar_hue: number;
  score: number;
  signals: number;
  turns: number;
  peak_flow: number;
  moves: string;
  rules_version?: number;
  created_at: string;
};

type RawAdaptiveRow = {
  id: string;
  player_id: string;
  handle: string;
  avatar_glyph: string;
  avatar_hue: number;
  archetype: string;
  seed: string;
  score: number;
  signals: number;
  turns: number;
  peak_flow: number;
  adaptation_peak: number;
  moves: string;
  brain_snapshot: unknown;
  rules_version?: number;
  created_at: string;
};

type RawChallengeRow = {
  id: string;
  challenger_id: string;
  challenger_handle: string;
  defender_id: string;
  defender_handle: string;
  seed: string;
  target_score: number;
  challenger_score: number;
  signals: number;
  turns: number;
  won: boolean;
  moves: string;
  challenge_mode?: string;
  defender_habit_summary?: string;
  challenger_habit_summary?: string;
  created_at: string;
};

type EdgeVerifyResponse = {
  ok?: boolean;
  accepted?: boolean;
  code?: string;
  error?: string;
  reason?: string;
  verifiedScore?: number;
  verifiedSignals?: number;
  verifiedTurns?: number;
  won?: boolean;
  targetScore?: number;
  challengeMode?: "rival" | "habit";
  defenderHabitSummary?: string;
  challengerHabitSummary?: string;
};

const VALID_GLYPHS = new Set<AvatarGlyph>(["diamond", "orbit", "prism", "wave", "hex", "crown"]);

function cleanGlyph(raw?: string): AvatarGlyph {
  return raw && VALID_GLYPHS.has(raw as AvatarGlyph) ? (raw as AvatarGlyph) : "diamond";
}

function mapPlayerRow(row: RawPlayerRow, currentPlayerId?: string): OnlinePlayerProfile {
  const brain = sanitizeBrain(row.brain_json);
  const bestRulesVersion =
    typeof row.best_rules_version === "number" ? row.best_rules_version : undefined;
  const hasCompatibleScores = bestRulesVersion === undefined || bestRulesVersion >= RULES_VERSION;
  return {
    id: row.id,
    handle: row.handle,
    avatarGlyph: cleanGlyph(row.avatar_glyph),
    avatarHue: Math.max(0, Math.min(360, Number(row.avatar_hue) || 184)),
    bio: row.bio ?? "",
    archetype: (row.archetype as ArchetypeId) || brain.archetype,
    ghostLevel: Math.max(1, Math.min(20, Number(row.ghost_level) || 1)),
    brain,
    runsCount: Math.max(0, Number(row.runs_count) || 0),
    bestAdaptiveScore: hasCompatibleScores ? Math.max(0, Number(row.best_adaptive_score) || 0) : 0,
    bestDailyScore: hasCompatibleScores ? Math.max(0, Number(row.best_daily_score) || 0) : 0,
    ghostWins: Math.max(0, Number(row.ghost_wins) || 0),
    ghostLosses: Math.max(0, Number(row.ghost_losses) || 0),
    rivalWins: Math.max(0, Number(row.rival_wins) || 0),
    ...(bestRulesVersion !== undefined ? { bestRulesVersion } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isCurrentUser: Boolean(currentPlayerId && row.id === currentPlayerId),
  };
}

function isAllowedDailySeed(seed: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seed)) return false;
  const now = Date.now();
  const today = dailySeed(new Date(now));
  const yesterday = dailySeed(new Date(now - 86_400_000));
  const tomorrow = dailySeed(new Date(now + 86_400_000));
  return seed === today || seed === yesterday || seed === tomorrow;
}

export async function checkOnlineHandleAvailable(
  handle: string,
  clientId?: string,
): Promise<{ available: boolean; status: OnlineConnectionStatus }> {
  const cleaned = handle.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14);
  if (cleaned.length < 2)
    return { available: false, status: isSupabaseConfigured() ? "live" : "unconfigured" };

  const res = await supabaseRpc<boolean>(
    "check_handle_available",
    {
      p_handle: cleaned,
      p_client_id: clientId ?? null,
    },
    true,
  );
  if (res.status !== "live") {
    return { available: true, status: res.status };
  }
  return { available: Boolean(res.data), status: "live" };
}

export async function upsertOnlineProfile(input: UpsertProfileInput): Promise<UpsertProfileResult> {
  const cleanHandle = input.handle.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14);
  if (cleanHandle.length < 2) {
    return { ok: false, status: "live", error: "Handle must be 2–14 letters, numbers, - or _." };
  }

  const res = await supabaseRpc<RawPlayerRow>(
    "upsert_player_profile",
    {
      p_client_id: input.clientId,
      p_token_hash: input.tokenHash,
      p_handle: cleanHandle,
      p_avatar_glyph: cleanGlyph(input.avatarGlyph),
      p_avatar_hue: Math.max(0, Math.min(360, Math.round(input.avatarHue))),
      p_bio: input.bio.trim().slice(0, 48),
      p_sync_code_hash: input.syncCodeHash ?? null,
      p_brain_json: input.brain ?? {},
      p_archetype: input.archetype ?? input.brain?.archetype ?? "uncalibrated",
      p_ghost_level: input.ghostLevel ?? 1,
    },
    true,
  );

  if (res.status !== "live") {
    return { ok: false, status: res.status, error: res.error ?? "Supabase not connected." };
  }
  if (res.error || !res.data) {
    const friendly = res.error?.includes("HANDLE_TAKEN")
      ? "That handle is already claimed — try another."
      : res.error?.includes("UNAUTHORIZED_PROFILE")
        ? "Profile credentials didn't match. Restore with your Sync Code."
        : res.error?.includes("INVALID_SYNC_CODE")
          ? "Invalid sync code format — try rotating your Sync Code."
          : (res.error ?? "Could not save profile.");
    return { ok: false, status: "live", error: friendly };
  }

  return {
    ok: true,
    status: "live",
    profile: mapPlayerRow(res.data, res.data.id),
  };
}

export async function restoreOnlineProfile(params: {
  syncCodeHash: string;
  newClientId: string;
  newTokenHash: string;
}): Promise<UpsertProfileResult> {
  const edgeRes = await invokeEdgeFunction<{
    ok?: boolean;
    code?: string;
    error?: string;
    profile?: RawPlayerRow;
  }>(
    "verify-run",
    {
      action: "restore_profile",
      syncCodeHash: params.syncCodeHash,
      newClientId: params.newClientId,
      newTokenHash: params.newTokenHash,
    },
    true,
  );

  if (edgeRes.status === "unconfigured") {
    return {
      ok: false,
      status: "unconfigured",
      error: "Connect Supabase to restore an online profile.",
    };
  }
  if (edgeRes.status === "offline") {
    return {
      ok: false,
      status: "offline",
      error: edgeRes.error ?? "Network error restoring profile.",
    };
  }
  if (edgeRes.httpStatus === 429 || edgeRes.code === "RATE_LIMITED") {
    return {
      ok: false,
      status: "live",
      code: "RATE_LIMITED",
      error: "Too many sync restore attempts. Please wait 15 minutes and try again.",
    };
  }
  if (edgeRes.code === "PROFILE_NOT_FOUND") {
    return {
      ok: false,
      status: "live",
      code: "PROFILE_NOT_FOUND",
      error: "No profile matched that Sync Code.",
    };
  }
  if (edgeRes.httpStatus >= 400 || !edgeRes.data?.ok || !edgeRes.data.profile) {
    return {
      ok: false,
      status: "live",
      ...(edgeRes.code ? { code: edgeRes.code } : {}),
      error: edgeRes.error ?? "Could not restore profile.",
    };
  }

  return {
    ok: true,
    status: "live",
    profile: mapPlayerRow(edgeRes.data.profile, edgeRes.data.profile.id),
  };
}

export async function syncOnlinePlayerBrain(params: {
  clientId: string;
  tokenHash: string;
  brain: PlayerBrain;
  ghostLevel: number;
  runsCount: number;
}): Promise<{ synced: boolean; status: OnlineConnectionStatus }> {
  const res = await supabaseRpc<boolean>(
    "sync_player_brain",
    {
      p_client_id: params.clientId,
      p_token_hash: params.tokenHash,
      p_brain_json: params.brain,
      p_archetype: params.brain.archetype,
      p_ghost_level: params.ghostLevel,
      p_runs_count: params.runsCount,
    },
    true,
  );
  return { synced: Boolean(res.data), status: res.status };
}

const VALID_SEARCH_RE = /^[a-zA-Z0-9_-]{1,14}$/;

/**
 * Escapes PostgreSQL / PostgREST LIKE/ILIKE metacharacters (`\`, `%`, `_`, `*`)
 * so literal underscores or wildcards in handles cannot match arbitrary characters.
 */
export function escapePostgrestLikePattern(raw: string): string {
  return raw.replace(/[\\%_*]/g, (ch) => `\\${ch}`);
}

export async function fetchOnlinePlayers(options?: {
  search?: string;
  limit?: number;
  currentPlayerId?: string;
}): Promise<OnlinePlayersResponse> {
  const limit = Math.max(1, Math.min(100, options?.limit ?? 40));
  const rawSearch = (options?.search ?? "").trim();
  let cleanSearch = "";
  if (rawSearch.length > 0) {
    const withoutAt = rawSearch.replace(/^@/, "");
    if (!VALID_SEARCH_RE.test(withoutAt)) {
      return { status: isSupabaseConfigured() ? "live" : "unconfigured", players: [] };
    }
    cleanSearch = withoutAt;
  }
  const escapedSearch = escapePostgrestLikePattern(cleanSearch);
  const filter = escapedSearch ? `&handle=ilike.*${encodeURIComponent(escapedSearch)}*` : "";
  const query = `public_players?select=*&order=best_adaptive_score.desc,ghost_wins.desc,updated_at.desc&limit=${limit}${filter}`;

  const res = await supabaseSelect<RawPlayerRow[]>(query, true);
  if (res.status !== "live" || !res.data) {
    return { status: res.status, players: [] };
  }
  const needle = cleanSearch.toLowerCase();
  const filtered = needle
    ? res.data.filter((r) => r.handle.toLowerCase().includes(needle))
    : res.data;
  return {
    status: "live",
    players: filtered.map((r) => mapPlayerRow(r, options?.currentPlayerId)),
  };
}

export async function fetchOnlinePlayerByHandle(
  handle: string,
  currentPlayerId?: string,
): Promise<{ status: OnlineConnectionStatus; player: OnlinePlayerProfile | null }> {
  const normalized = normalizeLookupHandle(handle);
  if (!normalized) {
    return { status: isSupabaseConfigured() ? "live" : "unconfigured", player: null };
  }

  const escaped = escapePostgrestLikePattern(normalized);
  const query = `public_players?select=*&handle=ilike.${encodeURIComponent(escaped)}&limit=5`;
  const res = await supabaseSelect<RawPlayerRow[]>(query, true);
  if (res.status !== "live" || !res.data || res.data.length === 0) {
    return { status: res.status, player: null };
  }
  const exact = res.data.find((row) => row.handle.toLowerCase() === normalized.toLowerCase());
  if (!exact) {
    return { status: "live", player: null };
  }
  return {
    status: "live",
    player: mapPlayerRow(exact, currentPlayerId),
  };
}

export async function fetchPlayerRivalChallenges(
  playerId: string,
  limit = 20,
): Promise<RivalChallengesResponse> {
  if (!playerId)
    return { status: isSupabaseConfigured() ? "live" : "unconfigured", challenges: [] };
  const safeLimit = Math.max(1, Math.min(50, limit));
  const query = `rival_challenges?select=*&or=(defender_id.eq.${encodeURIComponent(playerId)},challenger_id.eq.${encodeURIComponent(playerId)})&order=created_at.desc&limit=${safeLimit}`;

  const res = await supabaseSelect<RawChallengeRow[]>(query, true);
  if (res.status !== "live" || !res.data) {
    return { status: res.status, challenges: [] };
  }
  return {
    status: "live",
    challenges: res.data.map((r) => ({
      id: r.id,
      challengerId: r.challenger_id,
      challengerHandle: r.challenger_handle,
      defenderId: r.defender_id,
      defenderHandle: r.defender_handle,
      seed: r.seed,
      targetScore: r.target_score,
      challengerScore: r.challenger_score,
      signals: r.signals,
      turns: r.turns,
      won: r.won,
      moves: r.moves,
      ...(r.challenge_mode === "habit" || r.challenge_mode === "rival"
        ? { challengeMode: r.challenge_mode }
        : {}),
      ...(r.defender_habit_summary ? { defenderHabitSummary: r.defender_habit_summary } : {}),
      ...(r.challenger_habit_summary ? { challengerHabitSummary: r.challenger_habit_summary } : {}),
      createdAt: r.created_at,
    })),
  };
}

export async function fetchAdaptiveLeaderboard(
  currentPlayerId?: string,
  limit = 30,
): Promise<AdaptiveLeaderboardResponse> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const versionedQuery = `adaptive_runs?rules_version=eq.${RULES_VERSION}&select=*&order=score.desc,turns.asc&limit=${safeLimit}`;
  let res = await supabaseSelect<RawAdaptiveRow[]>(versionedQuery, true);
  let usedFallback = false;

  if (res.status === "offline" && res.error?.includes("rules_version")) {
    usedFallback = true;
    const legacyQuery = `adaptive_runs?select=*&order=score.desc,turns.asc&limit=${safeLimit}`;
    res = await supabaseSelect<RawAdaptiveRow[]>(legacyQuery, true);
  }

  if (res.status !== "live" || !res.data) {
    return { rulesVersion: RULES_VERSION, status: res.status, runs: [] };
  }

  const filteredRows = res.data.filter((r) => {
    if (typeof r.rules_version === "number") {
      return r.rules_version === RULES_VERSION;
    }
    if (!usedFallback) return true;
    return r.seed.includes(`-r${RULES_VERSION}-`);
  });

  return {
    rulesVersion: RULES_VERSION,
    status: "live",
    runs: filteredRows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      handle: r.handle,
      avatarGlyph: cleanGlyph(r.avatar_glyph),
      avatarHue: Math.max(0, Math.min(360, Number(r.avatar_hue) || 184)),
      archetype: (r.archetype as ArchetypeId) || "architect",
      seed: r.seed,
      score: r.score,
      signals: r.signals,
      turns: r.turns,
      peakFlow: r.peak_flow,
      adaptationPeak: r.adaptation_peak,
      moves: r.moves,
      brainSnapshot: sanitizeBrain(r.brain_snapshot),
      rulesVersion: typeof r.rules_version === "number" ? r.rules_version : RULES_VERSION,
      createdAt: r.created_at,
      isCurrentUser: Boolean(currentPlayerId && r.player_id === currentPlayerId),
    })),
  };
}

export async function submitVerifiedAdaptiveRun(
  input: SubmitAdaptiveInput,
): Promise<SubmitAdaptiveResult> {
  const brain = sanitizeBrain(input.brainSnapshot);
  const diff =
    input.difficulty === "easy" || input.difficulty === "hard" || input.difficulty === "medium"
      ? input.difficulty
      : input.seed.startsWith("flow-easy-")
        ? "easy"
        : input.seed.startsWith("flow-hard-")
          ? "hard"
          : "medium";
  const verified = verifyRun(input.seed, input.moves, "flow", DEFAULT_MUTATORS, diff, {
    playerBrain: brain,
  });

  if (!verified.valid || verified.turns === 0) {
    return {
      accepted: false,
      status: isSupabaseConfigured() ? "live" : "unconfigured",
      code: "INVALID_REPLAY",
      reason: verified.reason ?? "Invalid move sequence.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  if (!verified.finished || verified.state.status !== "dead") {
    return {
      accepted: false,
      status: isSupabaseConfigured() ? "live" : "unconfigured",
      code: "RUN_NOT_FINISHED",
      reason: "RUN_NOT_FINISHED: Live runs must end fatally before submitting.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  const edgeRes = await invokeEdgeFunction<EdgeVerifyResponse>(
    "verify-run",
    {
      action: "adaptive",
      rulesVersion: RULES_VERSION,
      clientId: input.clientId,
      tokenHash: input.tokenHash,
      seed: input.seed,
      moves: input.moves,
      difficulty: diff,
      brainSnapshot: brain,
      claimedScore: input.claimedScore ?? verified.score,
      claimedSignals: input.claimedSignals ?? verified.signals,
      claimedTurns: input.claimedTurns ?? verified.turns,
      claimedPeakFlow: input.claimedPeakFlow ?? verified.peakFlow,
    },
    true,
  );

  if (edgeRes.status !== "live" || edgeRes.httpStatus >= 400 || !edgeRes.data?.accepted) {
    return {
      accepted: false,
      status: edgeRes.status,
      ...(edgeRes.code ? { code: edgeRes.code } : {}),
      reason:
        edgeRes.data?.reason ?? edgeRes.error ?? "Could not verify and save run via Edge Function.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  return {
    accepted: true,
    status: "live",
    verifiedScore: edgeRes.data.verifiedScore ?? verified.score,
    verifiedSignals: edgeRes.data.verifiedSignals ?? verified.signals,
    verifiedTurns: edgeRes.data.verifiedTurns ?? verified.turns,
  };
}

export async function submitVerifiedRivalChallenge(
  input: SubmitRivalChallengeInput,
): Promise<SubmitRivalChallengeResult> {
  const playerBrain = sanitizeBrain(input.playerBrainSnapshot);
  const cleanRival: RivalProfile = {
    ...input.rival,
    brain: sanitizeBrain(input.rival.brain),
  };

  const verified = verifyRun(input.seed, input.moves, "rival", DEFAULT_MUTATORS, "medium", {
    playerBrain,
    rival: cleanRival,
  });

  if (!verified.valid || verified.turns === 0) {
    return {
      accepted: false,
      status: isSupabaseConfigured() ? "live" : "unconfigured",
      code: "INVALID_REPLAY",
      reason: verified.reason ?? "Invalid challenge replay.",
      won: false,
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  if (!verified.finished || verified.state.status !== "dead") {
    return {
      accepted: false,
      status: isSupabaseConfigured() ? "live" : "unconfigured",
      code: "RUN_NOT_FINISHED",
      reason: "RUN_NOT_FINISHED: Challenge runs must end fatally before submitting.",
      won: false,
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  const challengeMode = input.challengeMode === "habit" ? "habit" : "rival";
  const localWon = verified.score >= cleanRival.targetScore;
  const edgeRes = await invokeEdgeFunction<EdgeVerifyResponse>(
    "verify-run",
    {
      action: "rival",
      challengeMode,
      rulesVersion: RULES_VERSION,
      clientId: input.clientId,
      tokenHash: input.tokenHash,
      defenderId: input.defenderId,
      defenderHandle: cleanRival.handle,
      seed: input.seed,
      moves: input.moves,
      playerBrainSnapshot: playerBrain,
      claimedTargetScore: input.claimedTargetScore ?? cleanRival.targetScore,
      claimedScore: input.claimedScore ?? verified.score,
      claimedSignals: input.claimedSignals ?? verified.signals,
      claimedTurns: input.claimedTurns ?? verified.turns,
      claimedWon: input.claimedWon ?? localWon,
    },
    true,
  );

  if (edgeRes.status !== "live" || edgeRes.httpStatus >= 400 || !edgeRes.data?.accepted) {
    return {
      accepted: false,
      status: edgeRes.status,
      ...(edgeRes.code ? { code: edgeRes.code } : {}),
      reason:
        edgeRes.data?.reason ?? edgeRes.error ?? "Could not verify and record rival challenge.",
      won: localWon,
      challengeMode,
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
    };
  }

  return {
    accepted: true,
    status: "live",
    won: edgeRes.data.won ?? localWon,
    challengeMode: edgeRes.data.challengeMode ?? challengeMode,
    ...(edgeRes.data.targetScore !== undefined ? { targetScore: edgeRes.data.targetScore } : {}),
    ...(edgeRes.data.defenderHabitSummary
      ? { defenderHabitSummary: edgeRes.data.defenderHabitSummary }
      : {}),
    ...(edgeRes.data.challengerHabitSummary
      ? { challengerHabitSummary: edgeRes.data.challengerHabitSummary }
      : {}),
    verifiedScore: edgeRes.data.verifiedScore ?? verified.score,
    verifiedSignals: edgeRes.data.verifiedSignals ?? verified.signals,
    verifiedTurns: edgeRes.data.verifiedTurns ?? verified.turns,
  };
}

export async function queryOnlineDailyLeaderboard(
  seed: string,
  currentPlayerId?: string,
): Promise<DailyLeaderboardResponse> {
  const safeSeed = /^\d{4}-\d{2}-\d{2}$/.test(seed) ? seed : dailySeed();
  const versionedQuery = `daily_runs?seed=eq.${encodeURIComponent(safeSeed)}&rules_version=eq.${RULES_VERSION}&select=id,seed,player_id,handle,avatar_glyph,avatar_hue,score,signals,turns,peak_flow,moves,rules_version,created_at&order=score.desc,turns.asc&limit=100`;

  let res = await supabaseSelect<RawDailyRow[]>(versionedQuery, true);
  let usedFallback = false;

  if (res.status === "offline" && res.error?.includes("rules_version")) {
    usedFallback = true;
    const legacyQuery = `daily_runs?seed=eq.${encodeURIComponent(safeSeed)}&select=id,seed,player_id,handle,avatar_glyph,avatar_hue,score,signals,turns,peak_flow,moves,created_at&order=score.desc,turns.asc&limit=100`;
    res = await supabaseSelect<RawDailyRow[]>(legacyQuery, true);
  }

  if (res.status !== "live" || !res.data) {
    return {
      rulesVersion: RULES_VERSION,
      seed: safeSeed,
      status: res.status,
      totalRuns: 0,
      topRuns: [],
    };
  }

  const compatibleRows = res.data.filter((r) => {
    if (typeof r.rules_version === "number") {
      return r.rules_version === RULES_VERSION;
    }
    if (!usedFallback) return true;
    if (r.id.startsWith(`r${RULES_VERSION}:`)) return true;
    const verified = verifyRun(r.seed, r.moves, "daily", DEFAULT_MUTATORS);
    return verified.valid && verified.score === r.score;
  });

  const entries: DailyEntry[] = compatibleRows.map((r) => ({
    id: r.id,
    seed: r.seed,
    playerId: r.player_id,
    handle: r.handle,
    avatarGlyph: cleanGlyph(r.avatar_glyph),
    avatarHue: Math.max(0, Math.min(360, Number(r.avatar_hue) || 184)),
    score: r.score,
    signals: r.signals,
    turns: r.turns,
    peakFlow: r.peak_flow,
    moves: r.moves,
    rulesVersion: typeof r.rules_version === "number" ? r.rules_version : RULES_VERSION,
    isCurrentUser: Boolean(currentPlayerId && r.player_id === currentPlayerId),
    createdAt: r.created_at,
  }));

  const response: DailyLeaderboardResponse = {
    rulesVersion: RULES_VERSION,
    seed: safeSeed,
    status: "live",
    totalRuns: entries.length,
    topRuns: entries.slice(0, 25),
  };

  if (currentPlayerId) {
    const myIdx = entries.findIndex((e) => e.playerId === currentPlayerId);
    const mine = myIdx >= 0 ? entries[myIdx] : undefined;
    if (mine) {
      response.myBest = mine;
      response.myRank = myIdx + 1;
      response.myPercentile =
        entries.length <= 1
          ? 100
          : Math.max(1, Math.round(((entries.length - (myIdx + 1)) / (entries.length - 1)) * 100));
    }
  }

  return response;
}

export async function verifyAndSubmitOnlineDailyRun(
  input: SubmitDailyInput,
  currentPlayerId?: string,
): Promise<SubmitDailyResult> {
  const seed = input.seed.trim();
  if (!isAllowedDailySeed(seed)) {
    const leaderboard = await queryOnlineDailyLeaderboard(dailySeed(), currentPlayerId);
    return {
      accepted: false,
      status: leaderboard.status,
      reason: "Seed is outside today's UTC daily window.",
      verifiedScore: 0,
      verifiedSignals: 0,
      verifiedTurns: 0,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  const verified = verifyRun(seed, input.moves, "daily", DEFAULT_MUTATORS);
  if (!verified.valid || verified.turns === 0) {
    const leaderboard = await queryOnlineDailyLeaderboard(seed, currentPlayerId);
    return {
      accepted: false,
      status: leaderboard.status,
      code: "INVALID_REPLAY",
      reason: verified.reason ?? "Invalid move sequence.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  if (!verified.finished || verified.state.status !== "dead") {
    const leaderboard = await queryOnlineDailyLeaderboard(seed, currentPlayerId);
    return {
      accepted: false,
      status: leaderboard.status,
      code: "RUN_NOT_FINISHED",
      reason: "RUN_NOT_FINISHED: Daily runs must end fatally before submitting.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  if (!input.tokenHash) {
    const leaderboard = await queryOnlineDailyLeaderboard(seed, currentPlayerId);
    return {
      accepted: false,
      status: leaderboard.status,
      reason: "Create a profile first to publish to the online leaderboard.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  if (currentPlayerId && isSupabaseConfigured()) {
    const existing = await supabaseSelect<Array<{ id: string }>>(
      `daily_runs?seed=eq.${encodeURIComponent(seed)}&player_id=eq.${encodeURIComponent(currentPlayerId)}&rules_version=eq.${RULES_VERSION}&select=id&limit=1`,
      true,
    );
    if (existing.status === "live" && Array.isArray(existing.data) && existing.data.length > 0) {
      const leaderboard = await queryOnlineDailyLeaderboard(seed, currentPlayerId);
      return {
        accepted: false,
        status: "live",
        reason: "Daily attempt already recorded for today (1 counted attempt per day).",
        verifiedScore: verified.score,
        verifiedSignals: verified.signals,
        verifiedTurns: verified.turns,
        totalRuns: leaderboard.totalRuns,
        ...(leaderboard.myRank !== undefined ? { rank: leaderboard.myRank } : {}),
        ...(leaderboard.myPercentile !== undefined ? { percentile: leaderboard.myPercentile } : {}),
        leaderboard,
      };
    }
  }

  const edgeRes = await invokeEdgeFunction<EdgeVerifyResponse>(
    "verify-run",
    {
      action: "daily",
      rulesVersion: RULES_VERSION,
      clientId: input.clientId,
      tokenHash: input.tokenHash,
      seed,
      moves: input.moves,
      claimedScore: input.claimedScore ?? verified.score,
      claimedSignals: input.claimedSignals ?? verified.signals,
      claimedTurns: input.claimedTurns ?? verified.turns,
      claimedPeakFlow: input.claimedPeakFlow ?? verified.peakFlow,
    },
    true,
  );

  const leaderboard = await queryOnlineDailyLeaderboard(seed, currentPlayerId);
  if (edgeRes.status !== "live" || edgeRes.httpStatus >= 400 || !edgeRes.data?.accepted) {
    return {
      accepted: false,
      status: edgeRes.status,
      ...(edgeRes.code ? { code: edgeRes.code } : {}),
      reason: edgeRes.data?.reason ?? edgeRes.error ?? "Supabase verification unavailable.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  return {
    accepted: true,
    status: "live",
    verifiedScore: edgeRes.data.verifiedScore ?? verified.score,
    verifiedSignals: edgeRes.data.verifiedSignals ?? verified.signals,
    verifiedTurns: edgeRes.data.verifiedTurns ?? verified.turns,
    totalRuns: leaderboard.totalRuns,
    ...(leaderboard.myRank !== undefined ? { rank: leaderboard.myRank } : {}),
    ...(leaderboard.myPercentile !== undefined ? { percentile: leaderboard.myPercentile } : {}),
    leaderboard,
  };
}
