import { dailySeed, DEFAULT_MUTATORS, type Difficulty } from "../../../src/engine/echoGrid.ts";
import {
  deriveFriendHabitSummary,
  deriveLearnedHabitInsight,
  sanitizeBrain,
  type ArchetypeId,
  type AvatarGlyph,
  type RivalProfile,
} from "../../../src/engine/playerModel.ts";
import { RULES_VERSION, verifyRun } from "../../../src/engine/replay.ts";

export type VerifyRunEnv = {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchFn?: typeof fetch;
  now?: Date;
};

type VerifyAction = "daily" | "adaptive" | "rival" | "restore_profile";

type PlayerSecretRow = {
  player_id: string;
  client_id: string;
  token_hash: string;
};

type PlayerRow = {
  id: string;
  handle: string;
  avatar_glyph: string;
  avatar_hue: number;
  bio?: string;
  archetype: string;
  ghost_level: number;
  brain_json: unknown;
  best_adaptive_score: number;
  best_rules_version?: number;
  ghost_wins?: number;
  ghost_losses?: number;
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_GLYPHS = new Set<AvatarGlyph>(["diamond", "orbit", "prism", "wave", "hex", "crown"]);

function cleanGlyph(raw?: string): AvatarGlyph {
  return raw && VALID_GLYPHS.has(raw as AvatarGlyph) ? (raw as AvatarGlyph) : "diamond";
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function rejectRun(
  status: number,
  code: string,
  error: string,
  extra?: Record<string, unknown>,
): Response {
  return jsonResponse(status, {
    ok: false,
    accepted: false,
    code,
    error,
    reason: error,
    ...(extra ?? {}),
  });
}

function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isAllowedDailySeedAt(seed: string, nowMs: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seed)) return false;
  const today = dailySeed(new Date(nowMs));
  const yesterday = dailySeed(new Date(nowMs - 86_400_000));
  const tomorrow = dailySeed(new Date(nowMs + 86_400_000));
  return seed === today || seed === yesterday || seed === tomorrow;
}

function extractClientIp(req: Request): string | null {
  const cfIp = req.headers.get("cf-connecting-ip")?.split(",")[0]?.trim();
  if (cfIp) return cfIp;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return null;
}

function normalizeAction(raw: unknown): VerifyAction | null {
  if (raw === "daily" || raw === "adaptive" || raw === "rival" || raw === "restore_profile") {
    return raw;
  }
  if (raw === "flow") return "adaptive";
  return null;
}

function readOptionalInt(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return Number.NaN;
}

