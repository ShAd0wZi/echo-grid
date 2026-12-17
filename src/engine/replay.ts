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
} from "./echoGrid";

export { RULES_VERSION };

export type ReplayPayload = {
  rulesVersion: number;
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  moves: string;
  mutators: Mutators;
  handle?: string;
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
  echoesCleared: number;
  adaptationPeak: number;
  rivalCracked: boolean;
  finished: boolean;
};

const ACTION_TO_DIGIT: Record<Action, number> = { U: 0, D: 1, L: 2, R: 3, P: 4 };
const DIGIT_TO_ACTION: readonly Action[] = ["U", "D", "L", "R", "P"];
const MODE_TO_CODE: Record<Mode, string> = {
  flow: "f",
  daily: "d",
  zen: "z",
  lab: "l",
  rival: "r",
};
const CODE_TO_MODE: Record<string, Mode> = {
  f: "flow",
  d: "daily",
  z: "zen",
  l: "lab",
  r: "rival",
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  const b64 = typeof btoa === "function" ? btoa(binary) : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded =
      input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    return new Uint8Array(Buffer.from(padded, "base64"));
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

  if (parts[0] === "v3") {
    if (parts.length < 6) return null;
    const versionMatch = /^r([1-9]\d*)$/.exec(parts[1] ?? "");
    if (!versionMatch) return null;
    rulesVersion = Number.parseInt(versionMatch[1]!, 10);
    modePart = parts[2] ?? "";
    seed = parts[3] ?? "";
    cfgCode = parts[4] ?? "";
    packed = parts[5] ?? "";
    handle = parts[6];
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
    return {
      valid: false,
      reason: `Unsupported rules version r${options.rulesVersion} (current: r${RULES_VERSION}).`,
      rulesVersion: state.rulesVersion,
      state,
      score: 0,
      signals: 0,
      turns: 0,
      peakFlow: 1,
      grazes: 0,
      potBanked: 0,
      potLost: 0,
      maxPot: 0,
      echoesCleared: 0,
      adaptationPeak: 0,
      rivalCracked: false,
      finished: false,
    };
  }

  if (moves.length > 4000) {
    return {
      valid: false,
      reason: "Run exceeds maximum move limit.",
      rulesVersion: state.rulesVersion,
      state,
      score: 0,
      signals: 0,
      turns: 0,
      peakFlow: 1,
      grazes: 0,
      potBanked: 0,
      potLost: 0,
      maxPot: 0,
      echoesCleared: 0,
      adaptationPeak: 0,
      rivalCracked: false,
      finished: false,
    };
  }

  for (let i = 0; i < moves.length; i++) {
    const ch = moves[i] ?? "";
    if (!isValidActionChar(ch)) {
      return {
        valid: false,
        reason: `Invalid action at step ${i}.`,
        rulesVersion: state.rulesVersion,
        state,
        score: state.score,
        signals: state.signalsCollected,
        turns: state.turn,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        potBanked: state.totalPotBanked,
        potLost: state.totalPotLost,
        maxPot: state.maxPot,
        echoesCleared: state.echoesCleared,
        adaptationPeak: state.adaptationPeak,
        rivalCracked: state.rivalCracked,
        finished: state.status === "dead",
      };
    }
    if (state.status !== "playing") {
      return {
        valid: false,
        reason: "Extra moves submitted after run ended.",
        rulesVersion: state.rulesVersion,
        state,
        score: state.score,
        signals: state.signalsCollected,
        turns: state.turn,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        potBanked: state.totalPotBanked,
        potLost: state.totalPotLost,
        maxPot: state.maxPot,
        echoesCleared: state.echoesCleared,
        adaptationPeak: state.adaptationPeak,
        rivalCracked: state.rivalCracked,
        finished: true,
      };
    }
    const next = step(state, ch);
    if (next === state) {
      return {
        valid: false,
        reason: `Illegal wall move at step ${i}.`,
        rulesVersion: state.rulesVersion,
        state,
        score: state.score,
        signals: state.signalsCollected,
        turns: state.turn,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        potBanked: state.totalPotBanked,
        potLost: state.totalPotLost,
        maxPot: state.maxPot,
        echoesCleared: state.echoesCleared,
        adaptationPeak: state.adaptationPeak,
        rivalCracked: state.rivalCracked,
        finished: false,
      };
    }
    state = next;
  }

  return {
    valid: true,
    rulesVersion: state.rulesVersion,
    state,
    score: state.score,
    signals: state.signalsCollected,
    turns: state.turn,
    peakFlow: state.peakFlow,
    grazes: state.grazes,
    potBanked: state.totalPotBanked,
    potLost: state.totalPotLost,
    maxPot: state.maxPot,
    echoesCleared: state.echoesCleared,
    adaptationPeak: state.adaptationPeak,
    rivalCracked: state.rivalCracked,
    finished: state.status === "dead",
  };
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

export function buildShareCard(
  state: GameState,
  options?: { streak?: number; percentile?: number; shareUrl?: string },
): string {
  const size = state.mutators.gridSize;
  const diffLabel = DIFFICULTY_CONFIGS[state.difficulty].label;
  const header =
    state.mode === "rival" && state.rival
      ? `ECHO GRID · ${state.rivalCracked ? "Cracked" : "Challenged"} @${state.rival.handle}'s Ghost`
      : state.mode === "daily"
        ? `ECHO GRID · Daily #${dailyNumber(state.seed)}`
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
        row += state.status === "dead" ? "💥" : "🩵";
      } else if (state.monoliths.some((m) => sameTile(m.position, pt))) {
        row += "⬛";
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
