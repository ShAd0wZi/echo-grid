import {
  sanitizeBrain,
  type ArchetypeId,
  type AvatarGlyph,
  type PlayerBrain,
  type RivalProfile,
} from "./playerModel";

export type OnlineConnectionStatus = "live" | "unconfigured" | "offline";

export type OnlinePlayerProfile = {
  id: string;
  handle: string;
  avatarGlyph: AvatarGlyph;
  avatarHue: number;
  bio: string;
  archetype: ArchetypeId;
  ghostLevel: number;
  brain: PlayerBrain;
  runsCount: number;
  bestAdaptiveScore: number;
  bestDailyScore: number;
  ghostWins: number;
  ghostLosses: number;
  rivalWins: number;
  bestRulesVersion?: number;
  createdAt: string;
  updatedAt: string;
  isCurrentUser?: boolean;
};

const VALID_HANDLE_RE = /^[a-zA-Z0-9_-]{2,14}$/;

/**
 * Strictly validates a lookup handle (optional leading `@`, 2–14 alphanumeric/`-`/`_` chars)
 * so wildcard metacharacters (`%`, `*`, `\`, etc.) are rejected instead of stripped into another handle.
 */
export function normalizeLookupHandle(raw: string): string | null {
  const trimmed = raw.trim().replace(/^@/, "");
  return VALID_HANDLE_RE.test(trimmed) ? trimmed : null;
}

export function playerToRivalProfile(player: OnlinePlayerProfile): RivalProfile {
  return {
    playerId: player.id,
    handle: player.handle,
    avatarGlyph: player.avatarGlyph,
    avatarHue: player.avatarHue,
    bio: player.bio,
    archetype: player.archetype,
    ghostLevel: player.ghostLevel,
    bestScore: player.bestAdaptiveScore,
    targetScore: Math.max(120, player.bestAdaptiveScore),
    ghostWins: player.ghostWins,
    ghostLosses: player.ghostLosses,
    brain: sanitizeBrain(player.brain),
  };
}

export type OnlineAdaptiveEntry = {
  id: string;
  playerId: string;
  handle: string;
  avatarGlyph: AvatarGlyph;
  avatarHue: number;
  archetype: ArchetypeId;
  seed: string;
  score: number;
  signals: number;
  turns: number;
  peakFlow: number;
  adaptationPeak: number;
  moves: string;
  brainSnapshot: PlayerBrain;
  rulesVersion?: number;
  createdAt: string;
  isCurrentUser?: boolean;
};

export type OnlineRivalChallengeEntry = {
  id: string;
  challengerId: string;
  challengerHandle: string;
  defenderId: string;
  defenderHandle: string;
  seed: string;
  targetScore: number;
  challengerScore: number;
  signals: number;
  turns: number;
  won: boolean;
  moves: string;
  challengeMode?: "rival" | "habit";
  defenderHabitSummary?: string;
  challengerHabitSummary?: string;
  createdAt: string;
};

export type SupabaseConfig = {
  url: string;
  key: string;
  mode: "service" | "anon";
};

function readViteEnv(name: "VITE_SUPABASE_URL" | "VITE_SUPABASE_ANON_KEY"): string | undefined {
  try {
    // Use direct static property access so Vite/Rolldown replaces env vars in production bundles.
    const val =
      name === "VITE_SUPABASE_URL"
        ? import.meta.env.VITE_SUPABASE_URL
        : import.meta.env.VITE_SUPABASE_ANON_KEY;
    return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

function readProcessEnv(name: string): string | undefined {
  try {
    if (typeof process === "undefined" || !process.env) return undefined;
    const val = process.env[name];
    return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function getSupabaseConfig(preferServiceRole = false): SupabaseConfig | null {
  const url =
    readProcessEnv("SUPABASE_URL") ??
    readProcessEnv("VITE_SUPABASE_URL") ??
    readViteEnv("VITE_SUPABASE_URL");

  if (!url) return null;

  if (preferServiceRole) {
    const serviceKey = readProcessEnv("SUPABASE_SERVICE_ROLE_KEY");
    if (serviceKey) {
      return { url: url.replace(/\/$/, ""), key: serviceKey, mode: "service" };
    }
  }

  const anonKey =
    readProcessEnv("SUPABASE_ANON_KEY") ??
    readProcessEnv("VITE_SUPABASE_ANON_KEY") ??
    readViteEnv("VITE_SUPABASE_ANON_KEY");

  if (!anonKey) return null;
  return { url: url.replace(/\/$/, ""), key: anonKey, mode: "anon" };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig(true) !== null;
}

/**
 * Pure-JS SHA-256 fallback so hashing works even on non-HTTPS LAN IPs during
 * mobile testing where `crypto.subtle` is unavailable.
 */
function sha256FallbackHex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = H[0]!;
    let b = H[1]!;
    let c = H[2]!;
    let d = H[3]!;
    let e = H[4]!;
    let f = H[5]!;
    let g = H[6]!;
    let h = H[7]!;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0]! + a) >>> 0;
    H[1] = (H[1]! + b) >>> 0;
    H[2] = (H[2]! + c) >>> 0;
    H[3] = (H[3]! + d) >>> 0;
    H[4] = (H[4]! + e) >>> 0;
    H[5] = (H[5]! + f) >>> 0;
    H[6] = (H[6]! + g) >>> 0;
    H[7] = (H[7]! + h) >>> 0;
  }

  return Array.from(H)
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fall through to pure JS SHA-256
  }
  return sha256FallbackHex(input);
}

