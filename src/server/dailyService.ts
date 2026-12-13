import {
  ALL_ACTIONS,
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  distance,
  getDangerMap,
  hashSeed,
  mulberry32,
  step,
  type Action,
} from "../engine/echoGrid";
import { verifyRun } from "../engine/replay";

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

type StoredRecord = {
  id: string;
  seed: string;
  clientId: string;
  handle: string;
  score: number;
  signals: number;
  turns: number;
  peakFlow: number;
  moves: string;
  isBenchmark?: boolean;
  createdAt: string;
};

const memoryBySeed = new Map<string, StoredRecord[]>();

function sanitizeHandle(raw?: string): string {
  const cleaned = (raw ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12);
  return cleaned || "Wanderer";
}

function isAllowedDailySeed(seed: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seed)) return false;
  const now = Date.now();
  const today = dailySeed(new Date(now));
  const yesterday = dailySeed(new Date(now - 86_400_000));
  const tomorrow = dailySeed(new Date(now + 86_400_000));
  return seed === today || seed === yesterday || seed === tomorrow;
}

/**
 * Generates deterministic, genuinely verified runs on today's exact Daily seed
 * so players immediately have real watchable replays & raceable ghosts on Day 1.
 */
function generateDailyBenchmarks(seed: string): StoredRecord[] {
  const profiles = [
    { id: "bench-aria", handle: "Aria", skill: 0.92, maxTurns: 75 },
    { id: "bench-kairo", handle: "Kairo", skill: 0.78, maxTurns: 58 },
    { id: "bench-sora", handle: "Sora", skill: 0.62, maxTurns: 42 },
  ];

  const records: StoredRecord[] = [];
  for (const profile of profiles) {
    let state = createGame(seed, "daily", DEFAULT_MUTATORS);
    const rng = mulberry32(hashSeed(`${seed}:${profile.id}`));

    for (let t = 0; t < profile.maxTurns && state.status === "playing"; t++) {
      const dangers = getDangerMap(state);
      const target = state.signals[0]?.position;
      const safeActions: Action[] = ALL_ACTIONS.filter((a) => {
        const info = dangers[a];
        return !info.blocked && !info.lethal && !info.shieldHit;
      });
      const fallbackActions: Action[] = ALL_ACTIONS.filter((a) => !dangers[a].blocked);
      const pool = safeActions.length > 0 ? safeActions : fallbackActions;
      if (pool.length === 0) break;

      let chosen: Action = pool[0]!;
      if (target && rng() < profile.skill) {
        let bestDist = Infinity;
        for (const act of pool) {
          const dest = dangers[act].target;
          if (!dest) continue;
          const d = distance(dest, target, state.mutators.gridSize, state.mutators.wrapGrid);
          // Slight tie-break preference against pulsing unless needed
          const penalty = act === "P" ? 0.4 : 0;
          if (d + penalty < bestDist) {
            bestDist = d + penalty;
            chosen = act;
          }
        }
      } else {
        chosen = pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
      }
      const next = step(state, chosen);
      if (next === state) break;
      state = next;
    }

    if (state.score > 0) {
      records.push({
        id: `${profile.id}:${seed}`,
        seed,
        clientId: profile.id,
        handle: profile.handle,
        score: state.score,
        signals: state.signalsCollected,
        turns: state.turn,
        peakFlow: state.peakFlow,
        moves: state.moves,
        isBenchmark: true,
        createdAt: `${seed}T00:01:00.000Z`,
      });
    }
  }
  return records;
}

