import {
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  RULES_VERSION,
  type Difficulty,
  type GameState,
  type Mode,
  type Mutators,
  type SecretId,
} from "./echoGrid";
import {
  createDefaultBrain,
  generateRunInsight,
  ghostLevelForBrain,
  sanitizeBrain,
  updateBrainFromRun,
  type AvatarGlyph,
  type PlayerBrain,
  type RivalProfile,
  type RunInsight,
} from "./playerModel";
import { verifyRun } from "./replay";
import type { OnlinePlayerProfile } from "./supabaseClient";

export type ThemeId = "obsidian" | "paper" | "matcha" | "dusk" | "porcelain" | "matrix" | "eclipse";

export type SoundscapeId = "kalimba" | "rhodes" | "marimba" | "synth";

export type ThemeDefinition = {
  id: ThemeId;
  name: string;
  tagline: string;
  unlockHint: string;
  secret?: boolean;
  swatches: [string, string, string, string];
};

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: "obsidian",
    name: "Obsidian Neon",
    tagline: "Crisp midnight ink with luminous accents",
    unlockHint: "Unlocked from the start",
    swatches: ["#0b0f17", "#5ef2e6", "#f062b0", "#a8f556"],
  },
  {
    id: "paper",
    name: "Paper & Ink",
    tagline: "Warm editorial risograph cardstock",
    unlockHint: "Unlocked from the start",
    swatches: ["#f5f1e8", "#e04f33", "#3852c7", "#1f9d6c"],
  },
  {
    id: "matcha",
    name: "Kyoto Matcha",
    tagline: "Quiet sage linen and terracotta warmth",
    unlockHint: "Collect 5 signals in any run",
    swatches: ["#edf1e7", "#2e6f56", "#c65d3b", "#d99b26"],
  },
  {
    id: "dusk",
    name: "Alto Dusk",
    tagline: "Twilight horizon that drifts as your score rises",
    unlockHint: "Reach a ×3 Flow multiplier",
    swatches: ["#1c172b", "#ffbe6b", "#e86a92", "#7de2d1"],
  },
  {
    id: "porcelain",
    name: "Porcelain",
    tagline: "Soft architectural clay and sunlit geometry",
    unlockHint: "Clear an echo with a Prism or finish a Daily",
    swatches: ["#eff2f6", "#2563eb", "#db4f8c", "#14a38b"],
  },
  {
    id: "matrix",
    name: "Phosphor Vector",
    tagline: "Secret oscilloscope emerald phosphor CRT",
    unlockHint: "Secret discovery",
    secret: true,
    swatches: ["#06110a", "#3df58b", "#f5b83d", "#9bffc4"],
  },
  {
    id: "eclipse",
    name: "Eclipse Gold",
    tagline: "Secret velvet noir inlaid with brushed 24k gold",
    unlockHint: "Secret discovery",
    secret: true,
    swatches: ["#0a0908", "#f3c76b", "#d97a6c", "#fff1c9"],
  },
];

export const TOTAL_SECRETS = 5;

export type SoundscapeDefinition = {
  id: SoundscapeId;
  name: string;
  tagline: string;
};

export const SOUNDSCAPES: readonly SoundscapeDefinition[] = [
  { id: "kalimba", name: "Kalimba", tagline: "Warm woody thumb-piano plucks" },
  { id: "rhodes", name: "Lo-Fi Rhodes", tagline: "Soft mellow electric keys" },
  { id: "marimba", name: "Glass Marimba", tagline: "Crystalline harmonic bells" },
  { id: "synth", name: "Midnight Synth", tagline: "Filtered analog warmth" },
];

export type Preferences = {
  theme: ThemeId;
  soundscape: SoundscapeId;
  difficulty: Difficulty;
  sfxEnabled: boolean;
  ambientEnabled: boolean;
  hapticsEnabled: boolean;
  showDpad: boolean;
  handle: string;
};

export type LocalProfile = {
  playerId: string | null;
  clientId: string;
  authToken: string;
  syncCode: string;
  handle: string;
  avatarGlyph: AvatarGlyph;
  avatarHue: number;
  bio: string;
  created: boolean;
  guestSkipped: boolean;
  onlineSynced: boolean;
  ghostWins: number;
  ghostLosses: number;
  rivalWins: number;
};