export class SupabaseRequestError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "SupabaseRequestError";
    this.status = status;
    if (code) this.code = code;
  }
}

export async function supabaseSelect<T>(
  pathWithQuery: string,
  preferServiceRole = false,
): Promise<{ data: T | null; status: OnlineConnectionStatus; error?: string }> {
  const cfg = getSupabaseConfig(preferServiceRole);
  if (!cfg) {
    return { data: null, status: "unconfigured" };
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/${pathWithQuery}`, {
      method: "GET",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { data: null, status: "offline", error: errText || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as T;
    return { data, status: "live" };
  } catch (err) {
    return {
      data: null,
      status: "offline",
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function supabaseRpc<T>(
  fnName: string,
  payload: Record<string, unknown>,
  preferServiceRole = false,
): Promise<{ data: T | null; status: OnlineConnectionStatus; error?: string }> {
  const cfg = getSupabaseConfig(preferServiceRole);
  if (!cfg) {
    return { data: null, status: "unconfigured", error: "SUPABASE_UNCONFIGURED" };
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const parsed = (await res.json()) as { message?: string; hint?: string; code?: string };
        if (parsed.message) message = parsed.message;
      } catch {
        // ignore JSON parse failure
      }
      return { data: null, status: "live", error: message };
    }

    const text = await res.text();
    if (!text) return { data: null, status: "live" };
    return { data: JSON.parse(text) as T, status: "live" };
  } catch (err) {
    return {
      data: null,
      status: "offline",
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export type EdgeFunctionResult<T> = {
  data: T | null;
  httpStatus: number;
  status: OnlineConnectionStatus;
  code?: string;
  error?: string;
};

export async function invokeEdgeFunction<T>(
  fnName: string,
  payload: Record<string, unknown>,
  preferServiceRole = false,
): Promise<EdgeFunctionResult<T>> {
  const cfg = getSupabaseConfig(preferServiceRole);
  if (!cfg) {
    return { data: null, httpStatus: 0, status: "unconfigured", error: "SUPABASE_UNCONFIGURED" };
  }

  try {
    const res = await fetch(`${cfg.url}/functions/v1/${fnName}`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        const raw = JSON.parse(text) as unknown;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          parsed = raw as Record<string, unknown>;
        }
      } catch {
        // ignore non-JSON response
      }
    }

    if (!res.ok) {
      const code = parsed && typeof parsed["code"] === "string" ? parsed["code"] : undefined;
      const error =
        (parsed && typeof parsed["error"] === "string" && parsed["error"]) ||
        (parsed && typeof parsed["reason"] === "string" && parsed["reason"]) ||
        (parsed && typeof parsed["message"] === "string" && parsed["message"]) ||
        `HTTP ${res.status}`;
      return {
        data: parsed as T | null,
        httpStatus: res.status,
        status: "live",
        ...(code ? { code } : {}),
        error,
      };
    }

    return {
      data: (parsed as T | null) ?? null,
      httpStatus: res.status,
      status: "live",
    };
  } catch (err) {
    return {
      data: null,
      httpStatus: 0,
      status: "offline",
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
