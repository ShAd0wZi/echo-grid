import {
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  type GameState,
  type Mode,
  type Mutators,
} from "./echoGrid";
import { verifyRun } from "./replay";

export type ThemeId = "obsidian" | "paper" | "matcha" | "dusk" | "porcelain";
export type SoundscapeId = "kalimba" | "rhodes" | "marimba" | "synth";

export type ThemeDefinition = {
  id: ThemeId;
  name: string;
  tagline: string;
  unlockHint: string;
  swatches: [string, string, string, string]; // bg, player, echo, signal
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
];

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
  sfxEnabled: boolean;
  ambientEnabled: boolean;
  hapticsEnabled: boolean;
  showDpad: boolean;
  handle: string;
};

export type PlayerProgress = {
  clientId: string;
  bests: {
    flow: number;
    dailyByDate: Record<string, number>;
    lab: number;
  };
  bestSignals: {
    flow: number;
    dailyByDate: Record<string, number>;
  };
  bestRunReplay: {
    flow: { seed: string; moves: string; score: number } | null;
    dailyByDate: Record<string, { seed: string; moves: string; score: number }>;
  };
  dailyStreak: {
    current: number;
    best: number;
    lastPlayedDate: string | null;
    history: string[]; // last 14 played dates
  };
  unlockedThemes: ThemeId[];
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
  mode: Mode;
  seed: string;
  moves: string;
  mutators: Mutators;
  rewindsUsed: number;
  savedAt: number;
};

const PREFS_KEY = "echo-grid:v2:prefs";
const PROGRESS_KEY = "echo-grid:v2:progress";
const ACTIVE_RUN_PREFIX = "echo-grid:v2:active:";

const DEFAULT_PREFS: Preferences = {
  theme: "obsidian",
  soundscape: "kalimba",
  sfxEnabled: true,
  ambientEnabled: false,
  hapticsEnabled: true,
  showDpad: false,
  handle: "",
};

function createClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 16);
  }
  return `echo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function defaultProgress(): PlayerProgress {
  return {
    clientId: createClientId(),
    bests: { flow: 0, dailyByDate: {}, lab: 0 },
    bestSignals: { flow: 0, dailyByDate: {} },
    bestRunReplay: { flow: null, dailyByDate: {} },
    dailyStreak: { current: 0, best: 0, lastPlayedDate: null, history: [] },
    unlockedThemes: ["obsidian", "paper"],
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
    // Storage may be unavailable in private browsing or quota limits.
  }
}

export function loadPreferences(): Preferences {
  const stored = safeReadJson<Partial<Preferences>>(PREFS_KEY);
  // Respect legacy mute key if user never configured v2 prefs
  let legacyMuted = false;
  try {
    if (!stored && typeof localStorage !== "undefined") {
      legacyMuted = localStorage.getItem("echo-grid:muted") === "true";
    }
  } catch {
    // ignore
  }
  return {
    ...DEFAULT_PREFS,
    sfxEnabled: !legacyMuted,
    ...stored,
  };
}

export function savePreferences(prefs: Preferences): void {
  safeWriteJson(PREFS_KEY, prefs);
}

export function loadProgress(): PlayerProgress {
  const base = defaultProgress();
  const stored = safeReadJson<Partial<PlayerProgress>>(PROGRESS_KEY);
  if (!stored) {
    // Migrate legacy v1 endless best if present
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

  return {
    ...base,
    ...stored,
    clientId: stored.clientId || base.clientId,
    bests: {
      flow: stored.bests?.flow ?? 0,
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
  // Trim old daily maps to keep storage sleek (keep last 30 days)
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

function daysBetweenUtc(a: string, b: string): number {
  const msA = Date.parse(`${a}T00:00:00Z`);
  const msB = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(msA) || !Number.isFinite(msB)) return 999;
  return Math.round((msB - msA) / 86_400_000);
}

/**
 * Updates live personal bests, unlocks, and cozy Daily streak (with 1-day Grace Freeze!).
 * Returns the updated progress and any newly unlocked theme IDs.
 */
export function recordRunProgress(
  current: PlayerProgress,
  state: GameState,
  finished: boolean,
): { progress: PlayerProgress; newlyUnlocked: ThemeId[]; isNewBest: boolean } {
  const next: PlayerProgress = {
    ...current,
    bests: {
      ...current.bests,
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
    stats: { ...current.stats },
    pendingDailySubmissions: [...current.pendingDailySubmissions],
  };

  let isNewBest = false;
  if (state.mode === "flow") {
    if (state.score > next.bests.flow) {
      next.bests.flow = state.score;
      next.bestRunReplay.flow = { seed: state.seed, moves: state.moves, score: state.score };
      isNewBest = state.score > 0;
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

    // Update cozy streak (allows 1 missed day Grace Freeze so players never feel punished!)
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
  }

  if (state.peakFlow > next.stats.bestFlowEver) {
    next.stats.bestFlowEver = state.peakFlow;
  }
  if (state.turn >= 10) {
    next.stats.onboardingCompleted = true;
  }
  if (finished) {
    next.stats.runsPlayed += 1;
    next.stats.totalSignals += state.signalsCollected;
    next.stats.totalEchoesCleared += state.echoesCleared;
  }

  // Organic theme unlocks earned purely through play
  const newlyUnlocked: ThemeId[] = [];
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

  saveProgress(next);
  return { progress: next, newlyUnlocked, isNewBest };
}

export function saveActiveRun(state: GameState): void {
  if (state.status !== "playing") {
    clearActiveRun(state.mode);
    return;
  }
  const payload: SavedActiveRun = {
    mode: state.mode,
    seed: state.seed,
    moves: state.moves,
    mutators: state.mutators,
    rewindsUsed: state.rewindsUsed,
    savedAt: Date.now(),
  };
  safeWriteJson(`${ACTIVE_RUN_PREFIX}${state.mode}`, payload);
}

export function clearActiveRun(mode: Mode): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(`${ACTIVE_RUN_PREFIX}${mode}`);
  } catch {
    // ignore
  }
}

export function loadActiveRun(mode: Mode): GameState | null {
  const saved = safeReadJson<SavedActiveRun>(`${ACTIVE_RUN_PREFIX}${mode}`);
  if (!saved || saved.mode !== mode) return null;
  if (mode === "daily" && saved.seed !== dailySeed()) {
    clearActiveRun("daily");
    return null;
  }
  if (!saved.moves) {
    return createGame(saved.seed, mode, saved.mutators);
  }
  const verified = verifyRun(saved.seed, saved.moves, mode, saved.mutators);
  if (!verified.valid || verified.finished) {
    clearActiveRun(mode);
    return null;
  }
  return {
    ...verified.state,
    rewindsUsed: saved.rewindsUsed,
    rewindsLeft: Math.max(0, verified.state.rewindsLeft - saved.rewindsUsed),
  };
}