export type PlayerProgress = {
  clientId: string;
  profile: LocalProfile;
  brain: PlayerBrain;
  bests: {
    flow: number;
    flowByDifficulty: Record<Difficulty, number>;
    dailyByDate: Record<string, number>;
    lab: number;
  };
  bestSignals: {
    flow: number;
    dailyByDate: Record<string, number>;
  };
  bestRunReplay: {
    flow: { seed: string; moves: string; score: number; difficulty?: Difficulty } | null;
    dailyByDate: Record<string, { seed: string; moves: string; score: number }>;
  };
  dailyStreak: {
    current: number;
    best: number;
    lastPlayedDate: string | null;
    history: string[];
  };
  unlockedThemes: ThemeId[];
  discoveredSecrets: SecretId[];
  stats: {
    runsPlayed: number;
    totalSignals: number;
    totalEchoesCleared: number;
    bestFlowEver: number;
    onboardingCompleted: boolean;
  };
  labMutators: Mutators;
  pendingDailySubmissions: Array<{
    seed: string;
    moves: string;
    handle: string;
    score: number;
  }>;
};

export type SavedActiveRun = {
  rulesVersion?: number;
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  moves: string;
  mutators: Mutators;
  rewindsUsed: number;
  playerBrainSnapshot?: PlayerBrain;
  rival?: RivalProfile | null;
  savedAt: number;
};

const PREFS_KEY = "echo-grid:v2:prefs";
const PROGRESS_KEY = "echo-grid:v2:progress";
const ACTIVE_RUN_PREFIX = "echo-grid:v2:active:";

const DEFAULT_PREFS: Preferences = {
  theme: "obsidian",
  soundscape: "kalimba",
  difficulty: "medium",
  sfxEnabled: true,
  ambientEnabled: false,
  hapticsEnabled: true,
  showDpad: false,
  handle: "",
};

function randomHex(bytesLen: number): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const buf = new Uint8Array(bytesLen);
      crypto.getRandomValues(buf);
      return Array.from(buf)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // fallback below
  }
  let out = "";
  for (let i = 0; i < bytesLen * 2; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

export function createClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  }
  return `echo${Date.now().toString(36)}${randomHex(6)}`;
}

export function createAuthToken(): string {
  return randomHex(24);
}

export function generateSyncCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part = "";
  for (let i = 0; i < 6; i++) {
    part += alphabet[Math.floor(Math.random() * alphabet.length)] ?? "X";
  }
  return `ECHO-${part}`;
}

export function normalizeSyncCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.startsWith("ECHO") && cleaned.length >= 10) {
    return `ECHO-${cleaned.slice(4, 10)}`;
  }
  if (cleaned.length === 6) {
    return `ECHO-${cleaned}`;
  }
  return raw.trim().toUpperCase();
}

function defaultProfile(clientId: string): LocalProfile {
  return {
    playerId: null,
    clientId,
    authToken: createAuthToken(),
    syncCode: generateSyncCode(),
    handle: "",
    avatarGlyph: "diamond",
    avatarHue: 184,
    bio: "",
    created: false,
    guestSkipped: false,
    onlineSynced: false,
    ghostWins: 0,
    ghostLosses: 0,
    rivalWins: 0,
  };
}

function defaultProgress(): PlayerProgress {
  const clientId = createClientId();
  return {
    clientId,
    profile: defaultProfile(clientId),
    brain: createDefaultBrain(),
    bests: {
      flow: 0,
      flowByDifficulty: { easy: 0, medium: 0, hard: 0 },
      dailyByDate: {},
      lab: 0,
    },
    bestSignals: { flow: 0, dailyByDate: {} },
    bestRunReplay: { flow: null, dailyByDate: {} },
    dailyStreak: { current: 0, best: 0, lastPlayedDate: null, history: [] },
    unlockedThemes: ["obsidian", "paper"],
    discoveredSecrets: [],
    stats: {
      runsPlayed: 0,
      totalSignals: 0,
      totalEchoesCleared: 0,
      bestFlowEver: 1,
      onboardingCompleted: false,
    },
    labMutators: { ...DEFAULT_MUTATORS },
    pendingDailySubmissions: [],
  };
}

function safeReadJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable
  }
}

export function loadPreferences(): Preferences {
  const stored = safeReadJson<Partial<Preferences>>(PREFS_KEY);
  let legacyMuted = false;
  try {
    if (!stored && typeof localStorage !== "undefined") {
      legacyMuted = localStorage.getItem("echo-grid:muted") === "true";
    }
  } catch {
    // ignore
  }
  const merged = {
    ...DEFAULT_PREFS,
    sfxEnabled: !legacyMuted,
    ...stored,
  };
  if (
    merged.difficulty !== "easy" &&
    merged.difficulty !== "medium" &&
    merged.difficulty !== "hard"
  ) {
    merged.difficulty = "medium";
  }
  return merged;
}

export function savePreferences(prefs: Preferences): void {
  safeWriteJson(PREFS_KEY, prefs);
}

export function loadProgress(): PlayerProgress {
  const base = defaultProgress();
  const stored = safeReadJson<Partial<PlayerProgress>>(PROGRESS_KEY);
  if (!stored) {
    try {
      if (typeof localStorage !== "undefined") {
        const oldEndless = Number(localStorage.getItem("echo-grid:best:endless"));
        if (Number.isFinite(oldEndless) && oldEndless > 0) {
          base.bestSignals.flow = oldEndless;
        }
      }
    } catch {
      // ignore
    }
    saveProgress(base);
    return base;
  }

  const clientId = stored.clientId || base.clientId;
  const storedProfile = stored.profile;
  const profile: LocalProfile = {
    ...defaultProfile(clientId),
    ...storedProfile,
    clientId,
    authToken: storedProfile?.authToken || createAuthToken(),
    syncCode: storedProfile?.syncCode || generateSyncCode(),
  };

  return {
    ...base,
    ...stored,
    clientId,
    profile,
    brain: sanitizeBrain(stored.brain),
    bests: {
      flow: stored.bests?.flow ?? 0,
      flowByDifficulty: {
        easy: stored.bests?.flowByDifficulty?.easy ?? stored.bests?.flow ?? 0,
        medium: stored.bests?.flowByDifficulty?.medium ?? 0,
        hard: stored.bests?.flowByDifficulty?.hard ?? 0,
      },
      dailyByDate: stored.bests?.dailyByDate ?? {},
      lab: stored.bests?.lab ?? 0,
    },
    bestSignals: {
      flow: stored.bestSignals?.flow ?? 0,
      dailyByDate: stored.bestSignals?.dailyByDate ?? {},
    },
    bestRunReplay: {
      flow: stored.bestRunReplay?.flow ?? null,
      dailyByDate: stored.bestRunReplay?.dailyByDate ?? {},
    },
    dailyStreak: {
      ...base.dailyStreak,
      ...stored.dailyStreak,
    },
    unlockedThemes: Array.from(
      new Set<ThemeId>(["obsidian", "paper", ...(stored.unlockedThemes ?? [])]),
    ),
    discoveredSecrets: Array.from(new Set<SecretId>(stored.discoveredSecrets ?? [])),
    stats: {
      ...base.stats,
      ...stored.stats,
    },
    labMutators: {
      ...DEFAULT_MUTATORS,
      ...stored.labMutators,
    },
    pendingDailySubmissions: stored.pendingDailySubmissions ?? [],
  };
}

export function saveProgress(progress: PlayerProgress): void {
  const trimDailyMap = <T>(map: Record<string, T>): Record<string, T> => {
    const keys = Object.keys(map).sort().slice(-30);
    const next: Record<string, T> = {};
    for (const k of keys) {
      const val = map[k];
      if (val !== undefined) next[k] = val;
    }
    return next;
  };

  const cleaned: PlayerProgress = {
    ...progress,
    bests: {
      ...progress.bests,
      dailyByDate: trimDailyMap(progress.bests.dailyByDate),
    },
    bestSignals: {
      ...progress.bestSignals,
      dailyByDate: trimDailyMap(progress.bestSignals.dailyByDate),
    },
    bestRunReplay: {
      ...progress.bestRunReplay,
      dailyByDate: trimDailyMap(progress.bestRunReplay.dailyByDate),
    },
    dailyStreak: {
      ...progress.dailyStreak,
      history: progress.dailyStreak.history.slice(-14),
    },
    pendingDailySubmissions: progress.pendingDailySubmissions.slice(-5),
  };
  safeWriteJson(PROGRESS_KEY, cleaned);
}

