import { getNextChapterId, isChapterId, type ChapterId } from "./chapters";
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
  AVATAR_GLYPHS,
  AVATAR_HUES,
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

export type ThemeId =
  "obsidian" | "paper" | "matcha" | "dusk" | "porcelain" | "aurora" | "matrix" | "eclipse";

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
    name: "Playable Score",
    tagline: "Cobalt ink, warm score paper, and signal red",
    unlockHint: "Unlocked from the start",
    swatches: ["#f1ead8", "#1d347f", "#b83f2c", "#e7bd4c"],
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
    unlockHint: "Collect 5 gems in any run (or 12 total)",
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
    unlockHint: "Complete a Daily run or clear a ghost with Prism",
    swatches: ["#eff2f6", "#2563eb", "#db4f8c", "#14a38b"],
  },
  {
    id: "aurora",
    name: "Solar Aurora",
    tagline: "Polar indigo velvet lit with aurora teal & gold",
    unlockHint: "Beat Chapter 5 Boss",
    swatches: ["#0c1420", "#42f5d1", "#ffd166", "#7c6bff"],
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

export type SigilDefinition = {
  id: AvatarGlyph;
  name: string;
  unlockHint: string;
};

export const SIGIL_DEFINITIONS: readonly SigilDefinition[] = [
  { id: "diamond", name: "Diamond", unlockHint: "Unlocked from the start" },
  { id: "orbit", name: "Orbit", unlockHint: "Unlocked from the start" },
  { id: "prism", name: "Prism", unlockHint: "Clear Chapter 1 (The Stalker)" },
  { id: "wave", name: "Wave", unlockHint: "Survive 15+ turns in Race Your Echo" },
  { id: "hex", name: "Hex", unlockHint: "Bank 100+ Pot in one gem" },
  { id: "crown", name: "Crown", unlockHint: "Beat Chapter 5 Boss" },
];

export type ColorDefinition = {
  hue: number;
  name: string;
  unlockHint: string;
};

export const COLOR_DEFINITIONS: readonly ColorDefinition[] = [
  { hue: 184, name: "Cyan", unlockHint: "Unlocked from the start" },
  { hue: 346, name: "Rose", unlockHint: "Unlocked from the start" },
  { hue: 132, name: "Signal", unlockHint: "Complete a Daily run" },
  { hue: 82, name: "Gold", unlockHint: "Outsmart 3 Reads" },
  { hue: 285, name: "Violet", unlockHint: "Clear Chapters 1–3" },
  { hue: 28, name: "Ember", unlockHint: "Bank 100+ Pot in one gem" },
];

export const STARTER_SIGILS: readonly AvatarGlyph[] = ["diamond", "orbit"];
export const STARTER_COLORS: readonly number[] = [184, 346];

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
  showAdvanced: boolean;
  handle: string;
};

export type DailyAttemptRecord = {
  seed: string;
  score: number;
  signals: number;
  potBanked: number;
  readHits: number;
  readAttempts: number;
  turns: number;
  peakFlow: number;
  grazes: number;
  moves: string;
  completedAt: string;
  submittedOnline: boolean;
};

export type LastCompletedRunRecord = {
  seed: string;
  mode: Mode;
  difficulty: Difficulty;
  moves: string;
  mutators: Mutators;
  score: number;
  signals: number;
  turns: number;
};