function getMemoryBucket(seed: string): StoredRecord[] {
  let bucket = memoryBySeed.get(seed);
  if (!bucket) {
    bucket = generateDailyBenchmarks(seed);
    memoryBySeed.set(seed, bucket);
    // Keep at most 7 dates in worker memory
    if (memoryBySeed.size > 7) {
      const oldestKey = memoryBySeed.keys().next().value;
      if (oldestKey) memoryBySeed.delete(oldestKey);
    }
  }
  return bucket;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  if (typeof process === "undefined" || !process.env) return null;
  const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

async function fetchSupabaseRuns(seed: string): Promise<StoredRecord[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/daily_runs?seed=eq.${encodeURIComponent(seed)}&select=id,seed,client_id,handle,score,signals,turns,peak_flow,moves,created_at&order=score.desc,turns.asc&limit=200`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      id: string;
      seed: string;
      client_id: string;
      handle: string;
      score: number;
      signals: number;
      turns: number;
      peak_flow: number;
      moves: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      seed: r.seed,
      clientId: r.client_id,
      handle: r.handle,
      score: r.score,
      signals: r.signals,
      turns: r.turns,
      peakFlow: r.peak_flow,
      moves: r.moves,
      createdAt: r.created_at,
    }));
  } catch {
    return null;
  }
}

async function upsertSupabaseRun(record: StoredRecord): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/daily_runs`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        id: record.id,
        seed: record.seed,
        client_id: record.clientId,
        handle: record.handle,
        score: record.score,
        signals: record.signals,
        turns: record.turns,
        peak_flow: record.peakFlow,
        moves: record.moves,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function summarizeLeaderboard(
  seed: string,
  records: StoredRecord[],
  source: "supabase" | "memory",
  clientId?: string,
): DailyLeaderboardResponse {
  // Keep best verified run per clientId
  const bestByClient = new Map<string, StoredRecord>();
  for (const rec of records) {
    const prev = bestByClient.get(rec.clientId);
    if (!prev || rec.score > prev.score || (rec.score === prev.score && rec.turns < prev.turns)) {
      bestByClient.set(rec.clientId, rec);
    }
  }

  const sorted = Array.from(bestByClient.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.turns - b.turns;
  });

  const toEntry = (rec: StoredRecord): DailyEntry => ({
    id: rec.id,
    seed: rec.seed,
    handle: rec.handle,
    score: rec.score,
    signals: rec.signals,
    turns: rec.turns,
    peakFlow: rec.peakFlow,
    moves: rec.moves,
    isCurrentUser: Boolean(clientId && rec.clientId === clientId),
    ...(rec.isBenchmark ? { isBenchmark: true } : {}),
    createdAt: rec.createdAt,
  });

  const topRuns = sorted.slice(0, 10).map(toEntry);
  const totalRuns = sorted.length;

  const response: DailyLeaderboardResponse = {
    seed,
    source,
    totalRuns,
    topRuns,
  };

  if (clientId) {
    const myIdx = sorted.findIndex((r) => r.clientId === clientId);
    const mine = myIdx >= 0 ? sorted[myIdx] : undefined;
    if (mine) {
      response.myBest = toEntry(mine);
      response.myRank = myIdx + 1;
      response.myPercentile =
        totalRuns <= 1
          ? 100
          : Math.max(1, Math.round(((totalRuns - (myIdx + 1)) / (totalRuns - 1)) * 100));
    }
  }

  return response;
}

export async function queryDailyLeaderboard(
  seed: string,
  clientId?: string,
): Promise<DailyLeaderboardResponse> {
  const safeSeed = /^\d{4}-\d{2}-\d{2}$/.test(seed) ? seed : dailySeed();
  const remote = await fetchSupabaseRuns(safeSeed);
  if (remote) {
    const merged = remote.length > 0 ? remote : generateDailyBenchmarks(safeSeed);
    return summarizeLeaderboard(safeSeed, merged, "supabase", clientId);
  }
  const local = getMemoryBucket(safeSeed);
  return summarizeLeaderboard(safeSeed, local, "memory", clientId);
}

export async function verifyAndSubmitDailyRun(input: SubmitDailyInput): Promise<SubmitDailyResult> {
  const seed = input.seed.trim();
  const clientId = input.clientId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "guest";

  if (!isAllowedDailySeed(seed)) {
    const leaderboard = await queryDailyLeaderboard(dailySeed(), clientId);
    return {
      accepted: false,
      reason: "Seed is outside today's UTC daily window.",
      verifiedScore: 0,
      verifiedSignals: 0,
      verifiedTurns: 0,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  // Server-authoritative <0.2ms deterministic replay verification (zero spoofing!)
  const verified = verifyRun(seed, input.moves, "daily", DEFAULT_MUTATORS);
  if (!verified.valid || verified.turns === 0) {
    const leaderboard = await queryDailyLeaderboard(seed, clientId);
    return {
      accepted: false,
      reason: verified.reason ?? "Invalid move sequence.",
      verifiedScore: verified.score,
      verifiedSignals: verified.signals,
      verifiedTurns: verified.turns,
      totalRuns: leaderboard.totalRuns,
      leaderboard,
    };
  }

  const record: StoredRecord = {
    id: `${seed}:${clientId}`,
    seed,
    clientId,
    handle: sanitizeHandle(input.handle),
    score: verified.score,
    signals: verified.signals,
    turns: verified.turns,
    peakFlow: verified.peakFlow,
    moves: input.moves,
    createdAt: new Date().toISOString(),
  };

  // Persist to Supabase if connected; always update memory bucket cleanly too
  const savedRemote = await upsertSupabaseRun(record);
  const bucket = getMemoryBucket(seed);
  const existingIdx = bucket.findIndex((r) => r.clientId === clientId);
  const existing = existingIdx >= 0 ? bucket[existingIdx] : undefined;
  if (!existing || record.score > existing.score) {
    if (existingIdx >= 0) {
      bucket[existingIdx] = record;
    } else {
      bucket.push(record);
    }
  }

  const leaderboard = savedRemote
    ? await queryDailyLeaderboard(seed, clientId)
    : summarizeLeaderboard(seed, bucket, "memory", clientId);

  const result: SubmitDailyResult = {
    accepted: true,
    verifiedScore: verified.score,
    verifiedSignals: verified.signals,
    verifiedTurns: verified.turns,
    totalRuns: leaderboard.totalRuns,
    leaderboard,
  };
  if (leaderboard.myRank !== undefined) result.rank = leaderboard.myRank;
  if (leaderboard.myPercentile !== undefined) result.percentile = leaderboard.myPercentile;
  return result;
}