async function serviceRestGet<T>(
  baseUrl: string,
  serviceRoleKey: string,
  pathWithQuery: string,
  fetchFn: typeof fetch,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const res = await fetchFn(`${baseUrl}/rest/v1/${pathWithQuery}`, {
    method: "GET",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { ok: false, status: res.status, data: null, error: errText || `HTTP ${res.status}` };
  }
  const data = (await res.json()) as T;
  return { ok: true, status: res.status, data };
}

async function serviceRestRpc<T>(
  baseUrl: string,
  serviceRoleKey: string,
  fnName: string,
  payload: Record<string, unknown>,
  fetchFn: typeof fetch,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const res = await fetchFn(`${baseUrl}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { message?: string; error?: string };
      if (parsed.message) message = parsed.message;
      else if (parsed.error) message = parsed.error;
    } catch {
      // ignore non-JSON body
    }
    return { ok: false, status: res.status, data: null, error: message };
  }

  const text = await res.text();
  if (!text) return { ok: true, status: res.status, data: null };
  return { ok: true, status: res.status, data: JSON.parse(text) as T };
}

function isLegacySignatureError(error?: string): boolean {
  if (!error) return false;
  return (
    error.includes("PGRST202") ||
    error.includes("Could not find the function") ||
    error.includes("p_challenge_mode")
  );
}

export async function handleVerifyRunRequest(req: Request, env: VerifyRunEnv): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return rejectRun(405, "METHOD_NOT_ALLOWED", "Only POST requests are supported.");
  }

  const baseUrl = env.supabaseUrl.trim().replace(/\/$/, "");
  const serviceRoleKey = env.serviceRoleKey.trim();
  if (!baseUrl || !serviceRoleKey) {
    return rejectRun(503, "SERVER_MISCONFIGURED", "Supabase service credentials are not set.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return rejectRun(400, "INVALID_JSON", "Request body must be a JSON object.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return rejectRun(400, "INVALID_JSON", "Malformed JSON request body.");
  }

  const action = normalizeAction(body["action"]);
  if (!action) {
    return rejectRun(400, "INVALID_ACTION", "Unsupported verification action.");
  }

  const fetchFn = env.fetchFn ?? globalThis.fetch;
  const nowMs = (env.now ?? new Date()).getTime();

  // ---------------------------------------------------------------------------
  // Action 1: Rate-Limited Cross-Device Sync Restoration
  // ---------------------------------------------------------------------------
  if (action === "restore_profile") {
    const syncCodeHash =
      typeof body["syncCodeHash"] === "string" ? body["syncCodeHash"].trim().toLowerCase() : "";
    const newClientId = typeof body["newClientId"] === "string" ? body["newClientId"].trim() : "";
    const newTokenHash =
      typeof body["newTokenHash"] === "string" ? body["newTokenHash"].trim().toLowerCase() : "";

    if (
      !/^[0-9a-f]{64}$/.test(syncCodeHash) ||
      newClientId.length < 6 ||
      newClientId.length > 64 ||
      !/^[0-9a-f]{64}$/.test(newTokenHash)
    ) {
      return jsonResponse(400, {
        ok: false,
        code: "INVALID_SYNC_CODE",
        error: "Invalid sync code or credentials format.",
      });
    }

    const ip = extractClientIp(req);
    const rateLimitKey = ip ? `ip:${ip}` : "ip:unverified";

    const rpcRes = await serviceRestRpc<Record<string, unknown>>(
      baseUrl,
      serviceRoleKey,
      "restore_profile_by_sync_code",
      {
        p_sync_code_hash: syncCodeHash,
        p_new_client_id: newClientId,
        p_new_token_hash: newTokenHash,
        p_rate_limit_key: rateLimitKey,
      },
      fetchFn,
    );

    const structuredError =
      rpcRes.data && rpcRes.data["ok"] === false && typeof rpcRes.data["error"] === "string"
        ? rpcRes.data["error"]
        : undefined;
    const errText = structuredError ?? rpcRes.error ?? "";

    if (errText.includes("RATE_LIMITED")) {
      return jsonResponse(429, {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many sync restore attempts. Please wait 15 minutes and try again.",
      });
    }
    if (errText.includes("INVALID_SYNC_CODE")) {
      return jsonResponse(400, {
        ok: false,
        code: "INVALID_SYNC_CODE",
        error: "Enter a valid Sync Code.",
      });
    }
    if (errText.includes("PROFILE_NOT_FOUND")) {
      const remaining =
        rpcRes.data && typeof rpcRes.data["attempts_remaining"] === "number"
          ? rpcRes.data["attempts_remaining"]
          : undefined;
      return jsonResponse(404, {
        ok: false,
        code: "PROFILE_NOT_FOUND",
        error: "No profile matched that Sync Code.",
        ...(remaining !== undefined ? { attemptsRemaining: remaining } : {}),
      });
    }
    if (!rpcRes.ok || !rpcRes.data || typeof rpcRes.data["id"] !== "string") {
      return jsonResponse(502, {
        ok: false,
        code: "RESTORE_FAILED",
        error: errText || "Could not restore profile.",
      });
    }

    return jsonResponse(200, {
      ok: true,
      profile: rpcRes.data,
    });
  }

  // ---------------------------------------------------------------------------
  // Actions 2–4: Run Replay Verification (Daily / Adaptive / Rival & Habit Duel)
  // ---------------------------------------------------------------------------
  const rulesVersion = body["rulesVersion"];
  if (rulesVersion !== RULES_VERSION) {
    return rejectRun(
      400,
      "RULES_VERSION_MISMATCH",
      `Unsupported rules version r${String(rulesVersion ?? "none")} (expected r${RULES_VERSION}).`,
    );
  }

  const clientId = typeof body["clientId"] === "string" ? body["clientId"].trim() : "";
  const tokenHash =
    typeof body["tokenHash"] === "string" ? body["tokenHash"].trim().toLowerCase() : "";

  if (clientId.length < 6 || clientId.length > 64 || !/^[0-9a-f]{32,128}$/.test(tokenHash)) {
    return rejectRun(401, "UNAUTHORIZED_PROFILE", "Invalid profile credentials.");
  }

  const secretRes = await serviceRestGet<PlayerSecretRow[]>(
    baseUrl,
    serviceRoleKey,
    `player_secrets?client_id=eq.${encodeURIComponent(clientId)}&select=player_id,client_id,token_hash&limit=1`,
    fetchFn,
  );
  if (!secretRes.ok) {
    return rejectRun(502, "UPSTREAM_ERROR", secretRes.error ?? "Credential lookup failed.");
  }
  const secret = secretRes.data?.[0];
  if (!secret || !timingSafeEqualAscii(secret.token_hash.toLowerCase(), tokenHash)) {
    return rejectRun(401, "UNAUTHORIZED_PROFILE", "Invalid profile credentials.");
  }

  const playerRes = await serviceRestGet<PlayerRow[]>(
    baseUrl,
    serviceRoleKey,
    `players?id=eq.${encodeURIComponent(secret.player_id)}&select=id,handle,avatar_glyph,avatar_hue,archetype,ghost_level,brain_json,best_adaptive_score,best_rules_version&limit=1`,
    fetchFn,
  );
  if (!playerRes.ok) {
    return rejectRun(502, "UPSTREAM_ERROR", playerRes.error ?? "Player lookup failed.");
  }
  const callerPlayer = playerRes.data?.[0];
  if (!callerPlayer) {
    return rejectRun(401, "UNAUTHORIZED_PROFILE", "Player profile not found.");
  }

  const seed = typeof body["seed"] === "string" ? body["seed"].trim() : "";
  const moves = typeof body["moves"] === "string" ? body["moves"] : "";
  if (!seed || seed.length > 64) {
    return rejectRun(400, "INVALID_SEED", "Run seed is missing or invalid.");
  }
  if (moves.length === 0 || moves.length > 4000) {
    return rejectRun(422, "INVALID_REPLAY", "Move sequence must be 1–4000 actions.");
  }

  // Daily seed UTC check
  if (action === "daily" && !isAllowedDailySeedAt(seed, nowMs)) {
    return rejectRun(400, "INVALID_DAILY_SEED", "Seed is outside today's UTC daily window.");
  }

  // Server-side rival lookup for Rival / Habit Ghost Duels
  let defenderRow: PlayerRow | undefined;
  let serverRival: RivalProfile | undefined;
  let serverTargetScore = 0;

  if (action === "rival") {
    const defenderId = typeof body["defenderId"] === "string" ? body["defenderId"].trim() : "";
    const defenderHandle =
      typeof body["defenderHandle"] === "string"
        ? body["defenderHandle"].trim().replace(/^@/, "")
        : "";

    let defenderQuery = "";
    if (defenderId) {
      defenderQuery = `players?id=eq.${encodeURIComponent(defenderId)}&select=id,handle,avatar_glyph,avatar_hue,bio,archetype,ghost_level,brain_json,best_adaptive_score,best_rules_version,ghost_wins,ghost_losses&limit=1`;
    } else if (/^[a-zA-Z0-9_-]{2,14}$/.test(defenderHandle)) {
      const escaped = defenderHandle.replace(/[\\%_*]/g, (ch) => `\\${ch}`);
      defenderQuery = `players?handle=ilike.${encodeURIComponent(escaped)}&select=id,handle,avatar_glyph,avatar_hue,bio,archetype,ghost_level,brain_json,best_adaptive_score,best_rules_version,ghost_wins,ghost_losses&limit=5`;
    } else {
      return rejectRun(400, "INVALID_DEFENDER", "Rival defender identifier is missing.");
    }

    const defRes = await serviceRestGet<PlayerRow[]>(
      baseUrl,
      serviceRoleKey,
      defenderQuery,
      fetchFn,
    );
    if (!defRes.ok) {
      return rejectRun(502, "UPSTREAM_ERROR", defRes.error ?? "Defender lookup failed.");
    }
    defenderRow = defenderId
      ? defRes.data?.[0]
      : defRes.data?.find((r) => r.handle.toLowerCase() === defenderHandle.toLowerCase());

    if (!defenderRow) {
      return rejectRun(404, "DEFENDER_NOT_FOUND", "Rival profile was not found.");
    }

    const serverBrain = sanitizeBrain(defenderRow.brain_json);
    const compatibleScore =
      Number(defenderRow.best_rules_version ?? 1) >= RULES_VERSION
        ? Math.max(0, Number(defenderRow.best_adaptive_score) || 0)
        : 0;
    serverTargetScore = Math.max(120, compatibleScore);

    const claimedTarget = readOptionalInt(body["claimedTargetScore"] ?? body["targetScore"]);
    if (claimedTarget !== undefined && claimedTarget !== serverTargetScore) {
      return rejectRun(
        422,
        "TARGET_SCORE_MISMATCH",
        `Target score mismatch (claimed ${claimedTarget}, server ${serverTargetScore}).`,
      );
    }

    serverRival = {
      playerId: defenderRow.id,
      handle: defenderRow.handle,
      avatarGlyph: cleanGlyph(defenderRow.avatar_glyph),
      avatarHue: Math.max(0, Math.min(360, Number(defenderRow.avatar_hue) || 184)),
      bio: defenderRow.bio ?? "",
      archetype: (defenderRow.archetype as ArchetypeId) || serverBrain.archetype,
      ghostLevel: Math.max(1, Math.min(20, Number(defenderRow.ghost_level) || 1)),
      bestScore: compatibleScore,
      targetScore: serverTargetScore,
      ghostWins: Math.max(0, Number(defenderRow.ghost_wins) || 0),
      ghostLosses: Math.max(0, Number(defenderRow.ghost_losses) || 0),
      brain: serverBrain,
    };
  }

  const difficulty: Difficulty =
    body["difficulty"] === "easy" ||
    body["difficulty"] === "hard" ||
    body["difficulty"] === "medium"
      ? body["difficulty"]
      : seed.startsWith("flow-easy-")
        ? "easy"
        : seed.startsWith("flow-hard-")
          ? "hard"
          : "medium";

  const playerBrainSnapshot =
    action === "daily"
      ? undefined
      : sanitizeBrain(action === "adaptive" ? body["brainSnapshot"] : body["playerBrainSnapshot"]);

  const verified = verifyRun(
    seed,
    moves,
    action === "daily" ? "daily" : action === "rival" ? "rival" : "flow",
    DEFAULT_MUTATORS,
    action === "adaptive" ? difficulty : "medium",
    {
      rulesVersion: RULES_VERSION,
      ...(playerBrainSnapshot ? { playerBrain: playerBrainSnapshot } : {}),
      ...(serverRival ? { rival: serverRival } : {}),
    },
  );

  if (!verified.valid || verified.turns === 0) {
    return rejectRun(422, "INVALID_REPLAY", verified.reason ?? "Invalid move sequence.");
  }
  if (!verified.finished || verified.state.status !== "dead") {
    return rejectRun(
      422,
      "RUN_NOT_FINISHED",
      "RUN_NOT_FINISHED: Live runs must end fatally before submitting.",
    );
  }

  // Reject spoofed/tampered client metrics whenever supplied
  const claimedScore = readOptionalInt(body["claimedScore"] ?? body["score"]);
  if (claimedScore !== undefined && claimedScore !== verified.score) {
    return rejectRun(
      422,
      "SCORE_MISMATCH",
      `Score mismatch (claimed ${claimedScore}, verified ${verified.score}).`,
    );
  }

  const claimedSignals = readOptionalInt(body["claimedSignals"] ?? body["signals"]);
  if (claimedSignals !== undefined && claimedSignals !== verified.signals) {
    return rejectRun(
      422,
      "SIGNALS_MISMATCH",
      `Signals mismatch (claimed ${claimedSignals}, verified ${verified.signals}).`,
    );
  }

  const claimedTurns = readOptionalInt(body["claimedTurns"] ?? body["turns"]);
  if (claimedTurns !== undefined && claimedTurns !== verified.turns) {
    return rejectRun(
      422,
      "TURNS_MISMATCH",
      `Turns mismatch (claimed ${claimedTurns}, verified ${verified.turns}).`,
    );
  }

  const claimedPeakFlow = readOptionalInt(body["claimedPeakFlow"] ?? body["peakFlow"]);
  if (claimedPeakFlow !== undefined && claimedPeakFlow !== verified.peakFlow) {
    return rejectRun(
      422,
      "PEAK_FLOW_MISMATCH",
      `Peak flow mismatch (claimed ${claimedPeakFlow}, verified ${verified.peakFlow}).`,
    );
  }

  if (action === "daily") {
    const dupCheck = await serviceRestGet<Array<{ id: string }>>(
      baseUrl,
      serviceRoleKey,
      `daily_runs?seed=eq.${encodeURIComponent(seed)}&player_id=eq.${encodeURIComponent(callerPlayer.id)}&rules_version=eq.${RULES_VERSION}&select=id&limit=1`,
      fetchFn,
    );
    if (dupCheck.ok && Array.isArray(dupCheck.data) && dupCheck.data.length > 0) {
      return rejectRun(
        409,
        "DAILY_ALREADY_RECORDED",
        "Daily attempt already recorded for today (1 counted attempt per day).",
        {
          verifiedScore: verified.score,
          verifiedSignals: verified.signals,
          verifiedTurns: verified.turns,
        },
      );
    }

    const rpcRes = await serviceRestRpc<boolean>(
      baseUrl,
      serviceRoleKey,
      "submit_daily_run_rpc",
      {
        p_client_id: clientId,
        p_token_hash: tokenHash,
        p_seed: seed,
        p_score: verified.score,
        p_signals: verified.signals,
        p_turns: verified.turns,
        p_peak_flow: verified.peakFlow,
        p_moves: moves,
        p_rules_version: RULES_VERSION,
      },
      fetchFn,
    );

    if (!rpcRes.ok) {
      return rejectRun(
        502,
        "PERSIST_FAILED",
        rpcRes.error ?? "Failed to record verified Daily run.",
      );
    }

    return jsonResponse(200, {
      ok: true,
      accepted: true,
      action: "daily",
      rulesVersion: RULES_VERSION,
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      peakFlow: verified.peakFlow,
    });
  }

  if (action === "adaptive") {
    const rpcRes = await serviceRestRpc<boolean>(
      baseUrl,
      serviceRoleKey,
      "submit_adaptive_run_rpc",
      {
        p_client_id: clientId,
        p_token_hash: tokenHash,
        p_seed: seed,
        p_score: verified.score,
        p_signals: verified.signals,
        p_turns: verified.turns,
        p_peak_flow: verified.peakFlow,
        p_adaptation_peak: verified.adaptationPeak,
        p_moves: moves,
        p_brain_snapshot: playerBrainSnapshot ?? sanitizeBrain({}),
        p_rules_version: RULES_VERSION,
      },
      fetchFn,
    );

    if (!rpcRes.ok) {
      return rejectRun(
        502,
        "PERSIST_FAILED",
        rpcRes.error ?? "Failed to record verified Adaptive run.",
      );
    }

    return jsonResponse(200, {
      ok: true,
      accepted: true,
      action: "adaptive",
      rulesVersion: RULES_VERSION,
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      peakFlow: verified.peakFlow,
      adaptationPeak: verified.adaptationPeak,
    });
  }

  // action === "rival"
  const serverWon = verified.score >= serverTargetScore;
  const rawClaimedWon = body["claimedWon"] ?? body["won"];
  if (rawClaimedWon !== undefined && rawClaimedWon !== null) {
    if (typeof rawClaimedWon !== "boolean" || rawClaimedWon !== serverWon) {
      return rejectRun(
        422,
        "WON_MISMATCH",
        `Outcome mismatch (claimed ${String(rawClaimedWon)}, verified ${String(serverWon)}).`,
      );
    }
  }

  const challengeMode = body["challengeMode"] === "habit" ? "habit" : "rival";
  const defenderHabitSummary = deriveFriendHabitSummary(serverRival!.brain);
  const challengerHabitSummary = deriveLearnedHabitInsight(verified.state.liveLearner);

  const baseRivalRpc = {
    p_client_id: clientId,
    p_token_hash: tokenHash,
    p_defender_id: defenderRow!.id,
    p_seed: seed,
    p_target_score: serverTargetScore,
    p_challenger_score: verified.score,
    p_signals: verified.signals,
    p_turns: verified.turns,
    p_won: serverWon,
    p_moves: moves,
    p_defender_brain_snapshot: serverRival!.brain,
    p_rules_version: RULES_VERSION,
  };

  let rpcRes = await serviceRestRpc<{ challenge_id?: string }>(
    baseUrl,
    serviceRoleKey,
    "submit_rival_challenge_rpc",
    {
      ...baseRivalRpc,
      p_challenge_mode: challengeMode,
      p_defender_habit_summary: defenderHabitSummary,
      p_challenger_habit_summary: challengerHabitSummary,
    },
    fetchFn,
  );

  if (!rpcRes.ok && isLegacySignatureError(rpcRes.error)) {
    rpcRes = await serviceRestRpc<{ challenge_id?: string }>(
      baseUrl,
      serviceRoleKey,
      "submit_rival_challenge_rpc",
      baseRivalRpc,
      fetchFn,
    );
  }

  if (!rpcRes.ok) {
    return rejectRun(
      502,
      "PERSIST_FAILED",
      rpcRes.error ?? "Failed to record verified Rival challenge.",
    );
  }

  return jsonResponse(200, {
    ok: true,
    accepted: true,
    action: "rival",
    challengeMode,
    rulesVersion: RULES_VERSION,
    won: serverWon,
    targetScore: serverTargetScore,
    defenderHandle: defenderRow!.handle,
    defenderHabitSummary,
    challengerHabitSummary,
    verifiedScore: verified.score,
    verifiedSignals: verified.signals,
    verifiedTurns: verified.turns,
    ...(rpcRes.data?.challenge_id ? { challengeId: rpcRes.data.challenge_id } : {}),
  });
}