export type ChapterProgress = {
  unlocked: ChapterId[];
  completed: ChapterId[];
  bestByChapter: Partial<Record<ChapterId, { score: number; turns: number; signals: number }>>;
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
  rulesVersion?: number;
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
  unlockedSigils: AvatarGlyph[];
  unlockedColors: number[];
  discoveredSecrets: SecretId[];
  dailyAttemptsByDate: Record<string, DailyAttemptRecord>;
  chapters: ChapterProgress;
  lastCompletedRun: LastCompletedRunRecord | null;
  stats: {
    runsPlayed: number;
    totalSignals: number;
    totalEchoesCleared: number;
    bestFlowEver: number;
    bestSinglePotBanked: number;
    totalReadsOutsmarted: number;
    bestEchoTurns: number;
    echoRacesCompleted: number;
    onboardingCompleted: boolean;
    tutorialCompleted: boolean;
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
  chapterId?: ChapterId | null;
  echoMoves?: string;
  echoIsFallback?: boolean;
  playerBrainSnapshot?: PlayerBrain;
  rival?: RivalProfile | null;
  savedAt: number;
};

export type PlaytestRunRecord = {
  id: string;
  timestamp: string;
  rulesVersion: number;
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  dailyCounted?: boolean;
  chapterId?: ChapterId | null;
  score: number;
  turns: number;
  gemsBanked: number;
  potBanked: number;
  potLost: number;
  maxPot: number;
  grazes: number;
  readHits: number;
  readAttempts: number;
  readAccuracy: number | null;
};

export type PlaytestTelemetryStore = {
  rulesVersion: number;
  replayClicks: number;
  runs: PlaytestRunRecord[];
};

export type PlaytestTelemetrySummary = {
  rulesVersion: number;
  totalRuns: number;
  replayClicks: number;
  replayRatePct: number | null;
  medianScore: number;
  medianGemsBanked: number;
  totalPotBanked: number;
  totalPotLost: number;
  maxPotObserved: number;
  potLostToBankedRatio: number | null;
  avgTurns: number;
  readAccuracyPct: number | null;
};

const PREFS_KEY = "echo-grid:v2:prefs";
const PROGRESS_KEY = "echo-grid:v2:progress";
const ACTIVE_RUN_PREFIX = "echo-grid:v2:active:";
const PLAYTEST_TELEMETRY_KEY = "echo-grid:v2:playtest-telemetry";

const DEFAULT_PREFS: Preferences = {
  theme: "obsidian",
  soundscape: "kalimba",
  difficulty: "medium",
  sfxEnabled: true,
  ambientEnabled: false,
  hapticsEnabled: true,
  showDpad: false,
  showAdvanced: false,
  handle: "",
};

const SYNC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function cryptoRandomBytes(bytesLen: number): Uint8Array {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error(
      "Cryptographically secure random generator (crypto.getRandomValues) is unavailable.",
    );
  }
  const buf = new Uint8Array(bytesLen);
  cryptoApi.getRandomValues(buf);
  return buf;
}

function randomHex(bytesLen: number): string {
  const buf = cryptoRandomBytes(bytesLen);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function createClientId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID().replace(/-/g, "").slice(0, 20);
  }
  return `echo${randomHex(8)}`;
}

export function createAuthToken(): string {
  return randomHex(24);
}

function randomAlphabetChar(alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  while (true) {
    const byte = cryptoRandomBytes(1)[0] ?? 255;
    if (byte < limit) {
      return alphabet[byte % alphabet.length]!;
    }
  }
}

export function generateSyncCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let chunk = "";
    for (let i = 0; i < 4; i++) {
      chunk += randomAlphabetChar(SYNC_CODE_ALPHABET);
    }
    groups.push(chunk);
  }
  return `ECHO-${groups.join("-")}`;
}

export function normalizeSyncCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = cleaned.startsWith("ECHO") ? cleaned.slice(4) : cleaned;
  if (body.length === 16) {
    return `ECHO-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`;
  }
  if (body.length === 20) {
    return `ECHO-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}-${body.slice(16, 20)}`;
  }
  if (body.length === 6) {
    return `ECHO-${body}`;
  }
  return raw.trim().toUpperCase();
}

export function isLegacySyncCode(code: string): boolean {
  const normalized = normalizeSyncCode(code);
  const cleaned = normalized.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = cleaned.startsWith("ECHO") ? cleaned.slice(4) : cleaned;
  return body.length > 0 && body.length < 16;
}