export function applyOnlineProfileToProgress(
  current: PlayerProgress,
  online: OnlinePlayerProfile,
  overrides?: { clientId?: string; authToken?: string; syncCode?: string },
): PlayerProgress {
  const nextClientId = overrides?.clientId ?? current.clientId;
  const mergedBrain =
    online.brain.runsAnalyzed >= current.brain.runsAnalyzed
      ? sanitizeBrain(online.brain)
      : current.brain;

  const updated: PlayerProgress = {
    ...current,
    clientId: nextClientId,
    brain: mergedBrain,
    profile: {
      ...current.profile,
      playerId: online.id,
      clientId: nextClientId,
      authToken: overrides?.authToken ?? current.profile.authToken,
      syncCode: overrides?.syncCode ?? current.profile.syncCode,
      handle: online.handle,
      avatarGlyph: online.avatarGlyph,
      avatarHue: online.avatarHue,
      bio: online.bio,
      created: true,
      guestSkipped: false,
      onlineSynced: true,
      ghostWins: online.ghostWins,
      ghostLosses: online.ghostLosses,
      rivalWins: online.rivalWins,
    },
    bests: {
      ...current.bests,
      flow: Math.max(current.bests.flow, online.bestAdaptiveScore),
      flowByDifficulty: {
        ...current.bests.flowByDifficulty,
        medium: Math.max(current.bests.flowByDifficulty.medium, online.bestAdaptiveScore),
      },
    },
    stats: {
      ...current.stats,
      runsPlayed: Math.max(current.stats.runsPlayed, online.runsCount),
    },
  };
  saveProgress(updated);
  return updated;
}

export function buildLocalSelfAsOnlineProfile(progress: PlayerProgress): OnlinePlayerProfile {
  const { level } = ghostLevelForBrain(progress.brain);
  return {
    id: progress.profile.playerId ?? `local-${progress.clientId}`,
    handle: progress.profile.handle || "Wanderer",
    avatarGlyph: progress.profile.avatarGlyph,
    avatarHue: progress.profile.avatarHue,
    bio: progress.profile.bio,
    archetype: progress.brain.archetype,
    ghostLevel: level,
    brain: progress.brain,
    runsCount: Math.max(progress.stats.runsPlayed, progress.brain.runsAnalyzed),
    bestAdaptiveScore: Math.max(
      progress.bests.flow,
      progress.bests.flowByDifficulty.easy,
      progress.bests.flowByDifficulty.medium,
      progress.bests.flowByDifficulty.hard,
    ),
    bestDailyScore: Math.max(0, ...Object.values(progress.bests.dailyByDate)),
    ghostWins: progress.profile.ghostWins,
    ghostLosses: progress.profile.ghostLosses,
    rivalWins: progress.profile.rivalWins,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isCurrentUser: true,
  };
}

function daysBetweenUtc(a: string, b: string): number {
  const msA = Date.parse(`${a}T00:00:00Z`);
  const msB = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(msA) || !Number.isFinite(msB)) return 999;
  return Math.round((msB - msA) / 86_400_000);
}

export function recordSecretDiscovery(
  current: PlayerProgress,
  secretId: SecretId,
): { progress: PlayerProgress; isNewSecret: boolean; unlockedTheme: ThemeId | null } {
  const isNewSecret = !current.discoveredSecrets.includes(secretId);
  let unlockedTheme: ThemeId | null = null;
  const nextSecrets = isNewSecret
    ? [...current.discoveredSecrets, secretId]
    : current.discoveredSecrets;
  const nextThemes = [...current.unlockedThemes];

  if (secretId === "konami" && !nextThemes.includes("matrix")) {
    nextThemes.push("matrix");
    unlockedTheme = "matrix";
  } else if (secretId === "stillness" && !nextThemes.includes("eclipse")) {
    nextThemes.push("eclipse");
    unlockedTheme = "eclipse";
  }

  if (!isNewSecret && !unlockedTheme) {
    return { progress: current, isNewSecret: false, unlockedTheme: null };
  }

  const next: PlayerProgress = {
    ...current,
    discoveredSecrets: nextSecrets,
    unlockedThemes: nextThemes,
  };
  saveProgress(next);
  return { progress: next, isNewSecret, unlockedTheme };
}

