import { getChapterById, isChapterId } from "./chapters.ts";
import {
  createGame,
  dailyNumber,
  DEFAULT_MUTATORS,
  DIFFICULTY_CONFIGS,
  effectiveDifficulty,
  isValidActionChar,
  normalizeMutators,
  RULES_VERSION,
  sameTile,
  step,
  type Action,
  type CreateGameOptions,
  type Difficulty,
  type GameState,
  type GridSize,
  type Mode,
  type Mutators,
} from "./echoGrid.ts";

export { RULES_VERSION };

export type ReplayPayload = {
  rulesVersion: number;
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  moves: string;
  mutators: Mutators;
  handle?: string;
  echoMoves?: string;
  options?: CreateGameOptions;
};

export type VerifyRunOptions = CreateGameOptions & {
  rulesVersion?: number;
};

export type VerifiedRun = {
  valid: boolean;
  reason?: string;
  rulesVersion: number;
  state: GameState;
  score: number;
  signals: number;
  turns: number;
  peakFlow: number;
  grazes: number;
  potBanked: number;
  potLost: number;
  maxPot: number;
  readHits: number;
  readAttempts: number;
  readAccuracy: number | null;
  echoesCleared: number;
  adaptationPeak: number;
  rivalCracked: boolean;
  finished: boolean;
};

function buildVerifiedResult(
  state: GameState,
  valid: boolean,
  options?: { reason?: string; zeroMetrics?: boolean },
): VerifiedRun {
  const readAccuracy =
    !options?.zeroMetrics && state.readAttempts > 0
      ? Math.round((state.readHits / state.readAttempts) * 1000) / 10
      : null;

  return {
    valid,
    ...(options?.reason ? { reason: options.reason } : {}),
    rulesVersion: state.rulesVersion,
    state,
    score: options?.zeroMetrics ? 0 : state.score,
    signals: options?.zeroMetrics ? 0 : state.signalsCollected,
    turns: options?.zeroMetrics ? 0 : state.turn,
    peakFlow: options?.zeroMetrics ? 1 : state.peakFlow,
    grazes: options?.zeroMetrics ? 0 : state.grazes,
    potBanked: options?.zeroMetrics ? 0 : state.totalPotBanked,
    potLost: options?.zeroMetrics ? 0 : state.totalPotLost,
    maxPot: options?.zeroMetrics ? 0 : state.maxPot,
    readHits: options?.zeroMetrics ? 0 : state.readHits,
    readAttempts: options?.zeroMetrics ? 0 : state.readAttempts,
    readAccuracy,
    echoesCleared: options?.zeroMetrics ? 0 : state.echoesCleared,
    adaptationPeak: options?.zeroMetrics ? 0 : state.adaptationPeak,
    rivalCracked: options?.zeroMetrics ? false : state.rivalCracked,
    finished: options?.zeroMetrics ? false : state.status !== "playing",
  };
}

const ACTION_TO_DIGIT: Record<Action, number> = { U: 0, D: 1, L: 2, R: 3, P: 4 };
const DIGIT_TO_ACTION: readonly Action[] = ["U", "D", "L", "R", "P"];
const MODE_TO_CODE: Record<Mode, string> = {
  flow: "f",
  daily: "d",
  zen: "z",
  lab: "l",
  rival: "r",
  chapter: "c",
  echo: "e",
};
const CODE_TO_MODE: Record<string, Mode> = {
  f: "flow",
  d: "daily",
  z: "zen",
  l: "lab",
  r: "rival",
  c: "chapter",
  e: "echo",
};

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function bytesToBase64UrlFallback(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < bytes.length ? (bytes[i + 1] ?? 0) : 0;
    const b2 = i + 2 < bytes.length ? (bytes[i + 2] ?? 0) : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triplet >> 18) & 63] ?? "";
    out += BASE64URL_ALPHABET[(triplet >> 12) & 63] ?? "";
    if (i + 1 < bytes.length) out += BASE64URL_ALPHABET[(triplet >> 6) & 63] ?? "";
    if (i + 2 < bytes.length) out += BASE64URL_ALPHABET[triplet & 63] ?? "";
  }
  return out;
}