export function isValidSyncCodeFormat(code: string): boolean {
  const normalized = normalizeSyncCode(code);
  return (
    /^ECHO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}(?:-[A-Z0-9]{4})?$/.test(normalized) ||
    /^ECHO-[A-Z0-9]{6}$/.test(normalized)
  );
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
    rulesVersion: RULES_VERSION,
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
    unlockedSigils: [...STARTER_SIGILS],
    unlockedColors: [...STARTER_COLORS],
    discoveredSecrets: [],
    dailyAttemptsByDate: {},
    chapters: {
      unlocked: ["ch1"],
      completed: [],
      bestByChapter: {},
    },
    lastCompletedRun: null,
    stats: {
      runsPlayed: 0,
      totalSignals: 0,
      totalEchoesCleared: 0,
      bestFlowEver: 1,
      bestSinglePotBanked: 0,
      totalReadsOutsmarted: 0,
      bestEchoTurns: 0,
      echoRacesCompleted: 0,
      onboardingCompleted: false,
      tutorialCompleted: false,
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

export function sanitizeUnlockedTheme(theme: ThemeId, unlockedThemes: readonly ThemeId[]): ThemeId {
  if (unlockedThemes.includes(theme)) return theme;
  return unlockedThemes.includes("obsidian") ? "obsidian" : (unlockedThemes[0] ?? "obsidian");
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
    showAdvanced: Boolean(stored?.showAdvanced),
  };
  if (!THEMES.some((t) => t.id === merged.theme)) {
    merged.theme = "obsidian";
  }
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

  const storedRulesVersion = stored.rulesVersion ?? 1;
  const rulesChanged = storedRulesVersion !== RULES_VERSION;
  const isLegacyRulesMigration = storedRulesVersion < 4;

  const clientId = stored.clientId || base.clientId;
  const storedProfile = stored.profile;
  const storedSyncCode = storedProfile?.syncCode;
  const upgradedUnsyncedCode =
    !storedSyncCode ||
    (!storedProfile?.created && !storedProfile?.onlineSynced && isLegacySyncCode(storedSyncCode));
  const rawProfile: LocalProfile = {
    ...defaultProfile(clientId),
    ...storedProfile,
    clientId,
    authToken: storedProfile?.authToken || createAuthToken(),
    syncCode: upgradedUnsyncedCode ? generateSyncCode() : storedSyncCode,
  };

  const validThemes = new Set(THEMES.map((t) => t.id));
  const validGlyphs = new Set(AVATAR_GLYPHS.map((g) => g.id));
  const validHues = new Set(AVATAR_HUES.map((h) => h.hue));
  const migratedSigils = new Set<AvatarGlyph>([
    ...STARTER_SIGILS,
    ...(Array.isArray(stored.unlockedSigils)
      ? stored.unlockedSigils.filter((g): g is AvatarGlyph => validGlyphs.has(g))
      : []),
    ...(isLegacyRulesMigration && rawProfile.created && validGlyphs.has(rawProfile.avatarGlyph)
      ? [rawProfile.avatarGlyph]
      : []),
  ]);
  const migratedColors = new Set<number>([
    ...STARTER_COLORS,
    ...(Array.isArray(stored.unlockedColors)
      ? stored.unlockedColors.filter((h): h is number => validHues.has(h))
      : []),
    ...(isLegacyRulesMigration && rawProfile.created && validHues.has(rawProfile.avatarHue)
      ? [rawProfile.avatarHue]
      : []),
  ]);
  const safeGlyph: AvatarGlyph = migratedSigils.has(rawProfile.avatarGlyph)
    ? rawProfile.avatarGlyph
    : (STARTER_SIGILS[0] ?? "diamond");
  const safeHue: number = migratedColors.has(rawProfile.avatarHue)
    ? rawProfile.avatarHue
    : (STARTER_COLORS[0] ?? 184);
  const profileSanitized = safeGlyph !== rawProfile.avatarGlyph || safeHue !== rawProfile.avatarHue;
  const profile: LocalProfile = {
    ...rawProfile,
    avatarGlyph: safeGlyph,
    avatarHue: safeHue,
  };
  const storedChapters = stored.chapters;
  const completedChapters = Array.isArray(storedChapters?.completed)
    ? Array.from(new Set(storedChapters.completed.filter(isChapterId)))
    : [];
  const unlockedChapters = Array.from(
    new Set<ChapterId>([
      "ch1",
      ...(Array.isArray(storedChapters?.unlocked)
        ? storedChapters.unlocked.filter(isChapterId)
        : []),
      ...completedChapters,
    ]),
  );

  const loaded: PlayerProgress = {
    ...base,
    ...stored,
    rulesVersion: RULES_VERSION,
    clientId,
    profile,
    brain: sanitizeBrain(stored.brain),
    bests: rulesChanged
      ? base.bests
      : {
          flow: stored.bests?.flow ?? 0,
          flowByDifficulty: {
            easy: stored.bests?.flowByDifficulty?.easy ?? stored.bests?.flow ?? 0,
            medium: stored.bests?.flowByDifficulty?.medium ?? 0,
            hard: stored.bests?.flowByDifficulty?.hard ?? 0,
          },
          dailyByDate: stored.bests?.dailyByDate ?? {},
          lab: stored.bests?.lab ?? 0,
        },
    bestSignals: rulesChanged
      ? base.bestSignals
      : {
          flow: stored.bestSignals?.flow ?? 0,
          dailyByDate: stored.bestSignals?.dailyByDate ?? {},
        },
    bestRunReplay: rulesChanged
      ? base.bestRunReplay
      : {
          flow: stored.bestRunReplay?.flow ?? null,
          dailyByDate: stored.bestRunReplay?.dailyByDate ?? {},
        },
    dailyStreak: {
      ...base.dailyStreak,
      ...stored.dailyStreak,
    },
    unlockedThemes: Array.from(
      new Set<ThemeId>([
        "obsidian",
        "paper",
        ...(Array.isArray(stored.unlockedThemes)
          ? stored.unlockedThemes.filter((id): id is ThemeId => validThemes.has(id))
          : []),
      ]),
    ),
    unlockedSigils: Array.from(migratedSigils),
    unlockedColors: Array.from(migratedColors),
    discoveredSecrets: Array.from(new Set<SecretId>(stored.discoveredSecrets ?? [])),
    dailyAttemptsByDate: rulesChanged ? {} : { ...(stored.dailyAttemptsByDate ?? {}) },
    chapters: {
      unlocked: unlockedChapters,
      completed: completedChapters,
      bestByChapter: storedChapters?.bestByChapter ?? {},
    },
    lastCompletedRun: stored.lastCompletedRun ?? null,
    stats: {
      ...base.stats,
      ...stored.stats,
      bestSinglePotBanked: stored.stats?.bestSinglePotBanked ?? 0,
      totalReadsOutsmarted: stored.stats?.totalReadsOutsmarted ?? 0,
      bestEchoTurns: stored.stats?.bestEchoTurns ?? 0,
      echoRacesCompleted: stored.stats?.echoRacesCompleted ?? 0,
      tutorialCompleted:
        stored.stats?.tutorialCompleted ??
        Boolean(stored.stats?.onboardingCompleted || (stored.stats?.runsPlayed ?? 0) > 0),
      ...(rulesChanged ? { bestFlowEver: 1 } : {}),
    },
    labMutators: {
      ...DEFAULT_MUTATORS,
      ...stored.labMutators,
    },
    pendingDailySubmissions: rulesChanged ? [] : (stored.pendingDailySubmissions ?? []),
  };

  if (rulesChanged || profileSanitized) {
    saveProgress(loaded);
  }

  return loaded;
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
    dailyAttemptsByDate: trimDailyMap(progress.dailyAttemptsByDate),
    dailyStreak: {
      ...progress.dailyStreak,
      history: progress.dailyStreak.history.slice(-14),
    },
    pendingDailySubmissions: progress.pendingDailySubmissions.slice(-5),
  };
  safeWriteJson(PROGRESS_KEY, cleaned);
}