export function recordRunProgress(
  current: PlayerProgress,
  state: GameState,
  finished: boolean,
): {
  progress: PlayerProgress;
  newlyUnlocked: ThemeId[];
  newSecrets: SecretId[];
  isNewBest: boolean;
  insight: RunInsight | null;
} {
  const next: PlayerProgress = {
    ...current,
    profile: { ...current.profile },
    brain: current.brain,
    bests: {
      ...current.bests,
      flowByDifficulty: { ...current.bests.flowByDifficulty },
      dailyByDate: { ...current.bests.dailyByDate },
    },
    bestSignals: {
      ...current.bestSignals,
      dailyByDate: { ...current.bestSignals.dailyByDate },
    },
    bestRunReplay: {
      ...current.bestRunReplay,
      dailyByDate: { ...current.bestRunReplay.dailyByDate },
    },
    dailyStreak: {
      ...current.dailyStreak,
      history: [...current.dailyStreak.history],
    },
    unlockedThemes: [...current.unlockedThemes],
    discoveredSecrets: [...current.discoveredSecrets],
    stats: { ...current.stats },
    pendingDailySubmissions: [...current.pendingDailySubmissions],
  };

  let isNewBest = false;
  if (state.mode === "flow") {
    const prevDiffBest = next.bests.flowByDifficulty[state.difficulty] ?? 0;
    if (state.score > prevDiffBest) {
      next.bests.flowByDifficulty[state.difficulty] = state.score;
      isNewBest = state.score > 0;
    }
    if (state.score > next.bests.flow) {
      next.bests.flow = state.score;
      next.bestRunReplay.flow = {
        seed: state.seed,
        moves: state.moves,
        score: state.score,
        difficulty: state.difficulty,
      };
    }
    if (state.signalsCollected > next.bestSignals.flow) {
      next.bestSignals.flow = state.signalsCollected;
    }
  } else if (state.mode === "daily") {
    const prev = next.bests.dailyByDate[state.seed] ?? 0;
    if (state.score > prev) {
      next.bests.dailyByDate[state.seed] = state.score;
      next.bestRunReplay.dailyByDate[state.seed] = {
        seed: state.seed,
        moves: state.moves,
        score: state.score,
      };
      isNewBest = state.score > 0;
    }
    const prevSig = next.bestSignals.dailyByDate[state.seed] ?? 0;
    if (state.signalsCollected > prevSig) {
      next.bestSignals.dailyByDate[state.seed] = state.signalsCollected;
    }

    const today = state.seed;
    if (state.turn >= 5 && !next.dailyStreak.history.includes(today)) {
      next.dailyStreak.history.push(today);
      const last = next.dailyStreak.lastPlayedDate;
      const gap = last ? daysBetweenUtc(last, today) : 0;
      if (!last || gap > 2) {
        next.dailyStreak.current = 1;
      } else if (gap >= 1) {
        next.dailyStreak.current += 1;
      }
      next.dailyStreak.best = Math.max(next.dailyStreak.best, next.dailyStreak.current);
      next.dailyStreak.lastPlayedDate = today;
    }
  } else if (state.mode === "lab") {
    if (state.score > next.bests.lab) {
      next.bests.lab = state.score;
      isNewBest = state.score > 0;
    }
  } else if (state.mode === "rival") {
    if (state.score > next.bests.flow) {
      isNewBest = state.score > 0;
    }
  }

  if (state.peakFlow > next.stats.bestFlowEver) {
    next.stats.bestFlowEver = state.peakFlow;
  }
  if (state.turn >= 10) {
    next.stats.onboardingCompleted = true;
  }

  let insight: RunInsight | null = null;
  if (finished) {
    next.stats.runsPlayed += 1;
    next.stats.totalSignals += state.signalsCollected;
    next.stats.totalEchoesCleared += state.echoesCleared;

    // Evolve the player's Playstyle Brain from every finished non-Zen run!
    if (state.mode !== "zen" && state.turn >= 4) {
      const telemetry = {
        score: state.score,
        turns: state.turn,
        signalsCollected: state.signalsCollected,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        learner: state.liveLearner,
        deathCause: state.deathCause,
        adaptationPeak: state.adaptationPeak,
      };
      next.brain = updateBrainFromRun(current.brain, telemetry);
      insight = generateRunInsight(telemetry, next.brain);
    }
  }

  const newlyUnlocked: ThemeId[] = [];
  const newSecrets: SecretId[] = [];

  for (const secret of state.secretsTriggered) {
    if (!next.discoveredSecrets.includes(secret)) {
      next.discoveredSecrets.push(secret);
      newSecrets.push(secret);
    }
  }

  const tryUnlock = (id: ThemeId, condition: boolean) => {
    if (condition && !next.unlockedThemes.includes(id)) {
      next.unlockedThemes.push(id);
      newlyUnlocked.push(id);
    }
  };

  tryUnlock("matcha", state.signalsCollected >= 5 || next.stats.totalSignals >= 12);
  tryUnlock("dusk", state.peakFlow >= 3 || next.stats.bestFlowEver >= 3);
  tryUnlock(
    "porcelain",
    state.echoesCleared >= 1 ||
      next.stats.totalEchoesCleared >= 1 ||
      (state.mode === "daily" && state.turn >= 12),
  );
  tryUnlock("matrix", next.discoveredSecrets.includes("konami"));
  tryUnlock("eclipse", next.discoveredSecrets.includes("stillness"));

  saveProgress(next);
  return { progress: next, newlyUnlocked, newSecrets, isNewBest, insight };
}