function base64UrlToBytesFallback(input: string): Uint8Array | null {
  const clean = input.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (clean.length % 4 === 1) return null;

  const outLen = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64URL_ALPHABET.indexOf(clean[i] ?? "");
    const c1 = BASE64URL_ALPHABET.indexOf(clean[i + 1] ?? "");
    if (c0 < 0 || c1 < 0) return null;

    const hasC2 = i + 2 < clean.length;
    const hasC3 = i + 3 < clean.length;
    const c2 = hasC2 ? BASE64URL_ALPHABET.indexOf(clean[i + 2] ?? "") : 0;
    const c3 = hasC3 ? BASE64URL_ALPHABET.indexOf(clean[i + 3] ?? "") : 0;
    if ((hasC2 && c2 < 0) || (hasC3 && c3 < 0)) return null;

    bytes[outIdx++] = (c0 << 2) | (c1 >> 4);
    if (hasC2 && outIdx < outLen) {
      bytes[outIdx++] = ((c1 & 15) << 4) | (c2 >> 2);
    }
    if (hasC3 && outIdx < outLen) {
      bytes[outIdx++] = ((c2 & 3) << 6) | c3;
    }
  }

  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  if (typeof btoa === "function") {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i] ?? 0);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return bytesToBase64UrlFallback(bytes);
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    if (typeof atob === "function") {
      const padded =
        input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    return base64UrlToBytesFallback(input);
  } catch {
    return null;
  }
}

export function packMoves(moves: string): string {
  const len = Math.min(moves.length, 4000);
  const packedBytes = Math.ceil(len / 3);
  const bytes = new Uint8Array(2 + packedBytes);
  bytes[0] = (len >> 8) & 0xff;
  bytes[1] = len & 0xff;

  for (let i = 0; i < len; i += 3) {
    const a = ACTION_TO_DIGIT[(moves[i] as Action) ?? "P"] ?? 4;
    const b = i + 1 < len ? (ACTION_TO_DIGIT[(moves[i + 1] as Action) ?? "P"] ?? 4) : 0;
    const c = i + 2 < len ? (ACTION_TO_DIGIT[(moves[i + 2] as Action) ?? "P"] ?? 4) : 0;
    bytes[2 + Math.floor(i / 3)] = a * 25 + b * 5 + c;
  }
  return bytesToBase64Url(bytes);
}

export function unpackMoves(encoded: string): string | null {
  const bytes = base64UrlToBytes(encoded);
  if (!bytes || bytes.length < 2) return null;
  const len = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0);
  if (len > 4000) return null;
  const expectedBytes = 2 + Math.ceil(len / 3);
  if (bytes.length < expectedBytes) return null;

  let moves = "";
  for (let i = 0; i < len; i += 3) {
    const val = bytes[2 + Math.floor(i / 3)] ?? 0;
    if (val >= 125) return null;
    const a = Math.floor(val / 25);
    const b = Math.floor((val % 25) / 5);
    const c = val % 5;
    moves += DIGIT_TO_ACTION[a] ?? "";
    if (i + 1 < len) moves += DIGIT_TO_ACTION[b] ?? "";
    if (i + 2 < len) moves += DIGIT_TO_ACTION[c] ?? "";
  }
  return moves;
}

function packConfig(mutators: Mutators, difficulty: Difficulty): string {
  const sizeBits = mutators.gridSize === 5 ? 0 : mutators.gridSize === 7 ? 2 : 1;
  const diffBits = difficulty === "easy" ? 1 : difficulty === "hard" ? 2 : 0;
  const flags =
    sizeBits |
    (mutators.wrapGrid ? 4 : 0) |
    (mutators.mirrorEcho ? 8 : 0) |
    (mutators.twinSignals ? 16 : 0) |
    (mutators.purist ? 32 : 0) |
    (diffBits << 6);
  return flags.toString(36);
}