export function isAdvancedUnlocked(
  progress: PlayerProgress | null | undefined,
  prefs: Preferences,
): boolean {
  if (prefs.showAdvanced) return true;
  if (!progress) return false;
  return progress.stats.runsPlayed >= 3 || progress.chapters.completed.includes("ch5");
}

export function hasCompletedDailyToday(
  progress: PlayerProgress | null | undefined,
  seed: string,
): boolean {
  if (!progress) return false;
  return Boolean(progress.dailyAttemptsByDate[seed]);
}

export type CosmeticProgressEntry<T> = {
  id: T;
  name: string;
  goalLabel: string;
  progressLabel: string;
  unlocked: boolean;
  secret?: boolean;
};

export function getCosmeticCatalog(progress: PlayerProgress): {
  themes: CosmeticProgressEntry<ThemeId>[];
  sigils: CosmeticProgressEntry<AvatarGlyph>[];
  colors: CosmeticProgressEntry<number>[];
} {
  const dailyCount = Object.keys(progress.dailyAttemptsByDate).length;
  const completedChCount = progress.chapters.completed.filter((id) =>
    ["ch1", "ch2", "ch3"].includes(id),
  ).length;
  const bossDone = progress.chapters.completed.includes("ch5");

  const themeProgress: Record<ThemeId, string> = {
    obsidian: "Starter",
    paper: "Starter",
    matcha: progress.unlockedThemes.includes("matcha")
      ? "Complete"
      : `${Math.min(12, progress.stats.totalSignals)}/12 gems`,
    dusk: progress.unlockedThemes.includes("dusk")
      ? "Complete"
      : `×${progress.stats.bestFlowEver}/×3 Flow`,
    porcelain: progress.unlockedThemes.includes("porcelain")
      ? "Complete"
      : `${dailyCount > 0 || progress.stats.totalEchoesCleared > 0 ? 1 : 0}/1`,
    aurora: bossDone ? "Complete" : `${progress.chapters.completed.length}/5 chapters`,
    matrix: progress.unlockedThemes.includes("matrix") ? "Found" : "Hidden",
    eclipse: progress.unlockedThemes.includes("eclipse") ? "Found" : "Hidden",
  };

  const sigilProgress: Record<AvatarGlyph, string> = {
    diamond: "Starter",
    orbit: "Starter",
    prism: progress.chapters.completed.includes("ch1") ? "Complete" : "0/1 Ch.1",
    wave:
      progress.stats.bestEchoTurns >= 15
        ? "Complete"
        : `${Math.min(15, progress.stats.bestEchoTurns)}/15 turns`,
    hex:
      progress.stats.bestSinglePotBanked >= 100
        ? "Complete"
        : `${Math.min(100, progress.stats.bestSinglePotBanked)}/100 pot`,
    crown: bossDone ? "Complete" : `${progress.chapters.completed.length}/5 chapters`,
  };

  const colorProgress: Record<number, string> = {
    184: "Starter",
    346: "Starter",
    132: dailyCount >= 1 ? "Complete" : "0/1 Daily",
    82:
      progress.stats.totalReadsOutsmarted >= 3
        ? "Complete"
        : `${Math.min(3, progress.stats.totalReadsOutsmarted)}/3 reads`,
    285: completedChCount >= 3 ? "Complete" : `${completedChCount}/3 chapters`,
    28:
      progress.stats.bestSinglePotBanked >= 100
        ? "Complete"
        : `${Math.min(100, progress.stats.bestSinglePotBanked)}/100 pot`,
  };

  return {
    themes: THEMES.map((t) => ({
      id: t.id,
      name: t.name,
      goalLabel: t.unlockHint,
      progressLabel: themeProgress[t.id],
      unlocked: progress.unlockedThemes.includes(t.id),
      ...(t.secret ? { secret: true } : {}),
    })),
    sigils: SIGIL_DEFINITIONS.map((s) => ({
      id: s.id,
      name: s.name,
      goalLabel: s.unlockHint,
      progressLabel: sigilProgress[s.id] ?? "Starter",
      unlocked: progress.unlockedSigils.includes(s.id),
    })),
    colors: COLOR_DEFINITIONS.map((c) => ({
      id: c.hue,
      name: c.name,
      goalLabel: c.unlockHint,
      progressLabel: colorProgress[c.hue] ?? "Starter",
      unlocked: progress.unlockedColors.includes(c.hue),
    })),
  };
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

  const isCompatibleOnlineVersion =
    online.bestRulesVersion === undefined || online.bestRulesVersion >= RULES_VERSION;

  const updated: PlayerProgress = {
    ...current,
    rulesVersion: RULES_VERSION,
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
    bests: isCompatibleOnlineVersion
      ? {
          ...current.bests,
          flow: Math.max(current.bests.flow, online.bestAdaptiveScore),
          flowByDifficulty: {
            ...current.bests.flowByDifficulty,
            medium: Math.max(current.bests.flowByDifficulty.medium, online.bestAdaptiveScore),
          },
        }
      : current.bests,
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
    bestRulesVersion: progress.rulesVersion ?? RULES_VERSION,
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

export function markTutorialCompleted(current: PlayerProgress): PlayerProgress {
  if (current.stats.tutorialCompleted) return current;
  const next: PlayerProgress = {
    ...current,
    stats: {
      ...current.stats,
      tutorialCompleted: true,
    },
  };
  saveProgress(next);
  return next;
}

export function markDailySubmittedOnline(current: PlayerProgress, seed: string): PlayerProgress {
  const existing = current.dailyAttemptsByDate[seed];
  if (!existing || existing.submittedOnline) return current;
  const next: PlayerProgress = {
    ...current,
    dailyAttemptsByDate: {
      ...current.dailyAttemptsByDate,
      [seed]: {
        ...existing,
        submittedOnline: true,
      },
    },
  };
  saveProgress(next);
  return next;
}

export function recordRunProgress(
  current: PlayerProgress,
  state: GameState,
  finished: boolean,
): {
  progress: PlayerProgress;
  newlyUnlocked: ThemeId[];
  newlyUnlockedSigils: AvatarGlyph[];
  newlyUnlockedColors: number[];
  newSecrets: SecretId[];
  isNewBest: boolean;
  dailyCounted: boolean;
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
    unlockedSigils: [...current.unlockedSigils],
    unlockedColors: [...current.unlockedColors],
    discoveredSecrets: [...current.discoveredSecrets],
    dailyAttemptsByDate: { ...current.dailyAttemptsByDate },
    chapters: {
      unlocked: [...current.chapters.unlocked],
      completed: [...current.chapters.completed],
      bestByChapter: { ...current.chapters.bestByChapter },
    },
    stats: { ...current.stats },
    pendingDailySubmissions: [...current.pendingDailySubmissions],
  };

  let isNewBest = false;
  let dailyCounted = false;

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
    const alreadyCountedToday = hasCompletedDailyToday(current, state.seed);
    dailyCounted = !alreadyCountedToday;

    if (!alreadyCountedToday && finished && state.turn > 0) {
      const prev = next.bests.dailyByDate[state.seed] ?? 0;
      if (state.score > prev) {
        next.bests.dailyByDate[state.seed] = state.score;
        next.bestRunReplay.dailyByDate[state.seed] = {
          seed: state.seed,
          moves: state.moves,
          score: state.score,
        };
        isNewBest = state.score > 0;
      } else if (next.bests.dailyByDate[state.seed] === undefined) {
        next.bests.dailyByDate[state.seed] = state.score;
      }
      const prevSig = next.bestSignals.dailyByDate[state.seed] ?? 0;
      if (state.signalsCollected > prevSig) {
        next.bestSignals.dailyByDate[state.seed] = state.signalsCollected;
      }

      next.dailyAttemptsByDate[state.seed] = {
        seed: state.seed,
        score: state.score,
        signals: state.signalsCollected,
        potBanked: state.totalPotBanked,
        readHits: state.readHits,
        readAttempts: state.readAttempts,
        turns: state.turn,
        peakFlow: state.peakFlow,
        grazes: state.grazes,
        moves: state.moves,
        completedAt: new Date().toISOString(),
        submittedOnline: false,
      };

      const today = state.seed;
      if (!next.dailyStreak.history.includes(today)) {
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
  } else if (state.mode === "chapter" && state.chapterId) {
    if (finished && state.status === "won") {
      if (!next.chapters.completed.includes(state.chapterId)) {
        next.chapters.completed.push(state.chapterId);
      }
      const nextChapter = getNextChapterId(state.chapterId);
      if (nextChapter && !next.chapters.unlocked.includes(nextChapter)) {
        next.chapters.unlocked.push(nextChapter);
      }
      const prevCh = next.chapters.bestByChapter[state.chapterId];
      if (!prevCh || state.score > prevCh.score) {
        next.chapters.bestByChapter[state.chapterId] = {
          score: state.score,
          turns: state.turn,
          signals: state.signalsCollected,
        };
        isNewBest = true;
      }
    }
  }

  const singlePot = Math.max(state.maxPotBanked ?? 0, state.lastPotBanked ?? 0);
  if (singlePot > next.stats.bestSinglePotBanked) {
    next.stats.bestSinglePotBanked = singlePot;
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
    next.stats.tutorialCompleted = true;
    next.stats.totalSignals += state.signalsCollected;
    next.stats.totalEchoesCleared += state.echoesCleared;
    next.stats.totalReadsOutsmarted += Math.max(0, state.readAttempts - state.readHits);

    if (state.mode === "echo" && state.turn > 0) {
      next.stats.echoRacesCompleted += 1;
      next.stats.bestEchoTurns = Math.max(next.stats.bestEchoTurns, state.turn);
    }

    if (state.mode !== "zen" && state.turn >= 2 && state.moves.length >= 2) {
      next.lastCompletedRun = {
        seed: state.seed,
        mode: state.mode,
        difficulty: state.difficulty,
        moves: state.moves,
        mutators: state.mutators,
        score: state.score,
        signals: state.signalsCollected,
        turns: state.turn,
      };
    }

    // Evolve the player's Playstyle Brain from every finished non-Zen run (>= 4 turns)
    // and always compute a concrete learned-habit insight when any moves were played.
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
    if (state.mode !== "zen" && state.mode !== "echo" && state.turn >= 4) {
      next.brain = updateBrainFromRun(current.brain, telemetry);
    }
    if (state.turn >= 1) {
      insight = generateRunInsight(telemetry, next.brain);
    }
  }

  const newlyUnlocked: ThemeId[] = [];
  const newlyUnlockedSigils: AvatarGlyph[] = [];
  const newlyUnlockedColors: number[] = [];
  const newSecrets: SecretId[] = [];

  for (const secret of state.secretsTriggered) {
    if (!next.discoveredSecrets.includes(secret)) {
      next.discoveredSecrets.push(secret);
      newSecrets.push(secret);
    }
  }

  const tryUnlockTheme = (id: ThemeId, condition: boolean) => {
    if (condition && !next.unlockedThemes.includes(id)) {
      next.unlockedThemes.push(id);
      newlyUnlocked.push(id);
    }
  };
  const tryUnlockSigil = (id: AvatarGlyph, condition: boolean) => {
    if (condition && !next.unlockedSigils.includes(id)) {
      next.unlockedSigils.push(id);
      newlyUnlockedSigils.push(id);
    }
  };
  const tryUnlockColor = (hue: number, condition: boolean) => {
    if (condition && !next.unlockedColors.includes(hue)) {
      next.unlockedColors.push(hue);
      newlyUnlockedColors.push(hue);
    }
  };

  const dailyDoneCount = Object.keys(next.dailyAttemptsByDate).length;
  const ch1Done = next.chapters.completed.includes("ch1");
  const ch123Done =
    next.chapters.completed.includes("ch1") &&
    next.chapters.completed.includes("ch2") &&
    next.chapters.completed.includes("ch3");
  const bossDone = next.chapters.completed.includes("ch5");

  tryUnlockTheme("matcha", state.signalsCollected >= 5 || next.stats.totalSignals >= 12);
  tryUnlockTheme("dusk", state.peakFlow >= 3 || next.stats.bestFlowEver >= 3);
  tryUnlockTheme(
    "porcelain",
    state.echoesCleared >= 1 ||
      next.stats.totalEchoesCleared >= 1 ||
      dailyDoneCount >= 1 ||
      (state.mode === "daily" && state.turn >= 12),
  );
  tryUnlockTheme("aurora", bossDone);
  tryUnlockTheme("matrix", next.discoveredSecrets.includes("konami"));
  tryUnlockTheme("eclipse", next.discoveredSecrets.includes("stillness"));

  tryUnlockSigil("prism", ch1Done);
  tryUnlockSigil("wave", next.stats.bestEchoTurns >= 15);
  tryUnlockSigil("hex", next.stats.bestSinglePotBanked >= 100);
  tryUnlockSigil("crown", bossDone);

  tryUnlockColor(
    132,
    dailyDoneCount >= 1 || (state.mode === "daily" && finished && state.turn > 0),
  );
  tryUnlockColor(82, next.stats.totalReadsOutsmarted >= 3);
  tryUnlockColor(285, ch123Done);
  tryUnlockColor(28, next.stats.bestSinglePotBanked >= 100);

  saveProgress(next);
  return {
    progress: next,
    newlyUnlocked,
    newlyUnlockedSigils,
    newlyUnlockedColors,
    newSecrets,
    isNewBest,
    dailyCounted,
    insight,
  };
}

function runStorageKey(mode: Mode, difficulty?: Difficulty, chapterId?: ChapterId | null): string {
  if (mode === "flow" && difficulty) {
    return `${ACTIVE_RUN_PREFIX}flow:${difficulty}`;
  }
  if (mode === "chapter" && chapterId) {
    return `${ACTIVE_RUN_PREFIX}chapter:${chapterId}`;
  }
  return `${ACTIVE_RUN_PREFIX}${mode}`;
}

export function saveActiveRun(state: GameState): void {
  const key = runStorageKey(state.mode, state.difficulty, state.chapterId);
  if (state.status !== "playing") {
    clearActiveRun(state.mode, state.difficulty, state.chapterId);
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
    ...(state.chapterId ? { chapterId: state.chapterId } : {}),
    ...(state.echoPhantom
      ? {
          echoMoves: state.echoPhantom.sourceMoves,
          echoIsFallback: state.echoPhantom.isFallback,
        }
      : {}),
    playerBrainSnapshot: state.playerBrainSnapshot,
    rival: state.rival,
    savedAt: Date.now(),
  };
  safeWriteJson(key, payload);
}

export function clearActiveRun(
  mode: Mode,
  difficulty?: Difficulty,
  chapterId?: ChapterId | null,
): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(runStorageKey(mode, difficulty, chapterId));
  } catch {
    // ignore
  }
}