function runStorageKey(mode: Mode, difficulty?: Difficulty): string {
  if (mode === "flow" && difficulty) {
    return `${ACTIVE_RUN_PREFIX}flow:${difficulty}`;
  }
  return `${ACTIVE_RUN_PREFIX}${mode}`;
}

export function saveActiveRun(state: GameState): void {
  const key = runStorageKey(state.mode, state.difficulty);
  if (state.status !== "playing") {
    clearActiveRun(state.mode, state.difficulty);
    return;
  }
  const payload: SavedActiveRun = {
    rulesVersion: state.rulesVersion,
    mode: state.mode,
    difficulty: state.difficulty,
    seed: state.seed,
    moves: state.moves,
    mutators: state.mutators,
    rewindsUsed: state.rewindsUsed,
    playerBrainSnapshot: state.playerBrainSnapshot,
    rival: state.rival,
    savedAt: Date.now(),
  };
  safeWriteJson(key, payload);
}

export function clearActiveRun(mode: Mode, difficulty?: Difficulty): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(runStorageKey(mode, difficulty));
  } catch {
    // ignore
  }
}

export function loadActiveRun(mode: Mode, difficulty?: Difficulty): GameState | null {
  const saved = safeReadJson<SavedActiveRun>(runStorageKey(mode, difficulty));
  if (!saved || saved.mode !== mode) return null;
  if ((saved.rulesVersion ?? 1) !== RULES_VERSION) {
    clearActiveRun(mode, difficulty);
    return null;
  }
  if (mode === "daily" && saved.seed !== dailySeed()) {
    clearActiveRun("daily");
    return null;
  }
  const options = {
    ...(saved.playerBrainSnapshot ? { playerBrain: saved.playerBrainSnapshot } : {}),
    ...(saved.rival ? { rival: saved.rival } : {}),
  };
  if (!saved.moves) {
    return createGame(saved.seed, mode, saved.mutators, saved.difficulty, options);
  }
  const verified = verifyRun(
    saved.seed,
    saved.moves,
    mode,
    saved.mutators,
    saved.difficulty,
    options,
  );
  if (!verified.valid || verified.finished) {
    clearActiveRun(mode, difficulty);
    return null;
  }
  return {
    ...verified.state,
    rewindsUsed: saved.rewindsUsed,
    rewindsLeft: Math.max(0, verified.state.rewindsLeft - saved.rewindsUsed),
  };
}