function unpackConfig(code: string, mode: Mode): { mutators: Mutators; difficulty: Difficulty } {
  const flags = parseInt(code, 36);
  if (!Number.isFinite(flags)) {
    return { mutators: normalizeMutators(mode), difficulty: effectiveDifficulty(mode) };
  }
  const sizeBits = flags & 3;
  const gridSize: GridSize = sizeBits === 0 ? 5 : sizeBits === 2 ? 7 : 6;
  const diffBits = (flags >> 6) & 3;
  const rawDiff: Difficulty = diffBits === 1 ? "easy" : diffBits === 2 ? "hard" : "medium";
  return {
    mutators: normalizeMutators(mode, {
      gridSize,
      wrapGrid: Boolean(flags & 4),
      mirrorEcho: Boolean(flags & 8),
      twinSignals: Boolean(flags & 16),
      purist: Boolean(flags & 32),
    }),
    difficulty: effectiveDifficulty(mode, rawDiff),
  };
}

export function encodeReplayCode(payload: ReplayPayload): string {
  const rulesVersion =
    Number.isInteger(payload.rulesVersion) && payload.rulesVersion > 0
      ? payload.rulesVersion
      : RULES_VERSION;
  const modeCode = MODE_TO_CODE[payload.mode];
  const cfgCode = packConfig(payload.mutators, payload.difficulty);
  const packed = packMoves(payload.moves);
  const cleanHandle = payload.handle
    ? payload.handle.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14)
    : "";
  const parts = ["v3", `r${rulesVersion}`, modeCode, payload.seed, cfgCode, packed];
  if (cleanHandle) parts.push(cleanHandle);
  const echoMoves = payload.echoMoves ?? payload.options?.echoMoves;
  if (echoMoves) {
    parts.push(`~${packMoves(echoMoves)}`);
  }
  return parts.join(".");
}

export function decodeReplayCode(code: string): ReplayPayload | null {
  const parts = code.trim().split(".");
  let rulesVersion: number;
  let modePart: string;
  let seed: string;
  let cfgCode: string;
  let packed: string;
  let handle: string | undefined;
  let echoMoves: string | undefined;

  if (parts[0] === "v3") {
    if (parts.length < 6) return null;
    const versionMatch = /^r([1-9]\d*)$/.exec(parts[1] ?? "");
    if (!versionMatch) return null;
    rulesVersion = Number.parseInt(versionMatch[1]!, 10);
    modePart = parts[2] ?? "";
    seed = parts[3] ?? "";
    cfgCode = parts[4] ?? "";
    packed = parts[5] ?? "";
    const extraParts = parts.slice(6);
    for (const part of extraParts) {
      if (part.startsWith("~")) {
        const unpackedEcho = unpackMoves(part.slice(1));
        if (unpackedEcho === null) return null;
        echoMoves = unpackedEcho;
      } else if (!handle && part.length > 0) {
        handle = part;
      }
    }
  } else if (parts[0] === "v2") {
    if (parts.length < 5) return null;
    rulesVersion = 1;
    modePart = parts[1] ?? "";
    seed = parts[2] ?? "";
    cfgCode = parts[3] ?? "";
    packed = parts[4] ?? "";
    handle = parts[5];
  } else {
    return null;
  }

  const mode = CODE_TO_MODE[modePart];
  if (!mode || !seed || seed.length > 64) return null;
  const moves = unpackMoves(packed);
  if (moves === null) return null;
  const { mutators, difficulty } = unpackConfig(cfgCode, mode);
  const result: ReplayPayload = { rulesVersion, mode, difficulty, seed, moves, mutators };
  if (handle) result.handle = handle.slice(0, 14);
  if (echoMoves !== undefined) {
    result.echoMoves = echoMoves;
    result.options = { echoMoves };
  }
  return result;
}