export function loadActiveRun(
  mode: Mode,
  difficulty?: Difficulty,
  chapterId?: ChapterId | null,
): GameState | null {
  const saved = safeReadJson<SavedActiveRun>(runStorageKey(mode, difficulty, chapterId));
  if (!saved || saved.mode !== mode) return null;
  if ((saved.rulesVersion ?? 1) !== RULES_VERSION) {
    clearActiveRun(mode, difficulty, chapterId);
    return null;
  }
  if (mode === "daily" && saved.seed !== dailySeed()) {
    clearActiveRun("daily");
    return null;
  }
  const options = {
    ...(saved.playerBrainSnapshot ? { playerBrain: saved.playerBrainSnapshot } : {}),
    ...(saved.rival ? { rival: saved.rival } : {}),
    ...(saved.chapterId ? { chapterId: saved.chapterId } : {}),
    ...(saved.echoMoves ? { echoMoves: saved.echoMoves } : {}),
    ...(saved.echoIsFallback !== undefined ? { echoIsFallback: saved.echoIsFallback } : {}),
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
    clearActiveRun(mode, difficulty, chapterId);
    return null;
  }
  return {
    ...verified.state,
    rewindsUsed: saved.rewindsUsed,
    rewindsLeft: Math.max(0, verified.state.rewindsLeft - saved.rewindsUsed),
  };
}