export function verifyRun(
  seed: string,
  moves: string,
  mode: Mode = "daily",
  mutators: Mutators = DEFAULT_MUTATORS,
  difficulty?: Difficulty,
  options?: VerifyRunOptions,
): VerifiedRun {
  let state = createGame(seed, mode, mutators, difficulty, options);
  if (options?.rulesVersion !== undefined && options.rulesVersion !== RULES_VERSION) {
    return buildVerifiedResult(state, false, {
      reason: `Unsupported rules version r${options.rulesVersion} (current: r${RULES_VERSION}).`,
      zeroMetrics: true,
    });
  }

  if (moves.length > 4000) {
    return buildVerifiedResult(state, false, {
      reason: "Run exceeds maximum move limit.",
      zeroMetrics: true,
    });
  }

  for (let i = 0; i < moves.length; i++) {
    const ch = moves[i] ?? "";
    if (!isValidActionChar(ch)) {
      return buildVerifiedResult(state, false, { reason: `Invalid action at step ${i}.` });
    }
    if (state.status !== "playing") {
      return buildVerifiedResult(state, false, {
        reason: "Extra moves submitted after run ended.",
      });
    }
    const next = step(state, ch);
    if (next === state) {
      return buildVerifiedResult(state, false, { reason: `Illegal wall move at step ${i}.` });
    }
    state = next;
  }

  return buildVerifiedResult(state, true);
}

export function buildReplayTimeline(
  seed: string,
  moves: string,
  mode: Mode,
  mutators: Mutators,
  difficulty?: Difficulty,
  options?: CreateGameOptions,
): GameState[] {
  const frames: GameState[] = [];
  let current = createGame(seed, mode, mutators, difficulty, options);
  frames.push(current);
  for (let i = 0; i < moves.length; i++) {
    const ch = moves[i] ?? "";
    if (!isValidActionChar(ch) || current.status !== "playing") break;
    const next = step(current, ch);
    if (next === current) break;
    current = next;
    frames.push(current);
  }
  return frames;
}

export type DailyShareCardInput = {
  date: string;
  score: number;
  gemsBanked: number;
  potBanked: number;
  readHits: number;
  readAttempts: number;
  turns: number;
  peakFlow: number;
  grazes?: number;
  streak?: number;
  rank?: number;
  percentile?: number;
  practice?: boolean;
  shareUrl?: string;
};

function isGameStateInput(input: GameState | DailyShareCardInput): input is GameState {
  return "signalsCollected" in input;
}

export function formatDailyShareCard(
  input: GameState | DailyShareCardInput,
  options?: {
    streak?: number;
    rank?: number;
    percentile?: number;
    practice?: boolean;
    shareUrl?: string;
  },
): string {
  const data: DailyShareCardInput = isGameStateInput(input)
    ? {
        date: input.seed,
        score: input.score,
        gemsBanked: input.signalsCollected,
        potBanked: input.totalPotBanked,
        readHits: input.readHits,
        readAttempts: input.readAttempts,
        turns: input.turn,
        peakFlow: input.peakFlow,
        grazes: input.grazes,
      }
    : input;

  const streak = options?.streak ?? data.streak;
  const rank = options?.rank ?? data.rank;
  const percentile = options?.percentile ?? data.percentile;
  const practice = options?.practice ?? data.practice ?? false;
  const shareUrl = options?.shareUrl ?? data.shareUrl;

  const num = dailyNumber(data.date);
  const headerTag = practice ? " · Practice" : "";
  const header = `Echo Grid Daily ${data.date} (#${num})${headerTag}`;
  const rowScore = `Score ${data.score.toLocaleString("en-US")} · Gems ${data.gemsBanked} · Pot +${data.potBanked}`;

  const metaParts = [
    `Read ${data.readHits}/${data.readAttempts}`,
    `×${data.peakFlow} Flow`,
    `${data.turns}t`,
  ];
  if (rank !== undefined) metaParts.push(`#${rank}`);
  if (percentile !== undefined) metaParts.push(`Top ${Math.max(1, 100 - percentile)}%`);
  if (streak && streak > 1) metaParts.push(`${streak}d streak`);

  // Compact Wordle-style visual mini-summary row (Gems + Pot + Read outcomes)
  const gemIcons =
    data.gemsBanked > 0
      ? `${"🟩".repeat(Math.min(5, data.gemsBanked))}${data.gemsBanked > 5 ? `+${data.gemsBanked - 5}` : ""}`
      : "⬜";
  const potIcon = data.potBanked > 0 ? "🟨" : "▫️";

  let readIcons = "👁️";
  if (data.readAttempts > 0) {
    const outsmarts = Math.max(0, data.readAttempts - data.readHits);
    const maxPips = 5;
    if (data.readAttempts <= maxPips) {
      readIcons = `${"🟦".repeat(outsmarts)}${"🟥".repeat(data.readHits)}`;
    } else {
      const scaledOut = Math.round((outsmarts / data.readAttempts) * maxPips);
      const scaledHit = Math.max(0, maxPips - scaledOut);
      readIcons = `${"🟦".repeat(scaledOut)}${"🟥".repeat(scaledHit)}`;
    }
  }

  const miniRow = `${gemIcons} ${potIcon} ${readIcons}`;
  const lines = [header, rowScore, metaParts.join(" · "), miniRow];
  if (shareUrl) lines.push(shareUrl);
  return lines.join("\n");
}