function defaultTelemetryStore(): PlaytestTelemetryStore {
  return {
    rulesVersion: RULES_VERSION,
    replayClicks: 0,
    runs: [],
  };
}

export function loadPlaytestTelemetry(): PlaytestTelemetryStore {
  const stored = safeReadJson<Partial<PlaytestTelemetryStore>>(PLAYTEST_TELEMETRY_KEY);
  if (!stored) return defaultTelemetryStore();
  if (typeof stored.rulesVersion === "number" && stored.rulesVersion !== RULES_VERSION) {
    const fresh = defaultTelemetryStore();
    savePlaytestTelemetry(fresh);
    return fresh;
  }

  const runs = Array.isArray(stored.runs)
    ? stored.runs.filter(
        (r): r is PlaytestRunRecord =>
          Boolean(r) &&
          typeof r === "object" &&
          typeof r.score === "number" &&
          typeof r.turns === "number",
      )
    : [];

  return {
    rulesVersion: RULES_VERSION,
    replayClicks:
      typeof stored.replayClicks === "number" && stored.replayClicks >= 0
        ? Math.floor(stored.replayClicks)
        : 0,
    runs: runs.slice(-250),
  };
}

function savePlaytestTelemetry(store: PlaytestTelemetryStore): void {
  safeWriteJson(PLAYTEST_TELEMETRY_KEY, {
    ...store,
    runs: store.runs.slice(-250),
  });
}

export function recordPlaytestRun(
  state: GameState,
  options?: { dailyCounted?: boolean },
): PlaytestTelemetryStore {
  const current = loadPlaytestTelemetry();
  const readAccuracy =
    state.readAttempts > 0 ? Math.round((state.readHits / state.readAttempts) * 1000) / 10 : null;
  const record: PlaytestRunRecord = {
    id: `${Date.now().toString(36)}-${createClientId().slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    rulesVersion: state.rulesVersion,
    mode: state.mode,
    difficulty: state.difficulty,
    seed: state.seed,
    ...(state.mode === "daily" && options?.dailyCounted !== undefined
      ? { dailyCounted: options.dailyCounted }
      : {}),
    ...(state.chapterId ? { chapterId: state.chapterId } : {}),
    score: state.score,
    turns: state.turn,
    gemsBanked: state.signalsCollected,
    potBanked: state.totalPotBanked,
    potLost: state.totalPotLost,
    maxPot: state.maxPot,
    grazes: state.grazes,
    readHits: state.readHits,
    readAttempts: state.readAttempts,
    readAccuracy,
  };
  const next: PlaytestTelemetryStore = {
    rulesVersion: RULES_VERSION,
    replayClicks: current.replayClicks,
    runs: [...current.runs, record].slice(-250),
  };
  savePlaytestTelemetry(next);
  return next;
}

export function incrementPlaytestReplayClicks(): PlaytestTelemetryStore {
  const current = loadPlaytestTelemetry();
  const next: PlaytestTelemetryStore = {
    ...current,
    rulesVersion: RULES_VERSION,
    replayClicks: current.replayClicks + 1,
  };
  savePlaytestTelemetry(next);
  return next;
}

export function clearPlaytestTelemetry(): PlaytestTelemetryStore {
  const fresh = defaultTelemetryStore();
  savePlaytestTelemetry(fresh);
  return fresh;
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

export function summarizePlaytestTelemetry(
  store: PlaytestTelemetryStore,
): PlaytestTelemetrySummary {
  const totalRuns = store.runs.length;
  const scores = store.runs.map((r) => r.score);
  const gems = store.runs.map((r) => r.gemsBanked);
  const totalPotBanked = store.runs.reduce((acc, r) => acc + r.potBanked, 0);
  const totalPotLost = store.runs.reduce((acc, r) => acc + r.potLost, 0);
  const maxPotObserved = store.runs.reduce((acc, r) => Math.max(acc, r.maxPot), 0);
  const totalTurns = store.runs.reduce((acc, r) => acc + r.turns, 0);
  const totalReadAttempts = store.runs.reduce((acc, r) => acc + r.readAttempts, 0);
  const totalReadHits = store.runs.reduce((acc, r) => acc + r.readHits, 0);

  return {
    rulesVersion: store.rulesVersion,
    totalRuns,
    replayClicks: store.replayClicks,
    replayRatePct: totalRuns > 0 ? Math.round((store.replayClicks / totalRuns) * 100) : null,
    medianScore: medianOf(scores),
    medianGemsBanked: medianOf(gems),
    totalPotBanked,
    totalPotLost,
    maxPotObserved,
    potLostToBankedRatio:
      totalPotBanked > 0 ? Math.round((totalPotLost / totalPotBanked) * 100) / 100 : null,
    avgTurns: totalRuns > 0 ? Math.round((totalTurns / totalRuns) * 10) / 10 : 0,
    readAccuracyPct:
      totalReadAttempts > 0 ? Math.round((totalReadHits / totalReadAttempts) * 1000) / 10 : null,
  };
}

export function buildPlaytestTelemetryExport(store: PlaytestTelemetryStore): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      summary: summarizePlaytestTelemetry(store),
      replayClicks: store.replayClicks,
      runs: store.runs,
    },
    null,
    2,
  );
}