export function buildShareCard(
  state: GameState,
  options?: { streak?: number; percentile?: number; practice?: boolean; shareUrl?: string },
): string {
  if (state.mode === "daily") {
    return formatDailyShareCard(state, options);
  }
  const size = state.mutators.gridSize;
  const diffLabel = DIFFICULTY_CONFIGS[state.difficulty].label;
  const chapter =
    state.chapterId && isChapterId(state.chapterId) ? getChapterById(state.chapterId) : null;
  const header =
    state.mode === "rival" && state.rival
      ? `ECHO GRID · ${state.rivalCracked ? "Cracked" : "Challenged"} @${state.rival.handle}'s Ghost`
      : state.mode === "chapter" && chapter
        ? `ECHO GRID · Ch.${chapter.number} ${chapter.title} (${state.status === "won" ? "CLEARED" : "Attempt"})`
        : state.mode === "echo"
          ? `ECHO GRID · Race Your Echo`
          : state.mode === "lab"
            ? `ECHO GRID · Lab ${size}×${size} (${diffLabel})`
            : state.mode === "zen"
              ? `ECHO GRID · Zen`
              : `ECHO GRID · Flow (${diffLabel})`;

  const statsParts = [
    `${state.score} pts`,
    `${state.signalsCollected} signals`,
    `×${state.peakFlow} peak`,
  ];
  if (state.secretsTriggered.length > 0) {
    statsParts.push(`★ ${state.secretsTriggered.length} secret`);
  }
  if (options?.percentile !== undefined) {
    statsParts.push(`Top ${Math.max(1, 100 - options.percentile)}%`);
  }
  if (options?.streak && options.streak > 1) {
    statsParts.push(`${options.streak}d streak`);
  }

  const recentTrail = state.history.slice(Math.max(0, state.history.length - 5), -1);
  const rows: string[] = [];
  for (let y = 0; y < size; y++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      const pt = { x, y };
      if (sameTile(state.player, pt)) {
        row += state.status === "dead" ? "💥" : state.status === "won" ? "🏆" : "🩵";
      } else if (state.monoliths.some((m) => sameTile(m.position, pt))) {
        row += "⬛";
      } else if (state.echoPhantom && sameTile(state.echoPhantom.position, pt)) {
        row += "👻";
      } else if (state.echoes.some((e) => sameTile(e.position, pt))) {
        const echo = state.echoes.find((e) => sameTile(e.position, pt));
        row +=
          echo?.kind === "swift" || echo?.kind === "interceptor"
            ? "⚡"
            : echo?.kind === "inverse" || echo?.kind === "herder"
              ? "🟣"
              : echo?.kind === "predictor"
                ? "🎯"
                : "🩷";
      } else if (state.signals.some((s) => sameTile(s.position, pt))) {
        row += state.signals.some((s) => sameTile(s.position, pt) && s.kind === "prism")
          ? "✨"
          : "💚";
      } else if (recentTrail.some((t) => sameTile(t, pt))) {
        row += "🔹";
      } else {
        row += "▫️";
      }
    }
    rows.push(row);
  }

  const lines = [header, statsParts.join(" · "), "", ...rows];
  if (options?.shareUrl) {
    lines.push("", options.shareUrl);
  }
  return lines.join("\n");
}
