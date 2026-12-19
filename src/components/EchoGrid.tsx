import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CircleHelp,
  Download,
  Film,
  Flame,
  Ghost,
  Lock,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import {
  CHAPTERS,
  getChapterById,
  getChapterFromSeed,
  getNextChapterId,
  type ChapterId,
} from "../engine/chapters";
import {
  createGame,
  currentMaxEchoes,
  dailyNumber,
  dailySeed,
  DEFAULT_MUTATORS,
  DIFFICULTY_CONFIGS,
  OVERDRIVE_FLOW,
  phaseName,
  RULES_VERSION,
  step,
  swipeDirection,
  upcomingEchoSpawn,
  type Action,
  type CreateGameOptions,
  type Difficulty,
  type Direction,
  type GameState,
  type Mode,
  type Mutators,
  type Point,
  type StepEvent,
} from "../engine/echoGrid";
import {
  ARCHETYPE_META,
  createDefaultBrain,
  deriveFriendHabitSummary,
  ghostLevelForBrain,
  type AvatarGlyph,
  type RivalProfile,
  type RunInsight,
} from "../engine/playerModel";
import { isStandalonePwa, registerOfflineApp, type InstallPromptEvent } from "../engine/pwa";
import {
  buildReplayTimeline,
  buildShareCard,
  decodeReplayCode,
  encodeReplayCode,
  formatDailyShareCard,
  type ReplayPayload,
} from "../engine/replay";
import {
  playRewindAudio,
  playSecretFanfare,
  playStepAudio,
  playWallBump,
  resetAudioChain,
  setAmbientPad,
  unlockAudio,
} from "../engine/sound";
import {
  applyOnlineProfileToProgress,
  buildLocalSelfAsOnlineProfile,
  clearActiveRun,
  clearPlaytestTelemetry,
  createAuthToken,
  createClientId,
  COLOR_DEFINITIONS,
  generateSyncCode,
  hasCompletedDailyToday,
  incrementPlaytestReplayClicks,
  isAdvancedUnlocked,
  loadActiveRun,
  loadPlaytestTelemetry,
  loadPreferences,
  loadProgress,
  markDailySubmittedOnline,
  markTutorialCompleted,
  recordPlaytestRun,
  recordRunProgress,
  recordSecretDiscovery,
  sanitizeUnlockedTheme,
  saveActiveRun,
  savePreferences,
  saveProgress,
  STARTER_COLORS,
  STARTER_SIGILS,
  THEMES,
  type PlayerProgress,
  type PlaytestTelemetryStore,
  type Preferences,
  type ThemeId,
} from "../engine/storage";
import {
  createTutorialSession,
  getTutorialDangerMap,
  stepTutorial,
  type TutorialSession,
} from "../engine/tutorial";
import type { HunterIntent } from "../engine/ghostAI";
import {
  isSupabaseConfigured,
  normalizeLookupHandle,
  playerToRivalProfile,
  sha256Hex,
  type OnlineAdaptiveEntry,
  type OnlineConnectionStatus,
  type OnlinePlayerProfile,
} from "../engine/supabaseClient";
import {
  getDailyLeaderboard,
  submitDailyRun,
  type DailyEntry,
  type SubmitDailyResult,
} from "../functions/daily";
import {
  getAdaptiveLeaderboard,
  getOnlinePlayers,
  getPlayerByHandle,
  getPlayerChallenges,
  restoreProfileWithCode,
  saveOnlineProfile,
  submitAdaptiveRun,
  submitRivalChallenge,
  syncPlayerBrainOnline,
} from "../functions/online";
import { AvatarSigil } from "./AvatarSigil";
import { BoardStage, type VisualBurst } from "./BoardStage";
import { GuideModal } from "./GuideModal";
import { OnlineHubModal } from "./OnlineHubModal";
import { ProfileModal } from "./ProfileModal";
import { ProfileSetupModal } from "./ProfileSetupModal";
import { RunSummarySheet } from "./RunSummarySheet";
import { StudioDrawer } from "./StudioDrawer";

const KEY_ACTION: Record<string, Action> = {
  ArrowUp: "U",
  ArrowDown: "D",
  ArrowLeft: "L",
  ArrowRight: "R",
  w: "U",
  a: "L",
  s: "D",
  d: "R",
  p: "P",
  W: "U",
  A: "L",
  S: "D",
  D: "R",
  P: "P",
  " ": "P",
};

const HUNTER_INTENT_COPY: Record<HunterIntent, string> = {
  trail: "Following your trail",
  cut: "Cutting off your route",
  predict: "Predicting your next move",
  guard: "Guarding a signal",
  flank: "Flanking your escape",
  surge: "Surging toward you",
};

function getHunterIntentSummary(echoes: GameState["echoes"], turnsUntil: number): string {
  if (echoes.length === 0) {
    if (turnsUntil === 0) return "First hunter arrives now";
    return `First hunter arrives in ${turnsUntil} turn${turnsUntil === 1 ? "" : "s"}`;
  }

  const counts = new Map<HunterIntent, number>();
  for (const echo of echoes) {
    if (echo.intent) counts.set(echo.intent, (counts.get(echo.intent) ?? 0) + 1);
  }

  const intents = [...counts.entries()];
  if (intents.length === 0) return "Hunters closing in";

  const visibleIntents = intents.slice(0, 2).map(([intent, count]) => {
    const label = HUNTER_INTENT_COPY[intent];
    return count > 1 ? `${label} ×${count}` : label;
  });
  const hiddenHunters = intents.slice(2).reduce((total, [, count]) => total + count, 0);
  if (hiddenHunters > 0) visibleIntents.push(`+${hiddenHunters} more`);

  return visibleIntents.join(" · ");
}

const CORE_MODES: readonly { id: Exclude<Mode, "rival">; label: string }[] = [
  { id: "flow", label: "Flow" },
  { id: "daily", label: "Daily" },
  { id: "chapter", label: "Chapters" },
  { id: "echo", label: "Echo" },
];

const ADVANCED_MODES: readonly { id: Exclude<Mode, "rival">; label: string }[] = [
  { id: "zen", label: "Zen" },
  { id: "lab", label: "Lab" },
];

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

const SECRET_HANDLE_REACTIONS: Record<string, string> = {
  echo: "The grid echoes back at you.",
  zen: "Calm mind, crisp rhythm.",
  ghost: "Your past walks beside you.",
  "42": "Answer to the grid, life, and everything.",
};

type GhostRace = {
  handle: string;
  targetScore: number;
  positions: Point[];
  seed: string;
  mode: Mode;
  difficulty: Difficulty;
  mutators: Mutators;
};

type ReplaySession = {
  label: string;
  frames: GameState[];
  index: number;
  playing: boolean;
  sourcePayload: ReplayPayload;
};

function BrandSvg() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" rx="14" fill="var(--surface-elevated)" />
      <path d="M17 28h66M17 43h66M17 58h66M17 73h66" stroke="var(--line)" strokeWidth="3" />
      <path
        d="M27 72V43l24-15v29"
        fill="none"
        stroke="var(--player)"
        strokeWidth="6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle cx="27" cy="72" r="6" fill="var(--player)" />
      <circle cx="51" cy="57" r="6" fill="var(--player)" />
      <circle cx="74" cy="28" r="5" fill="var(--signal)" />
    </svg>
  );
}

function EchoCadenceMeasure({ turnsUntil, interval }: { turnsUntil: number; interval: number }) {
  const litMarks = Math.max(
    0,
    Math.min(4, Math.ceil(((interval - turnsUntil) / Math.max(1, interval)) * 4)),
  );
  return (
    <div
      className={`echo-measure ${turnsUntil <= 2 ? "imminent" : ""}`}
      role="img"
      aria-label={`${turnsUntil} turns until next ghost`}
    >
      {Array.from({ length: 4 }, (_, index) => (
        <span
          key={index}
          className={`measure-mark ${index < litMarks ? "lit" : ""}`}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clearTimeoutRef(ref: { current: number | null }) {
  if (ref.current !== null) {
    window.clearTimeout(ref.current);
    ref.current = null;
  }
}

function clearRafRef(ref: { current: number | null }) {
  if (ref.current !== null) {
    window.cancelAnimationFrame(ref.current);
    ref.current = null;
  }
}

export function EchoGrid({
  initialReplayCode,
  initialRivalHandle,
  initialChallengeMode,
}: {
  initialReplayCode?: string;
  initialRivalHandle?: string;
  initialChallengeMode?: string;
}) {
  const queryClient = useQueryClient();

  const [today, setToday] = useState("2026-12-13");
  const [mode, setMode] = useState<Mode>("flow");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [game, setGame] = useState<GameState>(() =>
    createGame("initial-flow", "flow", undefined, "medium"),
  );
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [prefs, setPrefs] = useState<Preferences>({
    theme: "obsidian",
    soundscape: "kalimba",
    difficulty: "medium",
    sfxEnabled: true,
    ambientEnabled: false,
    hapticsEnabled: true,
    showDpad: false,
    showAdvanced: false,
    handle: "",
  });
  const [progress, setProgress] = useState<PlayerProgress | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<ChapterId>("ch1");

  const [bumpDir, setBumpDir] = useState<Direction | null>(null);
  const [bumpSeq, setBumpSeq] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [hitStop, setHitStop] = useState(false);
  const [scorePop, setScorePop] = useState(false);
  const [potGainPop, setPotGainPop] = useState(false);
  const [potBankAnim, setPotBankAnim] = useState<{ key: number; amount: number } | null>(null);
  const [potLostAnim, setPotLostAnim] = useState<{ key: number; amount: number } | null>(null);
  const [logoPulse, setLogoPulse] = useState(false);
  const [bursts, setBursts] = useState<VisualBurst[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [tutorial, setTutorial] = useState<TutorialSession | null>(null);
  const [postRunSavedHandle, setPostRunSavedHandle] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<PlaytestTelemetryStore>(() => ({
    rulesVersion: RULES_VERSION,
    replayClicks: 0,
    runs: [],
  }));

  // Modals & Drawers
  const [studioTab, setStudioTab] = useState<"themes" | "sound" | "lab" | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [onlineHubTab, setOnlineHubTab] = useState<"rivals" | "global" | "daily" | null>(null);
  const [profileSetupMode, setProfileSetupMode] = useState<"onboarding" | "edit" | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<OnlinePlayerProfile | null>(null);
  const [pendingRivalHandle, setPendingRivalHandle] = useState<string | null>(() =>
    initialRivalHandle ? normalizeLookupHandle(initialRivalHandle) : null,
  );
  const [activeChallengeMode, setActiveChallengeMode] = useState<"rival" | "habit">(() =>
    initialChallengeMode === "habit" ? "habit" : "rival",
  );
  const [rivalSearch, setRivalSearch] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [summaryMeta, setSummaryMeta] = useState<{
    isNewBest: boolean;
    newlyUnlocked: ThemeId[];
    newlyUnlockedSigils?: AvatarGlyph[];
    newlyUnlockedColors?: number[];
    dailyCounted?: boolean;
    secretNotices?: string[];
    insight?: RunInsight | null;
    dailyResult?: SubmitDailyResult;
  }>({ isNewBest: false, newlyUnlocked: [] });

  const [replay, setReplay] = useState<ReplaySession | null>(null);
  const [ghostRace, setGhostRace] = useState<GhostRace | null>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  const gameRef = useRef<GameState>(game);
  const tutorialRef = useRef<TutorialSession | null>(tutorial);
  const undoStackRef = useRef<GameState[]>([]);
  const progressRef = useRef<PlayerProgress | null>(progress);
  const prefsRef = useRef<Preferences>(prefs);
  const activeChapterIdRef = useRef<ChapterId>(activeChapterId);
  const activeChallengeModeRef = useRef<"rival" | "habit">(activeChallengeMode);
  const dragOrigin = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const runCounter = useRef(0);
  const burstIdRef = useRef(1);
  const potFeedbackIdRef = useRef(1);
  const potTimerRef = useRef<number | null>(null);
  const summaryTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hitStopTimerRef = useRef<number | null>(null);
  const burstTimersRef = useRef<Set<number>>(new Set());
  const shakeRafRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const logoPulseRafRef = useRef<number | null>(null);
  const logoPulseTimerRef = useRef<number | null>(null);
  const scorePopRafRef = useRef<number | null>(null);
  const scorePopTimerRef = useRef<number | null>(null);
  const potGainRafRef = useRef<number | null>(null);
  const potGainTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const logoTapsRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const rivalDeepLinkHandledRef = useRef(false);

  const replaceUndoStack = useCallback((nextStack: GameState[]) => {
    undoStackRef.current = nextStack;
    setUndoStack(nextStack);
  }, []);

  const trackReplayClick = useCallback(() => {
    setTelemetry(incrementPlaytestReplayClicks());
  }, []);

  const clearPotFeedback = useCallback(() => {
    clearTimeoutRef(potTimerRef);
    clearRafRef(potGainRafRef);
    clearTimeoutRef(potGainTimerRef);
    setPotGainPop(false);
    setPotBankAnim(null);
    setPotLostAnim(null);
  }, []);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);
  useEffect(() => {
    tutorialRef.current = tutorial;
  }, [tutorial]);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  useEffect(() => {
    activeChapterIdRef.current = activeChapterId;
  }, [activeChapterId]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    clearTimeoutRef(toastTimerRef);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      if (!mountedRef.current) return;
      setToast(null);
    }, 3200);
  }, []);

  const pushBurstsFromEvents = useCallback((events: StepEvent[]) => {
    const allowSecrets = isAdvancedUnlocked(progressRef.current, prefsRef.current);
    const created: VisualBurst[] = [];
    const surgeExtra = events
      .filter((e): e is Extract<StepEvent, { type: "harmony_surge" }> => e.type === "harmony_surge")
      .reduce((sum, e) => sum + e.points, 0);
    const grazeEvents = events.filter(
      (e): e is Extract<StepEvent, { type: "graze" }> => e.type === "graze",
    );

    if (grazeEvents.length > 0) {
      const totalPotDelta = grazeEvents.reduce((sum, e) => sum + e.points, 0) + surgeExtra;
      created.push({
        id: burstIdRef.current++,
        at: grazeEvents[0]!.at,
        kind: surgeExtra > 0 ? "prism" : "graze",
        label: surgeExtra > 0 ? `SURGE POT +${totalPotDelta}` : `POT +${totalPotDelta}`,
      });
    } else if (surgeExtra > 0) {
      const surgeEvt = events.find((e) => e.type === "harmony_surge")!;
      created.push({
        id: burstIdRef.current++,
        at: surgeEvt.at,
        kind: "prism",
        label: `SURGE POT +${surgeExtra}`,
      });
    }

    for (const evt of events) {
      if (evt.type === "signal") {
        const baseLabel =
          evt.kind === "prism"
            ? `PRISM +${evt.points}`
            : evt.overdrive
              ? `OVERDRIVE +${evt.points}`
              : `+${evt.points}`;
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: evt.kind === "prism" ? "prism" : "signal",
          label: evt.potBanked > 0 ? `${baseLabel} · BANK +${evt.potBanked}` : baseLabel,
        });
      } else if (evt.type === "echo_clear" && evt.reason === "prism") {
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: "prism",
          label: `CLEAR +${evt.bonus}`,
        });
      } else if (evt.type === "shield_break") {
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: "shield",
          label: evt.potLost > 0 ? `PHASE · -${evt.potLost} POT` : "PHASE",
        });
      } else if (evt.type === "death" && evt.potLost > 0) {
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: "shield",
          label: `-${evt.potLost} POT`,
        });
      } else if (evt.type === "read_resolved") {
        if (evt.hit) {
          created.push({
            id: burstIdRef.current++,
            at: evt.at,
            kind: "shield",
            label:
              evt.shieldLost > 0
                ? "READ! -1 SHIELD"
                : evt.potLost > 0
                  ? `READ! -${evt.potLost} POT`
                  : "READ!",
          });
        } else {
          created.push({
            id: burstIdRef.current++,
            at: evt.at,
            kind: "signal",
            label:
              evt.bonusPoints > 0
                ? evt.bonusToPot
                  ? `OUTSMARTED! +${evt.bonusPoints} POT`
                  : `OUTSMARTED! +${evt.bonusPoints}`
                : "OUTSMARTED",
          });
        }
      } else if (evt.type === "secret" && allowSecrets) {
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: "secret",
          label: `★ ${evt.title} +${evt.points}`,
        });
      } else if (evt.type === "pulse") {
        created.push({
          id: burstIdRef.current++,
          at: evt.at,
          kind: "pulse",
        });
      }
    }
    if (created.length === 0) return;
    setBursts((prev) => [...prev.slice(-8), ...created]);
    const ids = new Set(created.map((c) => c.id));
    const timerId = window.setTimeout(() => {
      burstTimersRef.current.delete(timerId);
      if (!mountedRef.current) return;
      setBursts((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 760);
    burstTimersRef.current.add(timerId);
  }, []);

  const triggerShake = useCallback(() => {
    clearRafRef(shakeRafRef);
    clearTimeoutRef(shakeTimerRef);
    setShaking(false);
    shakeRafRef.current = window.requestAnimationFrame(() => {
      shakeRafRef.current = null;
      if (!mountedRef.current) return;
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        shakeTimerRef.current = null;
        if (!mountedRef.current) return;
        setShaking(false);
      }, 240);
    });
  }, []);

  const triggerHitStop = useCallback(() => {
    if (prefersReducedMotion()) return;
    clearTimeoutRef(hitStopTimerRef);
    setHitStop(true);
    hitStopTimerRef.current = window.setTimeout(() => {
      hitStopTimerRef.current = null;
      if (!mountedRef.current) return;
      setHitStop(false);
    }, 75);
  }, []);

  const myPlayerId = progress?.profile.playerId ?? undefined;

  // Live Supabase Queries (zero mock data)
  const dailyQuery = useQuery({
    queryKey: ["daily-leaderboard", today, myPlayerId ?? "guest"],
    queryFn: () =>
      getDailyLeaderboard({
        data: { seed: today, ...(myPlayerId ? { playerId: myPlayerId } : {}) },
      }),
    enabled: Boolean(progress),
    staleTime: 45_000,
    retry: 1,
  });

  const playersQuery = useQuery({
    queryKey: ["online-players", rivalSearch, myPlayerId ?? "guest"],
    queryFn: () =>
      getOnlinePlayers({
        data: {
          ...(rivalSearch ? { search: rivalSearch } : {}),
          limit: 40,
          ...(myPlayerId ? { currentPlayerId: myPlayerId } : {}),
        },
      }),
    enabled: Boolean(onlineHubTab === "rivals"),
    staleTime: 25_000,
    retry: 1,
  });

  const adaptiveBoardQuery = useQuery({
    queryKey: ["adaptive-leaderboard", myPlayerId ?? "guest"],
    queryFn: () =>
      getAdaptiveLeaderboard({
        data: {
          limit: 30,
          ...(myPlayerId ? { currentPlayerId: myPlayerId } : {}),
        },
      }),
    enabled: Boolean(onlineHubTab === "global"),
    staleTime: 30_000,
    retry: 1,
  });

  const inspectedPlayerId =
    inspectedProfile && !inspectedProfile.id.startsWith("local-") ? inspectedProfile.id : null;

  const challengesQuery = useQuery({
    queryKey: ["player-challenges", inspectedPlayerId ?? "none"],
    queryFn: () =>
      getPlayerChallenges({
        data: { playerId: inspectedPlayerId!, limit: 15 },
      }),
    enabled: Boolean(inspectedPlayerId),
    staleTime: 25_000,
    retry: 1,
  });

  const startFreshRun = useCallback(
    (
      targetMode: Mode,
      options?: {
        seed?: string;
        mutators?: Mutators;
        difficulty?: Difficulty;
        keepGhost?: boolean;
        rival?: RivalProfile | null;
        chapterId?: ChapterId;
        echoMoves?: string;
      },
    ) => {
      clearTimeoutRef(summaryTimerRef);
      clearTimeoutRef(hitStopTimerRef);
      clearPotFeedback();
      tutorialRef.current = null;
      setTutorial(null);
      setHitStop(false);
      setPostRunSavedHandle(null);
      setShowSummary(false);
      setReplay(null);
      resetAudioChain();
      if (!options?.keepGhost) setGhostRace(null);

      runCounter.current += 1;
      const utcDay = dailySeed();
      setToday(utcDay);

      const resolvedChapterId =
        targetMode === "chapter" ? (options?.chapterId ?? activeChapterIdRef.current) : undefined;
      const chapterDef = resolvedChapterId ? getChapterById(resolvedChapterId) : null;
      if (chapterDef) {
        setActiveChapterId(chapterDef.id);
      }

      const targetDiff =
        targetMode === "rival"
          ? "medium"
          : chapterDef
            ? chapterDef.difficulty
            : (options?.difficulty ?? prefsRef.current.difficulty);
      const seed =
        options?.seed ??
        (chapterDef
          ? chapterDef.seed
          : targetMode === "daily"
            ? utcDay
            : targetMode === "flow"
              ? `flow-${targetDiff}-r${RULES_VERSION}-${Date.now()}-${runCounter.current}`
              : targetMode === "echo"
                ? `echo-r${RULES_VERSION}-${Date.now()}-${runCounter.current}`
                : `${targetMode}-${Date.now()}-${runCounter.current}`);
      const mutators =
        targetMode === "lab"
          ? (options?.mutators ?? progressRef.current?.labMutators ?? DEFAULT_MUTATORS)
          : DEFAULT_MUTATORS;

      const resolvedEchoMoves =
        targetMode === "echo"
          ? (options?.echoMoves ?? progressRef.current?.lastCompletedRun?.moves)
          : undefined;

      const activeRival = options?.rival ?? (targetMode === "rival" ? gameRef.current.rival : null);
      const gameOpts: CreateGameOptions = {
        ...(progressRef.current?.brain ? { playerBrain: progressRef.current.brain } : {}),
        ...(activeRival ? { rival: activeRival } : {}),
        ...(chapterDef ? { chapterId: chapterDef.id } : {}),
        ...(targetMode === "echo"
          ? resolvedEchoMoves
            ? { echoMoves: resolvedEchoMoves, echoIsFallback: false }
            : { echoIsFallback: true }
          : {}),
      };

      const fresh = createGame(seed, targetMode, mutators, targetDiff, gameOpts);
      setMode(targetMode);
      setDifficulty(fresh.difficulty);
      gameRef.current = fresh;
      setGame(fresh);
      replaceUndoStack([]);
      for (const timerId of burstTimersRef.current) {
        window.clearTimeout(timerId);
      }
      burstTimersRef.current.clear();
      setBursts([]);
      saveActiveRun(fresh);
    },
    [clearPotFeedback, replaceUndoStack],
  );

  const startTutorial = useCallback(() => {
    clearTimeoutRef(summaryTimerRef);
    clearTimeoutRef(hitStopTimerRef);
    clearPotFeedback();
    setHitStop(false);
    setShowSummary(false);
    setReplay(null);
    setGhostRace(null);
    setProfileSetupMode(null);
    setShowGuide(false);
    setStudioTab(null);
    setOnlineHubTab(null);
    setInspectedProfile(null);
    replaceUndoStack([]);
    resetAudioChain();
    for (const timerId of burstTimersRef.current) {
      window.clearTimeout(timerId);
    }
    burstTimersRef.current.clear();
    setBursts([]);
    const tut = createTutorialSession(0);
    tutorialRef.current = tut;
    setTutorial(tut);
    setMode("flow");
  }, [clearPotFeedback, replaceUndoStack]);

  const skipTutorial = useCallback(() => {
    if (progressRef.current) {
      const updated = markTutorialCompleted(progressRef.current);
      progressRef.current = updated;
      setProgress(updated);
    }
    startFreshRun("flow", { difficulty: prefsRef.current.difficulty });
  }, [startFreshRun]);

  const startRivalChallenge = useCallback(
    (target: OnlinePlayerProfile, challengeMode: "rival" | "habit" = "rival") => {
      activeChallengeModeRef.current = challengeMode;
      setActiveChallengeMode(challengeMode);
      const rivalProfile = playerToRivalProfile(target);
      startFreshRun("rival", {
        rival: rivalProfile,
        difficulty: "medium",
      });
      const habitSummary = deriveFriendHabitSummary(rivalProfile.brain);
      const archName = ARCHETYPE_META[rivalProfile.archetype]?.name ?? "Living Ghost";
      showToast(
        challengeMode === "habit"
          ? `Habit Duel vs @${rivalProfile.handle} · ${habitSummary} · Target ${rivalProfile.targetScore} pts`
          : `Facing @${rivalProfile.handle}'s Ghost (${archName}) · Target ${rivalProfile.targetScore} pts`,
      );
    },
    [startFreshRun, showToast],
  );

  // Sync local profile up to Supabase when configured
  const syncProfileToSupabase = useCallback(
    async (
      currentProgress: PlayerProgress,
      draft: { handle: string; avatarGlyph: AvatarGlyph; avatarHue: number; bio: string },
      options?: { requireLiveSync?: boolean },
    ): Promise<{
      ok: boolean;
      status: OnlineConnectionStatus;
      error?: string;
      updatedProgress?: PlayerProgress;
    }> => {
      const tokenHash = await sha256Hex(currentProgress.profile.authToken);
      const syncCodeHash = await sha256Hex(currentProgress.profile.syncCode);
      const { level } = ghostLevelForBrain(currentProgress.brain);

      const safeDraftGlyph = currentProgress.unlockedSigils.includes(draft.avatarGlyph)
        ? draft.avatarGlyph
        : (currentProgress.unlockedSigils[0] ?? STARTER_SIGILS[0] ?? "diamond");
      const safeDraftHue = currentProgress.unlockedColors.includes(draft.avatarHue)
        ? draft.avatarHue
        : (currentProgress.unlockedColors[0] ?? STARTER_COLORS[0] ?? 184);

      const res = await saveOnlineProfile({
        data: {
          clientId: currentProgress.clientId,
          tokenHash,
          handle: draft.handle,
          avatarGlyph: safeDraftGlyph,
          avatarHue: safeDraftHue,
          bio: draft.bio,
          syncCodeHash,
          brain: currentProgress.brain,
          archetype: currentProgress.brain.archetype,
          ghostLevel: level,
        },
      });

      if (res.status === "live" && !res.ok) {
        return {
          ok: false,
          status: "live",
          error: res.error ?? "Could not save online profile.",
        };
      }

      if (res.ok && res.profile) {
        const synced = applyOnlineProfileToProgress(currentProgress, res.profile);
        setProgress(synced);
        setPrefs((prev) => {
          const next = { ...prev, handle: synced.profile.handle };
          savePreferences(next);
          return next;
        });
        void queryClient.invalidateQueries({ queryKey: ["online-players"] });
        return { ok: true, status: "live", updatedProgress: synced };
      }

      const wasOnlineProfile = Boolean(
        currentProgress.profile.playerId || currentProgress.profile.onlineSynced,
      );
      if (
        options?.requireLiveSync &&
        (res.status === "offline" || wasOnlineProfile || isSupabaseConfigured())
      ) {
        return {
          ok: false,
          status: res.status,
          error:
            "Offline: couldn't reach server to rotate Sync Code. Your previous code remains active.",
        };
      }

      // Supabase unconfigured or offline (non-rotation): save cleanly locally and mark pending sync
      const localOnly: PlayerProgress = {
        ...currentProgress,
        profile: {
          ...currentProgress.profile,
          handle: draft.handle,
          avatarGlyph: safeDraftGlyph,
          avatarHue: safeDraftHue,
          bio: draft.bio,
          created: true,
          guestSkipped: false,
          onlineSynced: false,
        },
      };
      saveProgress(localOnly);
      setProgress(localOnly);
      setPrefs((prev) => {
        const next = { ...prev, handle: draft.handle };
        savePreferences(next);
        return next;
      });
      return { ok: true, status: res.status, updatedProgress: localOnly };
    },
    [queryClient],
  );

  const launchPendingRivalIfAny = useCallback(
    async (
      rivalHandle: string | null,
      activeProgress: PlayerProgress,
      challengeMode: "rival" | "habit" = activeChallengeModeRef.current,
    ) => {
      if (!rivalHandle) return;
      setPendingRivalHandle(null);
      try {
        const res = await getPlayerByHandle({
          data: {
            handle: rivalHandle,
            ...(activeProgress.profile.playerId
              ? { currentPlayerId: activeProgress.profile.playerId }
              : {}),
          },
        });
        if (res.player) {
          startRivalChallenge(res.player, challengeMode);
        } else {
          showToast(
            res.status === "live"
              ? `Could not find @${rivalHandle} online yet.`
              : `Connect Supabase to load @${rivalHandle}'s live Ghost.`,
          );
        }
      } catch {
        showToast(`Could not load @${rivalHandle}'s Ghost right now.`);
      }
    },
    [showToast, startRivalChallenge],
  );

  // Initial hydration, onboarding trigger, & deep-link handling (?r=... and ?rival=...)
  useEffect(() => {
    const utcDay = dailySeed();
    setToday(utcDay);

    const loadedPrefs = loadPreferences();
    const loadedProgress = loadProgress();
    const safeTheme = sanitizeUnlockedTheme(loadedPrefs.theme, loadedProgress.unlockedThemes);
    const effectivePrefs =
      safeTheme === loadedPrefs.theme ? loadedPrefs : { ...loadedPrefs, theme: safeTheme };
    if (safeTheme !== loadedPrefs.theme) {
      savePreferences(effectivePrefs);
    }
    setPrefs(effectivePrefs);
    setDifficulty(effectivePrefs.difficulty);
    setProgress(loadedProgress);
    setTelemetry(loadPlaytestTelemetry());
    const nextIncompleteChapter =
      loadedProgress.chapters.unlocked.find(
        (id) => !loadedProgress.chapters.completed.includes(id),
      ) ??
      loadedProgress.chapters.unlocked.at(-1) ??
      "ch1";
    setActiveChapterId(nextIncompleteChapter);

    const params = new URLSearchParams(window.location.search);
    const code = initialReplayCode ?? params.get("r");
    const rivalParam = initialRivalHandle ?? params.get("rival");
    const challengeParam = initialChallengeMode ?? params.get("challenge");
    const resolvedChallengeMode: "rival" | "habit" = challengeParam === "habit" ? "habit" : "rival";
    if (rivalParam) {
      activeChallengeModeRef.current = resolvedChallengeMode;
      setActiveChallengeMode(resolvedChallengeMode);
    }
    const decoded = code ? decodeReplayCode(code) : null;

    const validRivalHandle = rivalParam ? normalizeLookupHandle(rivalParam) : null;
    if (rivalParam) {
      if (validRivalHandle) {
        setPendingRivalHandle(validRivalHandle);
      } else {
        setPendingRivalHandle(null);
        showToast("Invalid rival link handle.");
      }
    }

    if (decoded && decoded.rulesVersion !== RULES_VERSION) {
      showToast(
        `Replay link uses rules v${decoded.rulesVersion} (current: v${RULES_VERSION}) and cannot be replayed.`,
      );
    }

    if (decoded && decoded.rulesVersion === RULES_VERSION) {
      const replayOpts: CreateGameOptions = {
        ...(decoded.options ?? {}),
        ...(decoded.echoMoves ? { echoMoves: decoded.echoMoves, echoIsFallback: false } : {}),
      };
      if (decoded.mode === "chapter") {
        const ch = decoded.options?.chapterId ?? getChapterFromSeed(decoded.seed)?.id;
        if (ch) {
          replayOpts.chapterId = ch;
          setActiveChapterId(ch);
        }
      }
      const timeline = buildReplayTimeline(
        decoded.seed,
        decoded.moves,
        decoded.mode,
        decoded.mutators,
        decoded.difficulty,
        replayOpts,
      );
      const finalFrame = timeline.at(-1);
      if (finalFrame) {
        tutorialRef.current = null;
        setTutorial(null);
        setMode(decoded.mode);
        setDifficulty(decoded.difficulty);
        setGame(
          createGame(decoded.seed, decoded.mode, decoded.mutators, decoded.difficulty, replayOpts),
        );
        setGhostRace({
          handle: decoded.handle ?? "Friend",
          targetScore: finalFrame.score,
          positions: timeline.map((f) => f.player),
          seed: decoded.seed,
          mode: decoded.mode,
          difficulty: decoded.difficulty,
          mutators: decoded.mutators,
        });
        setReplay({
          label: `${decoded.handle ?? "Shared"} · ${finalFrame.score} pts`,
          frames: timeline,
          index: 0,
          playing: true,
          sourcePayload: decoded,
        });
      }
    } else if (validRivalHandle && !rivalDeepLinkHandledRef.current) {
      rivalDeepLinkHandledRef.current = true;
      void launchPendingRivalIfAny(validRivalHandle, loadedProgress, resolvedChallengeMode);
    } else {
      const resumed = loadActiveRun("flow", loadedPrefs.difficulty);
      if (resumed) {
        tutorialRef.current = null;
        setTutorial(null);
        setGame(resumed);
      } else if (!loadedProgress.stats.tutorialCompleted && loadedProgress.stats.runsPlayed === 0) {
        const tut = createTutorialSession(0);
        tutorialRef.current = tut;
        setTutorial(tut);
      } else {
        tutorialRef.current = null;
        setTutorial(null);
        setGame(
          createGame(
            `flow-${loadedPrefs.difficulty}-r${RULES_VERSION}-${Date.now()}`,
            "flow",
            undefined,
            loadedPrefs.difficulty,
            {
              playerBrain: loadedProgress.brain,
            },
          ),
        );
      }
    }

    // Background sync if user created a profile locally earlier and Supabase is now available
    if (loadedProgress.profile.created && !loadedProgress.profile.onlineSynced) {
      void syncProfileToSupabase(loadedProgress, {
        handle: loadedProgress.profile.handle,
        avatarGlyph: loadedProgress.profile.avatarGlyph,
        avatarHue: loadedProgress.profile.avatarHue,
        bio: loadedProgress.profile.bio,
      });
    }

    void registerOfflineApp();

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      if (!isStandalonePwa()) {
        setInstallPrompt(event as InstallPromptEvent);
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, [
    initialChallengeMode,
    initialReplayCode,
    initialRivalHandle,
    launchPendingRivalIfAny,
    showToast,
    syncProfileToSupabase,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    const burstTimers = burstTimersRef.current;
    return () => {
      mountedRef.current = false;
      clearTimeoutRef(potTimerRef);
      clearTimeoutRef(summaryTimerRef);
      clearTimeoutRef(toastTimerRef);
      clearTimeoutRef(hitStopTimerRef);
      for (const timerId of burstTimers) {
        window.clearTimeout(timerId);
      }
      burstTimers.clear();
      clearRafRef(shakeRafRef);
      clearTimeoutRef(shakeTimerRef);
      clearRafRef(logoPulseRafRef);
      clearTimeoutRef(logoPulseTimerRef);
      clearRafRef(scorePopRafRef);
      clearTimeoutRef(scorePopTimerRef);
      clearRafRef(potGainRafRef);
      clearTimeoutRef(potGainTimerRef);
    };
  }, []);

  useEffect(() => {
    const effectiveTheme = progress
      ? sanitizeUnlockedTheme(prefs.theme, progress.unlockedThemes)
      : prefs.theme === "paper"
        ? "paper"
        : "obsidian";
    document.documentElement.dataset["theme"] = effectiveTheme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      const colors: Record<ThemeId, string> = {
        obsidian: "#0b0f17",
        paper: "#f5f1e8",
        matcha: "#edf1e7",
        dusk: "#1c172b",
        porcelain: "#eff2f6",
        aurora: "#0c111d",
        matrix: "#06110a",
        eclipse: "#0a0908",
      };
      themeMeta.setAttribute("content", colors[effectiveTheme]);
    }
  }, [prefs.theme, progress]);

  useEffect(() => {
    setAmbientPad(prefs.ambientEnabled && prefs.sfxEnabled);
  }, [prefs.ambientEnabled, prefs.sfxEnabled]);

  useEffect(() => {
    if (!replay || !replay.playing) return;
    if (replay.index >= replay.frames.length - 1) {
      setReplay((prev) => (prev ? { ...prev, playing: false } : null));
      return;
    }
    const id = window.setTimeout(() => {
      setReplay((prev) => {
        if (!prev || !prev.playing) return prev;
        const nextIdx = Math.min(prev.frames.length - 1, prev.index + 1);
        const frame = prev.frames[nextIdx];
        if (frame && frame.lastEvents.length > 0) {
          playStepAudio(frame.lastEvents, {
            enabled: prefsRef.current.sfxEnabled,
            hapticsEnabled: false,
            soundscape: prefsRef.current.soundscape,
            gridSize: frame.mutators.gridSize,
          });
        }
        return { ...prev, index: nextIdx };
      });
    }, 185);
    return () => window.clearTimeout(id);
  }, [replay]);

  const updatePrefs = useCallback(
    (patch: Partial<Preferences>) => {
      setPrefs((prev) => {
        const safeTheme =
          patch.theme !== undefined && progressRef.current
            ? sanitizeUnlockedTheme(patch.theme, progressRef.current.unlockedThemes)
            : patch.theme;
        const next = {
          ...prev,
          ...patch,
          ...(safeTheme !== undefined ? { theme: safeTheme } : {}),
        };
        savePreferences(next);
        return next;
      });
      if (patch.handle) {
        const reaction = SECRET_HANDLE_REACTIONS[patch.handle.toLowerCase()];
        if (reaction) showToast(`★ ${reaction}`);
      }
    },
    [showToast],
  );

  // Easter Egg #5: Tap top-left ECHO emblem 7 times
  const handleBrandTap = useCallback(() => {
    unlockAudio();
    const now = Date.now();
    const prev = logoTapsRef.current;
    const count = now - prev.lastAt < 2200 ? prev.count + 1 : 1;
    logoTapsRef.current = { count, lastAt: now };

    clearRafRef(logoPulseRafRef);
    clearTimeoutRef(logoPulseTimerRef);
    setLogoPulse(false);
    logoPulseRafRef.current = window.requestAnimationFrame(() => {
      logoPulseRafRef.current = null;
      if (!mountedRef.current) return;
      setLogoPulse(true);
      logoPulseTimerRef.current = window.setTimeout(() => {
        logoPulseTimerRef.current = null;
        if (!mountedRef.current) return;
        setLogoPulse(false);
      }, 280);
    });

    if (count === 7) {
      logoTapsRef.current = { count: 0, lastAt: 0 };
      if (!isAdvancedUnlocked(progressRef.current, prefsRef.current)) {
        showToast("Keep playing — advanced secrets unlock after Run 3.");
        return;
      }
      playSecretFanfare(prefsRef.current.soundscape, prefsRef.current.sfxEnabled);
      if (progressRef.current) {
        const { progress: updated } = recordSecretDiscovery(progressRef.current, "echo_whisper");
        setProgress(updated);
      }
      showToast("★ Echoes remember everything — Secrets log unlocked in Studio!");
    }
  }, [showToast]);

  const switchMode = useCallback(
    (nextMode: Exclude<Mode, "rival">) => {
      if (nextMode === mode && !replay && !tutorialRef.current) {
        if (nextMode === "lab") setStudioTab("lab");
        return;
      }
      if (tutorialRef.current && progressRef.current) {
        const updated = markTutorialCompleted(progressRef.current);
        progressRef.current = updated;
        setProgress(updated);
      }
      clearTimeoutRef(summaryTimerRef);
      clearTimeoutRef(hitStopTimerRef);
      clearPotFeedback();
      tutorialRef.current = null;
      setTutorial(null);
      setHitStop(false);
      setShowSummary(false);
      setReplay(null);
      setGhostRace(null);
      setMode(nextMode);

      const lookupDiff = nextMode === "flow" ? prefsRef.current.difficulty : undefined;
      const lookupChapter = nextMode === "chapter" ? activeChapterIdRef.current : undefined;
      const resumed = loadActiveRun(nextMode, lookupDiff, lookupChapter);
      if (resumed) {
        setDifficulty(resumed.difficulty);
        gameRef.current = resumed;
        setGame(resumed);
        replaceUndoStack([]);
      } else {
        startFreshRun(nextMode, {
          difficulty: prefsRef.current.difficulty,
          ...(nextMode === "chapter" ? { chapterId: activeChapterIdRef.current } : {}),
        });
      }

      if (nextMode === "daily" && hasCompletedDailyToday(progressRef.current, dailySeed())) {
        showToast("Daily Attempt Complete · Practice Mode");
      } else if (nextMode === "echo" && !resumed) {
        const lastRun = progressRef.current?.lastCompletedRun;
        showToast(
          lastRun
            ? `Racing your last run (${lastRun.turns}t trail) — dodge your past self!`
            : "Racing seeded Echo phantom — finish a run to race your own path!",
        );
      }
    },
    [clearPotFeedback, mode, replaceUndoStack, replay, showToast, startFreshRun],
  );

  const switchChapter = useCallback(
    (chapterId: ChapterId) => {
      if (progressRef.current && !progressRef.current.chapters.unlocked.includes(chapterId)) {
        showToast("Clear the previous chapter first to unlock this stage.");
        return;
      }
      if (tutorialRef.current && progressRef.current) {
        const updated = markTutorialCompleted(progressRef.current);
        progressRef.current = updated;
        setProgress(updated);
      }
      clearTimeoutRef(summaryTimerRef);
      clearTimeoutRef(hitStopTimerRef);
      clearPotFeedback();
      tutorialRef.current = null;
      setTutorial(null);
      setHitStop(false);
      setShowSummary(false);
      setReplay(null);
      setGhostRace(null);
      setMode("chapter");
      setActiveChapterId(chapterId);

      const resumed = loadActiveRun("chapter", undefined, chapterId);
      if (resumed) {
        setDifficulty(resumed.difficulty);
        gameRef.current = resumed;
        setGame(resumed);
        replaceUndoStack([]);
      } else {
        startFreshRun("chapter", { chapterId });
      }
    },
    [clearPotFeedback, replaceUndoStack, showToast, startFreshRun],
  );

  const switchDifficulty = useCallback(
    (nextDiff: Difficulty) => {
      updatePrefs({ difficulty: nextDiff });
      setDifficulty(nextDiff);
      if (mode !== "flow" && !tutorialRef.current) return;

      if (tutorialRef.current && progressRef.current) {
        const updated = markTutorialCompleted(progressRef.current);
        progressRef.current = updated;
        setProgress(updated);
      }
      clearTimeoutRef(summaryTimerRef);
      clearTimeoutRef(hitStopTimerRef);
      clearPotFeedback();
      tutorialRef.current = null;
      setTutorial(null);
      setHitStop(false);
      setShowSummary(false);
      setReplay(null);
      setGhostRace(null);

      const resumed = loadActiveRun("flow", nextDiff);
      if (resumed) {
        gameRef.current = resumed;
        setGame(resumed);
        replaceUndoStack([]);
      } else {
        startFreshRun("flow", { difficulty: nextDiff });
      }
    },
    [clearPotFeedback, mode, replaceUndoStack, startFreshRun, updatePrefs],
  );

  // Sync finished run + evolved Playstyle Brain to Supabase
  const syncFinishedRunOnline = useCallback(
    async (finishedGame: GameState, updatedProgress: PlayerProgress, dailyCounted = true) => {
      if (!updatedProgress.profile.created || finishedGame.turn === 0) return;

      try {
        let activeProgress = updatedProgress;
        if (!activeProgress.profile.playerId) {
          const ensured = await syncProfileToSupabase(activeProgress, {
            handle: activeProgress.profile.handle,
            avatarGlyph: activeProgress.profile.avatarGlyph,
            avatarHue: activeProgress.profile.avatarHue,
            bio: activeProgress.profile.bio,
          });
          if (ensured.updatedProgress) {
            activeProgress = ensured.updatedProgress;
          }
        }

        const tokenHash = await sha256Hex(activeProgress.profile.authToken);
        const { level } = ghostLevelForBrain(activeProgress.brain);

        // 1. Always push evolved Playstyle Brain so friends fight your latest habits
        await syncPlayerBrainOnline({
          data: {
            clientId: activeProgress.clientId,
            tokenHash,
            brain: activeProgress.brain,
            ghostLevel: level,
            runsCount: Math.max(activeProgress.stats.runsPlayed, activeProgress.brain.runsAnalyzed),
          },
        });

        // 2. Submit mode-specific verified leaderboard / rival record
        const alreadySubmittedToday = Boolean(
          activeProgress.dailyAttemptsByDate[finishedGame.seed]?.submittedOnline,
        );
        if (finishedGame.mode === "daily" && dailyCounted && !alreadySubmittedToday) {
          const res = await submitDailyRun({
            data: {
              seed: finishedGame.seed,
              moves: finishedGame.moves,
              handle: activeProgress.profile.handle,
              clientId: activeProgress.clientId,
              tokenHash,
              claimedScore: finishedGame.score,
              claimedSignals: finishedGame.signalsCollected,
              claimedTurns: finishedGame.turn,
              claimedPeakFlow: finishedGame.peakFlow,
              ...(activeProgress.profile.playerId
                ? { playerId: activeProgress.profile.playerId }
                : {}),
            },
          });
          if (res.accepted) {
            const marked = markDailySubmittedOnline(activeProgress, finishedGame.seed);
            setProgress(marked);
            setSummaryMeta((prev) => ({ ...prev, dailyResult: res }));
            void queryClient.invalidateQueries({ queryKey: ["daily-leaderboard"] });
          } else if (res.reason?.includes("already recorded")) {
            const marked = markDailySubmittedOnline(activeProgress, finishedGame.seed);
            setProgress(marked);
          }
        } else if (finishedGame.mode === "flow") {
          const res = await submitAdaptiveRun({
            data: {
              clientId: activeProgress.clientId,
              tokenHash,
              seed: finishedGame.seed,
              moves: finishedGame.moves,
              difficulty: finishedGame.difficulty,
              brainSnapshot: finishedGame.playerBrainSnapshot,
              claimedScore: finishedGame.score,
              claimedSignals: finishedGame.signalsCollected,
              claimedTurns: finishedGame.turn,
              claimedPeakFlow: finishedGame.peakFlow,
            },
          });
          if (res.accepted) {
            void queryClient.invalidateQueries({ queryKey: ["adaptive-leaderboard"] });
            void queryClient.invalidateQueries({ queryKey: ["online-players"] });
          }
        } else if (
          finishedGame.mode === "rival" &&
          finishedGame.rival &&
          !finishedGame.rival.playerId.startsWith("local-")
        ) {
          const res = await submitRivalChallenge({
            data: {
              clientId: activeProgress.clientId,
              tokenHash,
              defenderId: finishedGame.rival.playerId,
              seed: finishedGame.seed,
              moves: finishedGame.moves,
              playerBrainSnapshot: finishedGame.playerBrainSnapshot,
              rival: finishedGame.rival,
              challengeMode: activeChallengeModeRef.current,
              claimedTargetScore: finishedGame.rival.targetScore,
              claimedScore: finishedGame.score,
              claimedSignals: finishedGame.signalsCollected,
              claimedTurns: finishedGame.turn,
              claimedWon: finishedGame.score >= finishedGame.rival.targetScore,
            },
          });
          if (res.accepted) {
            void queryClient.invalidateQueries({ queryKey: ["online-players"] });
            void queryClient.invalidateQueries({ queryKey: ["player-challenges"] });
          }
        }
      } catch {
        // Offline or Supabase unconfigured — local progress is already safely saved
      }
    },
    [queryClient, syncProfileToSupabase],
  );

  const anyModalOpen = Boolean(
    studioTab ||
    showGuide ||
    onlineHubTab ||
    profileSetupMode ||
    inspectedProfile ||
    showSummary ||
    replay,
  );

  const performAction = useCallback(
    (action: Action) => {
      if (anyModalOpen) return;
      unlockAudio();

      const activeTutorial = tutorialRef.current;
      if (activeTutorial) {
        const nextTutorial = stepTutorial(activeTutorial, action);
        if (nextTutorial === activeTutorial) {
          if (action !== "P") {
            setBumpDir(action);
            setBumpSeq((n) => n + 1);
            playWallBump(
              {
                enabled: prefsRef.current.sfxEnabled,
                hapticsEnabled: prefsRef.current.hapticsEnabled,
                soundscape: prefsRef.current.soundscape,
                gridSize: activeTutorial.game.mutators.gridSize,
              },
              activeTutorial.game.player,
            );
          }
          return;
        }

        playStepAudio(nextTutorial.lastEvents, {
          enabled: prefsRef.current.sfxEnabled,
          hapticsEnabled: prefsRef.current.hapticsEnabled,
          soundscape: prefsRef.current.soundscape,
          gridSize: nextTutorial.game.mutators.gridSize,
        });
        pushBurstsFromEvents(nextTutorial.lastEvents);

        if (nextTutorial.lastEvents.some((e) => e.type === "graze")) {
          triggerHitStop();
        }
        if (nextTutorial.lastEvents.some((e) => e.type === "death" || e.type === "shield_break")) {
          triggerShake();
        }

        if (nextTutorial.finished) {
          if (progressRef.current) {
            const updated = markTutorialCompleted(progressRef.current);
            progressRef.current = updated;
            setProgress(updated);
          }
          startFreshRun("flow", { difficulty: prefsRef.current.difficulty });
          showToast("Tutorial complete — Run 1 live!");
          return;
        }

        if (nextTutorial.stepIndex > activeTutorial.stepIndex) {
          showToast(
            `Lesson ${activeTutorial.definition.stepNumber}/3 clear — ${nextTutorial.definition.title}!`,
          );
        }
        tutorialRef.current = nextTutorial;
        setTutorial(nextTutorial);
        return;
      }

      const current = gameRef.current;
      if (current.status !== "playing") return;

      const next = step(current, action);
      if (next === current) {
        if (action !== "P") {
          setBumpDir(action);
          setBumpSeq((n) => n + 1);
          playWallBump(
            {
              enabled: prefsRef.current.sfxEnabled,
              hapticsEnabled: prefsRef.current.hapticsEnabled,
              soundscape: prefsRef.current.soundscape,
              gridSize: current.mutators.gridSize,
            },
            current.player,
          );
        }
        return;
      }

      // Clear rewind history across Read reveal boundaries so players cannot peek at
      // pendingReadGuess on an active Read turn and rewind to farm Outsmart bonuses.
      const resolvedRead =
        next.readState === "resolved" ||
        current.readState === "active" ||
        next.lastEvents.some((e) => e.type === "read_resolved");
      if (resolvedRead) {
        replaceUndoStack([]);
      } else {
        replaceUndoStack([...undoStackRef.current.slice(-15), current]);
      }
      gameRef.current = next;
      setGame(next);
      saveActiveRun(next);

      playStepAudio(next.lastEvents, {
        enabled: prefsRef.current.sfxEnabled,
        hapticsEnabled: prefsRef.current.hapticsEnabled,
        soundscape: prefsRef.current.soundscape,
        gridSize: next.mutators.gridSize,
      });
      pushBurstsFromEvents(next.lastEvents);

      if (next.lastEvents.some((e) => e.type === "graze")) {
        triggerHitStop();
      }

      if (next.score > current.score) {
        clearRafRef(scorePopRafRef);
        clearTimeoutRef(scorePopTimerRef);
        setScorePop(false);
        scorePopRafRef.current = window.requestAnimationFrame(() => {
          scorePopRafRef.current = null;
          if (!mountedRef.current) return;
          setScorePop(true);
          scorePopTimerRef.current = window.setTimeout(() => {
            scorePopTimerRef.current = null;
            if (!mountedRef.current) return;
            setScorePop(false);
          }, 230);
        });
      }

      if (next.nearMissPot > current.nearMissPot) {
        clearRafRef(potGainRafRef);
        clearTimeoutRef(potGainTimerRef);
        setPotGainPop(false);
        potGainRafRef.current = window.requestAnimationFrame(() => {
          potGainRafRef.current = null;
          if (!mountedRef.current) return;
          setPotGainPop(true);
          potGainTimerRef.current = window.setTimeout(() => {
            potGainTimerRef.current = null;
            if (!mountedRef.current) return;
            setPotGainPop(false);
          }, 240);
        });
      }

      if (next.lastPotBanked > 0) {
        clearTimeoutRef(potTimerRef);
        setPotLostAnim(null);
        setPotBankAnim({ key: potFeedbackIdRef.current++, amount: next.lastPotBanked });
        potTimerRef.current = window.setTimeout(() => {
          potTimerRef.current = null;
          if (!mountedRef.current) return;
          setPotBankAnim(null);
        }, 820);
      } else if (next.lastPotLost > 0) {
        clearTimeoutRef(potTimerRef);
        setPotBankAnim(null);
        setPotLostAnim({ key: potFeedbackIdRef.current++, amount: next.lastPotLost });
        potTimerRef.current = window.setTimeout(() => {
          potTimerRef.current = null;
          if (!mountedRef.current) return;
          setPotLostAnim(null);
        }, 860);
      }

      const shieldBroken = next.lastEvents.some(
        (e) => e.type === "shield_break" || (e.type === "read_resolved" && e.hit),
      );
      if (shieldBroken || next.status === "dead") {
        triggerShake();
      }

      const phaseEvt = next.lastEvents.find((e) => e.type === "phase_shift");
      const rivalEvt = next.lastEvents.find((e) => e.type === "rival_cracked");
      const secretEvt = next.lastEvents.find((e) => e.type === "secret");
      const finished = next.status !== "playing";

      if (rivalEvt && rivalEvt.type === "rival_cracked") {
        playSecretFanfare(prefsRef.current.soundscape, prefsRef.current.sfxEnabled);
        showToast(
          `★ Cracked @${rivalEvt.handle}'s Ghost (${rivalEvt.targetScore} pts)! Keep pushing!`,
        );
      }

      if (progressRef.current) {
        const allowSecretsBeforeRun = isAdvancedUnlocked(progressRef.current, prefsRef.current);
        const {
          progress: updated,
          newlyUnlocked,
          newlyUnlockedSigils,
          newlyUnlockedColors,
          isNewBest,
          dailyCounted,
          insight,
        } = recordRunProgress(progressRef.current, next, finished);
        setProgress(updated);

        if (finished) {
          setTelemetry(
            recordPlaytestRun(next, next.mode === "daily" ? { dailyCounted } : undefined),
          );
        }

        const allowSecretsNow = isAdvancedUnlocked(updated, prefsRef.current);
        const visibleNewlyUnlocked = newlyUnlocked.filter((id) => {
          const def = THEMES.find((t) => t.id === id);
          return def && (!def.secret || allowSecretsNow);
        });
        const secretNotices: string[] = [];
        if (secretEvt && secretEvt.type === "secret" && allowSecretsBeforeRun) {
          const unlockedSecretTheme =
            newlyUnlocked.map((id) => THEMES.find((t) => t.id === id)).find((t) => t?.secret)
              ?.name ?? null;
          const secretMsg = unlockedSecretTheme
            ? `★ ${secretEvt.title}! Unlocked ${unlockedSecretTheme} theme!`
            : `★ Secret found: ${secretEvt.title} (+${secretEvt.points})`;
          secretNotices.push(secretMsg);
          if (!finished) {
            showToast(secretMsg);
          }
        } else if (visibleNewlyUnlocked.length > 0 && !finished) {
          const themeName =
            THEMES.find((t) => t.id === visibleNewlyUnlocked[0])?.name ?? "New Theme";
          showToast(`Unlocked ${themeName} theme in Studio!`);
        } else if (newlyUnlockedColors.length > 0 && !finished) {
          const colorName =
            COLOR_DEFINITIONS.find((c) => c.hue === newlyUnlockedColors[0])?.name ?? "New Color";
          showToast(`Unlocked ${colorName} color in Studio!`);
        } else if (phaseEvt && phaseEvt.type === "phase_shift" && !finished && !rivalEvt) {
          const desc =
            phaseEvt.phase === 2
              ? "Faster surges & shifting monoliths awaken"
              : phaseEvt.phase === 3
                ? "Tighter pressure across the grid"
                : "Maximum echo tempo!";
          showToast(`Phase ${phaseEvt.phase}: ${phaseEvt.name} — ${desc}`);
        }

        if (finished) {
          clearActiveRun(next.mode, next.difficulty, next.chapterId);
          setSummaryMeta({
            isNewBest,
            newlyUnlocked,
            newlyUnlockedSigils,
            newlyUnlockedColors,
            dailyCounted,
            secretNotices: allowSecretsNow ? secretNotices : [],
            insight,
          });
          void syncFinishedRunOnline(next, updated, dailyCounted);
          clearTimeoutRef(summaryTimerRef);
          summaryTimerRef.current = window.setTimeout(
            () => {
              summaryTimerRef.current = null;
              if (!mountedRef.current) return;
              clearTimeoutRef(toastTimerRef);
              setToast(null);
              setShowSummary(true);
            },
            next.status === "won" ? 280 : 450,
          );
        }
      } else if (finished) {
        setTelemetry(recordPlaytestRun(next));
      }
    },
    [
      anyModalOpen,
      pushBurstsFromEvents,
      replaceUndoStack,
      startFreshRun,
      triggerHitStop,
      triggerShake,
      showToast,
      syncFinishedRunOnline,
    ],
  );

  const handleRewind = useCallback(() => {
    const current = gameRef.current;
    const stack = undoStackRef.current;
    if (replay || showSummary || current.status !== "playing") return;
    if (current.readState === "resolved") return;
    if (current.rewindsLeft <= 0 || stack.length === 0) return;

    const prevSnapshot = stack[stack.length - 1];
    if (!prevSnapshot || prevSnapshot.readState === "active") return;

    unlockAudio();

    const restored: GameState = {
      ...prevSnapshot,
      rewindsUsed: current.rewindsUsed + 1,
      rewindsLeft: Math.max(0, current.rewindsLeft - 1),
      lastEvents: [],
    };
    replaceUndoStack(stack.slice(0, -1));
    clearPotFeedback();
    gameRef.current = restored;
    setGame(restored);
    saveActiveRun(restored);
    playRewindAudio({
      enabled: prefsRef.current.sfxEnabled,
      hapticsEnabled: prefsRef.current.hapticsEnabled,
      soundscape: prefsRef.current.soundscape,
      gridSize: restored.mutators.gridSize,
    });
  }, [clearPotFeedback, replaceUndoStack, replay, showSummary]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setStudioTab(null);
        setShowGuide(false);
        setOnlineHubTab(null);
        setInspectedProfile(null);
        setProfileSetupMode(null);
        setShowSummary(false);
        setReplay(null);
        return;
      }
      if (
        event.target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)
      ) {
        return;
      }
      if (event.repeat) return;

      if (showSummary && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        trackReplayClick();
        startFreshRun(mode, { difficulty, rival: gameRef.current.rival });
        return;
      }
      if (anyModalOpen) return;

      if (event.key === "z" || event.key === "Z" || event.key === "Backspace") {
        event.preventDefault();
        handleRewind();
        return;
      }
      if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        if (tutorialRef.current) {
          const resetTut = createTutorialSession(tutorialRef.current.stepIndex);
          tutorialRef.current = resetTut;
          setTutorial(resetTut);
          return;
        }
        trackReplayClick();
        startFreshRun(mode, { difficulty, rival: gameRef.current.rival });
        return;
      }

      const action = KEY_ACTION[event.key];
      if (action) {
        event.preventDefault();
        performAction(action);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    mode,
    difficulty,
    showSummary,
    anyModalOpen,
    profileSetupMode,
    performAction,
    handleRewind,
    startFreshRun,
    trackReplayClick,
  ]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    unlockAudio();
    dragOrigin.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const dir = swipeDirection(dx, dy, 24);
    if (dir) {
      dragOrigin.current = null;
      performAction(dir);
    }
  };

  const handlePointerEnd = () => {
    dragOrigin.current = null;
  };

  const startWatchReplay = useCallback((stateToWatch: GameState, label = "Your Run") => {
    const opts: CreateGameOptions = {
      playerBrain: stateToWatch.playerBrainSnapshot,
      ...(stateToWatch.rival ? { rival: stateToWatch.rival } : {}),
      ...(stateToWatch.chapterId ? { chapterId: stateToWatch.chapterId } : {}),
      ...(stateToWatch.echoPhantom
        ? {
            echoMoves: stateToWatch.echoPhantom.sourceMoves,
            echoIsFallback: stateToWatch.echoPhantom.isFallback,
          }
        : {}),
    };
    const payload: ReplayPayload = {
      rulesVersion: stateToWatch.rulesVersion,
      mode: stateToWatch.mode,
      difficulty: stateToWatch.difficulty,
      seed: stateToWatch.seed,
      moves: stateToWatch.moves,
      mutators: stateToWatch.mutators,
      ...(stateToWatch.echoPhantom ? { echoMoves: stateToWatch.echoPhantom.sourceMoves } : {}),
      options: opts,
      ...(progressRef.current?.profile.handle
        ? { handle: progressRef.current.profile.handle }
        : {}),
    };
    const frames = buildReplayTimeline(
      payload.seed,
      payload.moves,
      payload.mode,
      payload.mutators,
      payload.difficulty,
      opts,
    );
    setShowSummary(false);
    setReplay({
      label,
      frames,
      index: 0,
      playing: true,
      sourcePayload: payload,
    });
  }, []);

  const watchAdaptiveEntry = useCallback((entry: OnlineAdaptiveEntry) => {
    const entryDiff: Difficulty = entry.seed.startsWith("flow-easy-")
      ? "easy"
      : entry.seed.startsWith("flow-hard-")
        ? "hard"
        : "medium";
    const opts: CreateGameOptions = { playerBrain: entry.brainSnapshot };
    const payload: ReplayPayload = {
      rulesVersion: RULES_VERSION,
      mode: "flow",
      difficulty: entryDiff,
      seed: entry.seed,
      moves: entry.moves,
      mutators: DEFAULT_MUTATORS,
      handle: entry.handle,
      options: opts,
    };
    const frames = buildReplayTimeline(
      entry.seed,
      entry.moves,
      "flow",
      DEFAULT_MUTATORS,
      entryDiff,
      opts,
    );
    setMode("flow");
    setReplay({
      label: `@${entry.handle} · ${entry.score} pts`,
      frames,
      index: 0,
      playing: true,
      sourcePayload: payload,
    });
  }, []);

  const watchDailyEntry = useCallback((entry: DailyEntry) => {
    const payload: ReplayPayload = {
      rulesVersion: RULES_VERSION,
      mode: "daily",
      difficulty: "medium",
      seed: entry.seed,
      moves: entry.moves,
      mutators: DEFAULT_MUTATORS,
      handle: entry.handle,
    };
    const frames = buildReplayTimeline(
      entry.seed,
      entry.moves,
      "daily",
      DEFAULT_MUTATORS,
      "medium",
    );
    setMode("daily");
    setReplay({
      label: `@${entry.handle} · ${entry.score} pts`,
      frames,
      index: 0,
      playing: true,
      sourcePayload: payload,
    });
  }, []);

  const raceDailyEntry = useCallback(
    (entry: DailyEntry) => {
      const frames = buildReplayTimeline(
        entry.seed,
        entry.moves,
        "daily",
        DEFAULT_MUTATORS,
        "medium",
      );
      setGhostRace({
        handle: entry.handle,
        targetScore: entry.score,
        positions: frames.map((f) => f.player),
        seed: entry.seed,
        mode: "daily",
        difficulty: "medium",
        mutators: DEFAULT_MUTATORS,
      });
      startFreshRun("daily", { seed: entry.seed, difficulty: "medium", keepGhost: true });
      showToast(`Racing @${entry.handle}'s ghost (${entry.score} pts)`);
    },
    [startFreshRun, showToast],
  );

  const getPublicAppBaseUrl = useCallback((): string => {
    const configured = (() => {
      try {
        const val = import.meta.env.VITE_PUBLIC_APP_URL;
        return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
      } catch {
        return null;
      }
    })();

    if (typeof window !== "undefined") {
      const { protocol, hostname, origin, pathname } = window.location;
      const isLocalOrCapacitor =
        protocol === "capacitor:" ||
        protocol === "file:" ||
        hostname === "localhost" ||
        hostname === "127.0.0.1";
      if (!isLocalOrCapacitor) {
        const cleanPath = pathname.endsWith("/") ? pathname : `${pathname}/`;
        return `${origin}${cleanPath}`;
      }
    }

    if (configured) {
      return configured.endsWith("/") ? configured : `${configured}/`;
    }
    return typeof window !== "undefined" ? `${window.location.origin}/` : "";
  }, []);

  const buildChallengeUrl = useCallback(
    (stateToShare: GameState): string => {
      const base = getPublicAppBaseUrl();
      const myHandle = progressRef.current?.profile.handle;
      if (myHandle && (stateToShare.mode === "rival" || stateToShare.mode === "flow")) {
        return `${base}?rival=${encodeURIComponent(myHandle)}`;
      }
      const code = encodeReplayCode({
        rulesVersion: stateToShare.rulesVersion,
        mode: stateToShare.mode,
        difficulty: stateToShare.difficulty,
        seed: stateToShare.seed,
        moves: stateToShare.moves,
        mutators: stateToShare.mutators,
        ...(stateToShare.echoPhantom ? { echoMoves: stateToShare.echoPhantom.sourceMoves } : {}),
        ...(myHandle ? { handle: myHandle } : {}),
      });
      return `${base}?r=${encodeURIComponent(code)}`;
    },
    [getPublicAppBaseUrl],
  );

  const buildRivalInviteUrl = useCallback(
    (handle: string): string => {
      const base = getPublicAppBaseUrl();
      return `${base}?rival=${encodeURIComponent(handle)}`;
    },
    [getPublicAppBaseUrl],
  );

  const buildHabitChallengeUrl = useCallback(
    (handle: string): string => {
      const base = getPublicAppBaseUrl();
      return `${base}?rival=${encodeURIComponent(handle)}&challenge=habit`;
    },
    [getPublicAppBaseUrl],
  );

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ text });
        return true;
      }
    } catch {
      // Fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const mySelfProfile = useMemo<OnlinePlayerProfile | null>(() => {
    if (!progress) return null;
    return buildLocalSelfAsOnlineProfile(progress);
  }, [progress]);

  const displayedGame = replay
    ? (replay.frames[replay.index] ?? game)
    : tutorial
      ? tutorial.game
      : game;
  const tutorialDangerMap = useMemo(
    () => (tutorial && !replay ? getTutorialDangerMap(tutorial) : undefined),
    [tutorial, replay],
  );
  const upcoming = upcomingEchoSpawn(displayedGame);
  const maxEchoes = currentMaxEchoes(
    displayedGame.difficulty,
    displayedGame.mutators.gridSize,
    displayedGame.signalsCollected,
    displayedGame.mode,
    displayedGame.chapterId,
  );

  const advancedUnlocked = useMemo(() => isAdvancedUnlocked(progress, prefs), [progress, prefs]);

  const visibleModes = useMemo(
    () =>
      advancedUnlocked
        ? [...CORE_MODES, ...ADVANCED_MODES]
        : [...CORE_MODES, ...ADVANCED_MODES.filter((entry) => entry.id === mode)],
    [advancedUnlocked, mode],
  );

  const dailyAttemptToday = useMemo(
    () => (progress ? (progress.dailyAttemptsByDate[today] ?? null) : null),
    [progress, today],
  );

  const dailyShareCardHub = useMemo(() => {
    if (!dailyAttemptToday || !progress) return null;
    return formatDailyShareCard({
      date: dailyAttemptToday.seed,
      score: dailyAttemptToday.score,
      gemsBanked: dailyAttemptToday.signals,
      potBanked: dailyAttemptToday.potBanked,
      readHits: dailyAttemptToday.readHits,
      readAttempts: dailyAttemptToday.readAttempts,
      turns: dailyAttemptToday.turns,
      peakFlow: dailyAttemptToday.peakFlow,
      grazes: dailyAttemptToday.grazes,
      streak: progress.dailyStreak.current,
      practice: false,
    });
  }, [dailyAttemptToday, progress]);

  const activeChapterDef = useMemo(
    () =>
      displayedGame.mode === "chapter"
        ? getChapterById(displayedGame.chapterId ?? activeChapterId)
        : mode === "chapter"
          ? getChapterById(activeChapterId)
          : null,
    [displayedGame.mode, displayedGame.chapterId, mode, activeChapterId],
  );

  const phantomPos = useMemo(() => {
    if (replay || !ghostRace) return null;
    return ghostRace.positions[displayedGame.turn] ?? ghostRace.positions.at(-1) ?? null;
  }, [replay, ghostRace, displayedGame.turn]);

  const duskShift = Math.min(48, Math.floor(displayedGame.score / 25) * 4);
  const shellStyle = { "--dusk-shift": duskShift } as CSSProperties;

  const bestForMode = useMemo(() => {
    if (!progress) return 0;
    if (mode === "daily") return progress.bests.dailyByDate[today] ?? 0;
    if (mode === "lab") return progress.bests.lab;
    if (mode === "chapter") return progress.chapters.bestByChapter[activeChapterId]?.score ?? 0;
    if (mode === "echo") return progress.stats.bestEchoTurns;
    if (mode === "rival") return displayedGame.rival?.targetScore ?? progress.bests.flow;
    return progress.bests.flowByDifficulty[difficulty] ?? progress.bests.flow;
  }, [progress, mode, today, difficulty, activeChapterId, displayedGame.rival]);

  const whisper = useMemo(() => {
    if (replay || tutorial) return null;
    if (displayedGame.status === "won") {
      return "Chapter cleared! Continue to the next chapter or inspect your winning board.";
    }
    if (displayedGame.status === "dead") {
      return "Inspect the final board — tap Summary or Again anytime.";
    }
    if (displayedGame.mode === "rival" && displayedGame.rival) {
      return displayedGame.rivalCracked
        ? `You beat @${displayedGame.rival.handle}'s Ghost! Keep climbing!`
        : `Break your habits to outplay @${displayedGame.rival.handle}'s Ghost Squad.`;
    }
    if (displayedGame.mode === "chapter" && activeChapterDef && displayedGame.turn < 3) {
      return activeChapterDef.tip;
    }
    if (displayedGame.mode === "echo" && displayedGame.turn < 3) {
      return "Dodge your Echo phantom and its glowing trail tiles while chasing signals!";
    }
    if (progress?.stats.onboardingCompleted) return null;
    if (displayedGame.turn === 0) {
      return "Swipe anywhere or tap an adjacent tile to collect the signal.";
    }
    if (displayedGame.turn < 5) {
      return "Faint diamond = next signal. Tap your piece (or Space) to Pulse in place.";
    }
    if (displayedGame.turn < displayedGame.nextEchoSpawnTurn) {
      return `First Hunter Ghost wakes in ${upcoming.turnsUntil} turn${upcoming.turnsUntil === 1 ? "" : "s"} at the dashed ring.`;
    }
    if (displayedGame.turn < 15) {
      return "Ghosts learn your patterns & telegraph their next tile. Break your loop to juke them!";
    }
    return null;
  }, [replay, tutorial, displayedGame, progress, upcoming.turnsUntil, activeChapterDef]);

  const visibleResDots = Math.min(7, displayedGame.resonanceGoal);
  const filledResDots = Math.min(
    visibleResDots,
    Math.round(
      (displayedGame.resonance / Math.max(1, displayedGame.resonanceGoal)) * visibleResDots,
    ),
  );

  const rivalProgressPct =
    displayedGame.mode === "rival" && displayedGame.rival
      ? Math.min(
          100,
          Math.round((displayedGame.score / Math.max(1, displayedGame.rival.targetScore)) * 100),
        )
      : 0;

  return (
    <div className="echo-shell" style={shellStyle}>
      {toast && !showSummary && (
        <div className="toast-banner" role="status" aria-live="polite">
          <Sparkles size={15} color="var(--prism)" />
          {toast}
        </div>
      )}

      {/* Slim Gallery Top Bar */}
      <header className="topbar">
        <button
          type="button"
          className={`brand-mark ${logoPulse ? "disco" : ""}`}
          aria-label="Echo Grid"
          onClick={handleBrandTap}
        >
          <BrandSvg />
          <span className="brand-word">ECHO GRID</span>
        </button>

        <nav
          className={`mode-pills ${visibleModes.length > 4 ? "expanded" : ""}`}
          aria-label="Game mode"
        >
          {visibleModes.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`mode-pill ${mode === m.id ? "active" : ""}`}
              aria-pressed={mode === m.id}
              onClick={() => switchMode(m.id)}
            >
              {m.label}
              {m.id === "daily" && <span className="mode-dot" aria-hidden="true" />}
            </button>
          ))}
        </nav>

        <div className="top-actions">
          {installPrompt && (
            <button
              type="button"
              className="icon-btn accent"
              aria-label="Install Echo Grid app"
              title="Install for offline play"
              onClick={async () => {
                await installPrompt.prompt();
                setInstallPrompt(null);
              }}
            >
              <Download size={18} />
            </button>
          )}
          <button
            type="button"
            className="profile-nav-btn"
            aria-label={
              progress?.profile.created
                ? `Open @${progress.profile.handle}'s profile`
                : "Create player profile"
            }
            title={
              progress?.profile.created
                ? `@${progress.profile.handle} · Ghost Brain & Profile`
                : "Create your Echo Profile"
            }
            onClick={() => {
              if (!progress) return;
              if (progress.profile.created && mySelfProfile) {
                setInspectedProfile(mySelfProfile);
              } else {
                setProfileSetupMode("onboarding");
              }
            }}
          >
            {progress?.profile.created ? (
              <>
                <AvatarSigil
                  glyph={progress.profile.avatarGlyph}
                  hue={progress.profile.avatarHue}
                  size={24}
                />
                <span className="profile-nav-handle">@{progress.profile.handle}</span>
              </>
            ) : (
              <>
                <UserPlus size={16} color="var(--player)" />
                <span className="profile-nav-handle">Profile</span>
              </>
            )}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Online Arena, Rivals, and Daily Leaderboard"
            title="Online Arena & Rivals"
            onClick={() => setOnlineHubTab("rivals")}
          >
            <Trophy size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={
              advancedUnlocked ? "Studio: themes, sound, and lab" : "Studio: themes and sound"
            }
            title={advancedUnlocked ? "Themes, Sound & Custom Lab" : "Themes, Cosmetics & Sound"}
            onClick={() => setStudioTab(mode === "lab" && advancedUnlocked ? "lab" : "themes")}
          >
            <Palette size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={prefs.sfxEnabled ? "Mute sound" : "Unmute sound"}
            title={prefs.sfxEnabled ? "Mute sound" : "Unmute sound"}
            onClick={() => {
              unlockAudio();
              updatePrefs({ sfxEnabled: !prefs.sfxEnabled });
            }}
          >
            {prefs.sfxEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="How to play"
            title="How to play"
            onClick={() => setShowGuide(true)}
          >
            <CircleHelp size={18} />
          </button>
        </div>
      </header>

      {/* Main Single-Viewport Play Arena */}
      <main
        className={`arena${prefs.showDpad && !replay && displayedGame.status === "playing" ? " with-dpad" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {replay && (
          <div className="replay-banner" role="region" aria-label="Replay theater">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Film size={15} color="var(--player)" />
              {replay.label} · Turn {replay.index}/{replay.frames.length - 1}
            </span>
            <div className="replay-controls">
              <button
                type="button"
                className="mini-pill-btn"
                onClick={() =>
                  setReplay((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: prev.index >= prev.frames.length - 1 ? 0 : prev.index,
                          playing: !prev.playing,
                        }
                      : null,
                  )
                }
              >
                {replay.playing ? <Pause size={13} /> : <Play size={13} />}
                {replay.playing ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                className="mini-pill-btn"
                onClick={() => {
                  const src = replay.sourcePayload;
                  const frames = replay.frames;
                  const finalFrame = frames.at(-1);
                  setGhostRace({
                    handle: src.handle ?? "Ghost",
                    targetScore: finalFrame?.score ?? 0,
                    positions: frames.map((f) => f.player),
                    seed: src.seed,
                    mode: src.mode,
                    difficulty: src.difficulty,
                    mutators: src.mutators,
                  });
                  startFreshRun(src.mode, {
                    seed: src.seed,
                    mutators: src.mutators,
                    difficulty: src.difficulty,
                    keepGhost: true,
                  });
                  showToast(`Racing ${src.handle ?? "Ghost"}!`);
                }}
              >
                <Ghost size={13} />
                Race
              </button>
              <button
                type="button"
                className="mini-pill-btn"
                aria-label="Exit replay"
                onClick={() => setReplay(null)}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Rival Duel Active Banner */}
        {!replay && displayedGame.mode === "rival" && displayedGame.rival && (
          <div className={`rival-arena-bar ${displayedGame.rivalCracked ? "cracked" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <AvatarSigil
                glyph={displayedGame.rival.avatarGlyph}
                hue={displayedGame.rival.avatarHue}
                size={28}
              />
              <div style={{ minWidth: 0 }}>
                <div className="rival-bar-title">
                  <Swords size={12} />
                  vs @{displayedGame.rival.handle}&apos;s Ghost
                  {activeChallengeMode === "habit" && (
                    <span className="habit-duel-chip" data-testid="hud-habit-duel-badge">
                      HABIT DUEL
                    </span>
                  )}
                  <span className="ghost-lv-pill sm">
                    {ARCHETYPE_META[displayedGame.rival.archetype]?.shortName ?? "Rival"}
                  </span>
                </div>
                <div className="rival-bar-habit" data-testid="rival-bar-habit">
                  {deriveFriendHabitSummary(displayedGame.rival.brain)}
                </div>
                <div className="rival-progress-track">
                  <span style={{ width: `${rivalProgressPct}%` }} />
                </div>
              </div>
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
              <span className="rival-target-num">
                {displayedGame.rivalCracked
                  ? "★ CRACKED"
                  : `${displayedGame.score}/${displayedGame.rival.targetScore}`}
              </span>
              <button
                type="button"
                className="mini-pill-btn"
                aria-label="Exit rival challenge"
                onClick={() => switchMode("flow")}
              >
                <X size={12} />
              </button>
            </div>
          </div>
        )}

        {/* Inline Difficulty Switcher (Flow), Chapters Strip, Daily Practice / Echo Banners & Phase Badge */}
        {!replay &&
          !tutorial &&
          displayedGame.mode !== "rival" &&
          (mode === "flow" ||
            mode === "chapter" ||
            mode === "echo" ||
            (mode === "daily" && Boolean(dailyAttemptToday)) ||
            displayedGame.phase >= 2) && (
            <div className="sub-strip">
              {mode === "flow" ? (
                <div className="diff-pills" role="group" aria-label="Difficulty">
                  {DIFFICULTIES.map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      className={`diff-pill ${difficulty === diff ? `active ${diff}` : ""}`}
                      aria-pressed={difficulty === diff}
                      onClick={() => switchDifficulty(diff)}
                    >
                      {DIFFICULTY_CONFIGS[diff].label}
                    </button>
                  ))}
                </div>
              ) : mode === "chapter" && progress ? (
                <div className="chapter-strip" role="group" aria-label="Chapters">
                  {CHAPTERS.map((ch) => {
                    const unlocked = progress.chapters.unlocked.includes(ch.id);
                    const completed = progress.chapters.completed.includes(ch.id);
                    const active = activeChapterId === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-testid={`chapter-pill-${ch.id}`}
                        className={`chapter-pill ${active ? "active" : ""} ${completed ? "completed" : ""}`}
                        disabled={!unlocked}
                        title={
                          unlocked
                            ? `${ch.subtitle}: ${ch.title}`
                            : `Clear Chapter ${ch.number - 1} to unlock`
                        }
                        onClick={() => switchChapter(ch.id)}
                      >
                        {!unlocked ? <Lock size={11} /> : completed ? <Check size={11} /> : null}
                        Ch {ch.number}
                      </button>
                    );
                  })}
                </div>
              ) : mode === "daily" && dailyAttemptToday ? (
                <span className="practice-chip" data-testid="daily-practice-banner">
                  Daily Attempt Complete · Practice Mode
                </span>
              ) : mode === "echo" && displayedGame.echoPhantom ? (
                <span className="echo-mode-chip" data-testid="echo-race-banner">
                  <Ghost size={12} />
                  {displayedGame.echoPhantom.isFallback
                    ? "Seeded Echo Phantom · Finish a run to race yours"
                    : `Racing Your Last Run (${progress?.lastCompletedRun?.turns ?? displayedGame.echoPhantom.trajectory.length}t trail)`}
                </span>
              ) : (
                <span className="status-chip">
                  {DIFFICULTY_CONFIGS[displayedGame.difficulty].label}
                </span>
              )}

              {displayedGame.phase >= 2 && (
                <span className="phase-badge">
                  <Zap size={11} />
                  Phase {displayedGame.phase} · {phaseName(displayedGame.phase)}
                </span>
              )}
            </div>
          )}

        {!replay && !tutorial && mode === "chapter" && activeChapterDef && (
          <div className="chapter-brief" data-testid="chapter-brief">
            <span className="chapter-brief-title">
              {activeChapterDef.subtitle} — {activeChapterDef.title}
            </span>
            <span className="chapter-brief-goal">
              Goal: Collect{" "}
              {Math.min(displayedGame.signalsCollected, activeChapterDef.targetSignals)}/
              {activeChapterDef.targetSignals} signals
            </span>
          </div>
        )}

        <div className="gameplay-layout">
          {/* The Museum-Grade Board Stage */}
          <BoardStage
            game={displayedGame}
            {...(tutorialDangerMap ? { dangerMap: tutorialDangerMap } : {})}
            hitStop={hitStop}
            bumpDir={bumpDir}
            bumpSeq={bumpSeq}
            shaking={shaking}
            bursts={bursts}
            phantomPos={phantomPos}
            interactive={!replay && displayedGame.status === "playing"}
            onTileAction={performAction}
          />

          <div className="gameplay-sidebar">
            {/* Compact HUD Strip */}
            <div className="hud-strip">
              <div className="hud-score-block">
                <span className="hud-label">
                  {mode === "rival" && displayedGame.rival
                    ? `Target ${displayedGame.rival.targetScore}`
                    : mode === "daily"
                      ? `Daily #${dailyNumber(today)}${dailyAttemptToday ? " · Practice" : ""}`
                      : mode === "chapter" && activeChapterDef
                        ? `Chapter ${activeChapterDef.number}/5`
                        : mode === "echo"
                          ? "Echo Race"
                          : mode === "zen"
                            ? "Zen Flow"
                            : mode === "lab"
                              ? `Lab ${displayedGame.mutators.gridSize}×${displayedGame.mutators.gridSize}`
                              : "Score"}
                </span>
                <div className="hud-score-row">
                  <strong
                    data-testid="game-score"
                    className={`hud-score ${scorePop ? "pop" : ""} ${potBankAnim ? "banked" : ""}`}
                  >
                    {displayedGame.score}
                  </strong>
                  <span
                    data-testid="game-pot"
                    className={[
                      "hud-pot",
                      displayedGame.nearMissPot > 0 ? "charged" : "",
                      potGainPop ? "gain" : "",
                      potBankAnim ? "banking" : "",
                      potLostAnim ? "wiped" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-label={`Unbanked near-miss pot: ${displayedGame.nearMissPot}`}
                    title="Near-Miss Pot: graze ghosts to charge, grab a gem to bank into Score"
                  >
                    <span className="hud-pot-label">POT</span>
                    <strong>{displayedGame.nearMissPot}</strong>
                  </span>
                  <span
                    className={[
                      "flow-pill",
                      displayedGame.flow >= OVERDRIVE_FLOW
                        ? "blazing"
                        : displayedGame.flow >= 2
                          ? "hot"
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {displayedGame.flow >= OVERDRIVE_FLOW && <Zap size={13} aria-hidden="true" />}×
                    {displayedGame.flow}
                  </span>
                </div>
                {potBankAnim && (
                  <span
                    key={`bank-${potBankAnim.key}`}
                    className="hud-pot-feedback banked"
                    data-testid="pot-bank-feedback"
                  >
                    +{potBankAnim.amount} BANKED
                  </span>
                )}
                {potLostAnim && (
                  <span
                    key={`lost-${potLostAnim.key}`}
                    className="hud-pot-feedback wiped"
                    data-testid="pot-lost-feedback"
                  >
                    -{potLostAnim.amount} WIPED
                  </span>
                )}
              </div>

              <div className="hud-center" aria-label="Shields and charge bar">
                <div className="hud-center-row">
                  <span className="hud-micro-label" data-testid="hud-shields-label">
                    Shields
                  </span>
                  <div className="shield-row">
                    {displayedGame.mode === "zen" ? (
                      <span className="status-chip" style={{ padding: "2px 7px" }}>
                        ∞ Calm
                      </span>
                    ) : displayedGame.maxShields === 0 ? (
                      <span className="status-chip" style={{ padding: "2px 7px" }}>
                        Purist
                      </span>
                    ) : (
                      Array.from({ length: displayedGame.maxShields }, (_, idx) => (
                        <span
                          key={idx}
                          className={`shield-pip ${idx < displayedGame.shields ? "filled" : ""}`}
                        />
                      ))
                    )}
                  </div>
                </div>
                <div
                  className="hud-center-row"
                  title={`Shield charge (${displayedGame.resonance}/${displayedGame.resonanceGoal} grazes)`}
                >
                  <span className="hud-micro-label" data-testid="hud-charge-label">
                    Charge
                  </span>
                  <div
                    className="resonance-row"
                    role="progressbar"
                    aria-label="Shield charge bar"
                    aria-valuemin={0}
                    aria-valuemax={displayedGame.resonanceGoal}
                    aria-valuenow={displayedGame.resonance}
                  >
                    {Array.from({ length: visibleResDots }, (_, idx) => (
                      <span
                        key={idx}
                        className={`res-dot ${idx < filledResDots ? "lit" : ""}`}
                        style={visibleResDots > 5 ? { width: 8 } : undefined}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="hud-right">
                {displayedGame.mode !== "zen" &&
                  !displayedGame.mutators.purist &&
                  (displayedGame.rewindsLeft > 0 ||
                    displayedGame.rewindsUsed > 0 ||
                    (displayedGame.mode === "chapter" && displayedGame.chapterId
                      ? getChapterById(displayedGame.chapterId).initialRewinds > 0
                      : DIFFICULTY_CONFIGS[displayedGame.difficulty].initialRewinds > 0)) && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Rewind one turn (${displayedGame.rewindsLeft} left)`}
                      title="Rewind 1 turn (Z)"
                      disabled={
                        Boolean(replay) ||
                        Boolean(tutorial) ||
                        displayedGame.rewindsLeft <= 0 ||
                        undoStack.length === 0 ||
                        displayedGame.status !== "playing"
                      }
                      onClick={handleRewind}
                    >
                      <Undo2 size={17} />
                      <span className="btn-badge">{displayedGame.rewindsLeft}</span>
                    </button>
                  )}
                {displayedGame.mode === "zen" && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Rewind one turn"
                    title="Rewind 1 turn (Z)"
                    disabled={
                      Boolean(replay) ||
                      Boolean(tutorial) ||
                      undoStack.length === 0 ||
                      displayedGame.status !== "playing"
                    }
                    onClick={handleRewind}
                  >
                    <Undo2 size={17} />
                  </button>
                )}
                <div className="cadence-wrap">
                  <div className="cadence-meta">
                    <span className="hud-label" data-testid="hud-ghost-label">
                      Ghosts {displayedGame.echoes.length}/{maxEchoes}
                    </span>
                    <span className="cadence-count" data-testid="hud-ghost-countdown">
                      Next in {upcoming.turnsUntil}t
                    </span>
                  </div>
                  <EchoCadenceMeasure
                    turnsUntil={upcoming.turnsUntil}
                    interval={upcoming.interval}
                  />
                </div>
              </div>
            </div>

            {/* Interactive 3-Step Micro-Tutorial Banner */}
            {!replay && tutorial && (
              <div
                className="tutorial-banner"
                data-testid="tutorial-banner"
                role="region"
                aria-label="Interactive tutorial"
              >
                <div className="tutorial-copy">
                  <span className="tutorial-pill">
                    Step {tutorial.definition.stepNumber}/3 · {tutorial.definition.title}
                  </span>
                  <p className={`tutorial-prompt ${tutorial.feedback ? "feedback" : ""}`}>
                    {tutorial.feedback ?? tutorial.definition.prompt}
                  </p>
                </div>
                <div className="tutorial-actions">
                  <button
                    type="button"
                    className="mini-pill-btn accent"
                    data-testid="tutorial-wait-btn"
                    aria-label="Wait / Pulse in place"
                    onClick={() => performAction("P")}
                  >
                    Wait
                  </button>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    data-testid="tutorial-skip-btn"
                    onClick={skipTutorial}
                  >
                    Skip
                  </button>
                </div>
              </div>
            )}

            {displayedGame.hunterActive && (
              <div
                className="hunter-intent-strip"
                data-testid="hunter-intent-strip"
                role="group"
                aria-label="Hunter intent"
              >
                <span className="hunter-intent-label">Hunter intent</span>
                <span className="hunter-intent-copy">
                  {getHunterIntentSummary(displayedGame.echoes, upcoming.turnsUntil)}
                </span>
              </div>
            )}

            {/* Predictor "The Read" Live Tally & Status Strip */}
            {displayedGame.hunterActive && (
              <div className="read-strip" aria-live="polite">
                <span className="read-tally-pill" data-testid="read-tally">
                  Read you <strong>{displayedGame.readHits}</strong> of{" "}
                  <strong>{displayedGame.readAttempts}</strong>
                </span>
                <span
                  data-testid="read-status"
                  className={[
                    "read-status-badge",
                    displayedGame.readState === "warning"
                      ? "warning"
                      : displayedGame.readState === "active"
                        ? "active"
                        : displayedGame.readState === "resolved" && displayedGame.lastReadReveal
                          ? displayedGame.lastReadReveal.hit
                            ? "hit"
                            : "outsmart"
                          : "idle",
                  ].join(" ")}
                >
                  {displayedGame.readState === "warning"
                    ? "READ NEXT TURN"
                    : displayedGame.readState === "active"
                      ? "READ ACTIVE · LOCKED"
                      : displayedGame.readState === "resolved" && displayedGame.lastReadReveal
                        ? displayedGame.lastReadReveal.hit
                          ? displayedGame.lastReadReveal.shieldLost > 0
                            ? `Guessed ${displayedGame.lastReadReveal.predictedAction} · READ! -1 Shield`
                            : displayedGame.lastReadReveal.potLost > 0
                              ? `Guessed ${displayedGame.lastReadReveal.predictedAction} · READ! -${displayedGame.lastReadReveal.potLost} Pot`
                              : `Guessed ${displayedGame.lastReadReveal.predictedAction} · READ!${displayedGame.lastReadReveal.penaltyPoints > 0 ? ` -${displayedGame.lastReadReveal.penaltyPoints}` : ""}`
                          : `Guessed ${displayedGame.lastReadReveal.predictedAction} · OUTSMARTED!${displayedGame.lastReadReveal.bonusPoints > 0 ? ` +${displayedGame.lastReadReveal.bonusPoints}${displayedGame.lastReadReveal.bonusToPot ? " POT" : ""}` : ""}`
                        : displayedGame.echoes.some((e) => e.kind === "predictor")
                          ? "Predictor watching…"
                          : "Scanning patterns…"}
                </span>
              </div>
            )}

            {/* Quiet Bottom Strip */}
            <div className="bottom-strip">
              {whisper ? (
                <span className="whisper-text">{whisper}</span>
              ) : (
                <div className="status-pills">
                  <span className="status-chip">
                    {mode === "echo" ? "Best Trail" : mode === "rival" ? "Target" : "Best"}{" "}
                    <strong>{mode === "echo" ? `${bestForMode}t` : bestForMode}</strong>
                  </span>
                  <span className="status-chip" data-testid="game-turn">
                    Turn <strong>{displayedGame.turn}</strong>
                  </span>
                  {mode === "daily" && (progress?.dailyStreak.current ?? 0) > 0 && (
                    <span className="status-chip">
                      <Flame size={12} color="var(--prism)" />
                      <strong>{progress?.dailyStreak.current}d</strong>
                    </span>
                  )}
                  {ghostRace && !replay && (
                    <span className="status-chip">
                      <Ghost size={12} color="var(--phantom)" />
                      {ghostRace.handle} ({ghostRace.targetScore})
                    </span>
                  )}
                </div>
              )}

              <div style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                {(displayedGame.status === "dead" || displayedGame.status === "won") && !replay ? (
                  <>
                    <button
                      type="button"
                      className="quick-action-btn"
                      onClick={() => setShowSummary(true)}
                    >
                      Summary
                    </button>
                    <button
                      type="button"
                      className="quick-action-btn"
                      onClick={() => {
                        trackReplayClick();
                        startFreshRun(mode, {
                          difficulty,
                          rival: game.rival,
                          ...(mode === "chapter" ? { chapterId: activeChapterId } : {}),
                        });
                      }}
                    >
                      <RotateCcw size={14} />
                      Again
                    </button>
                  </>
                ) : (
                  !replay && (
                    <button
                      type="button"
                      className="quick-action-btn"
                      title="Restart run (R)"
                      onClick={() => {
                        if (tutorialRef.current) {
                          const resetTut = createTutorialSession(tutorialRef.current.stepIndex);
                          tutorialRef.current = resetTut;
                          setTutorial(resetTut);
                          return;
                        }
                        trackReplayClick();
                        startFreshRun(mode, {
                          difficulty,
                          rival: game.rival,
                          ...(mode === "chapter" ? { chapterId: activeChapterId } : {}),
                        });
                      }}
                    >
                      <RotateCcw size={14} />
                      Reset
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Optional Ergonomic Diamond D-Pad */}
            {prefs.showDpad && !replay && displayedGame.status === "playing" && (
              <div className="dpad-grid" role="group" aria-label="Directional controls">
                <span />
                <button
                  type="button"
                  className="dpad-btn"
                  aria-label="Move up"
                  onClick={() => performAction("U")}
                >
                  <ArrowUp size={18} />
                </button>
                <span />
                <button
                  type="button"
                  className="dpad-btn"
                  aria-label="Move left"
                  onClick={() => performAction("L")}
                >
                  <ArrowLeft size={18} />
                </button>
                <button
                  type="button"
                  className="dpad-btn center"
                  aria-label="Pulse in place"
                  onClick={() => performAction("P")}
                >
                  PULSE
                </button>
                <button
                  type="button"
                  className="dpad-btn"
                  aria-label="Move right"
                  onClick={() => performAction("R")}
                >
                  <ArrowRight size={18} />
                </button>
                <span />
                <button
                  type="button"
                  className="dpad-btn"
                  aria-label="Move down"
                  onClick={() => performAction("D")}
                >
                  <ArrowDown size={18} />
                </button>
                <span />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* First-Launch Profile Creation & Edit Modal */}
      {profileSetupMode && progress && (
        <ProfileSetupModal
          mode={profileSetupMode}
          initialProfile={progress.profile}
          pendingRivalHandle={pendingRivalHandle}
          unlockedSigils={progress.unlockedSigils}
          unlockedColors={progress.unlockedColors}
          isAdvancedUnlocked={advancedUnlocked}
          onSaveProfile={async (draft) => {
            const res = await syncProfileToSupabase(progress, draft);
            if (!res.ok) {
              return res.error ? { ok: false, error: res.error } : { ok: false };
            }

            const reaction = SECRET_HANDLE_REACTIONS[draft.handle.toLowerCase()];
            setProfileSetupMode(null);
            showToast(
              reaction
                ? `★ ${reaction}`
                : profileSetupMode === "edit"
                  ? `Profile updated as @${draft.handle}`
                  : `Welcome @${draft.handle} — your Ghost is awake!`,
            );
            if (pendingRivalHandle && res.updatedProgress) {
              rivalDeepLinkHandledRef.current = true;
              void launchPendingRivalIfAny(pendingRivalHandle, res.updatedProgress);
            }
            return { ok: true };
          }}
          onRestoreSyncCode={async (syncCode) => {
            const newClientId = createClientId();
            const newAuthToken = createAuthToken();
            const syncCodeHash = await sha256Hex(syncCode);
            const newTokenHash = await sha256Hex(newAuthToken);

            const res = await restoreProfileWithCode({
              data: { syncCodeHash, newClientId, newTokenHash },
            });
            if (!res.ok || !res.profile) {
              return {
                ok: false,
                ...(res.code ? { code: res.code } : {}),
                error: res.error ?? "No profile matched that Sync Code.",
              };
            }
            const restored = applyOnlineProfileToProgress(progress, res.profile, {
              clientId: newClientId,
              authToken: newAuthToken,
              syncCode,
            });
            setProgress(restored);
            updatePrefs({ handle: restored.profile.handle });
            setProfileSetupMode(null);
            showToast(`Restored @${restored.profile.handle} · Lv.${res.profile.ghostLevel} Ghost!`);
            if (pendingRivalHandle) {
              rivalDeepLinkHandledRef.current = true;
              void launchPendingRivalIfAny(pendingRivalHandle, restored);
            }
            return { ok: true };
          }}
          onSkipGuest={() => {
            const skipped: PlayerProgress = {
              ...progress,
              profile: { ...progress.profile, guestSkipped: true },
            };
            saveProgress(skipped);
            setProgress(skipped);
            setProfileSetupMode(null);
            if (pendingRivalHandle) {
              rivalDeepLinkHandledRef.current = true;
              void launchPendingRivalIfAny(pendingRivalHandle, skipped);
            }
          }}
          onClose={() => setProfileSetupMode(null)}
        />
      )}

      {/* Full Player Profile & Ghost Brain Modal (Self or Any Rival) */}
      {inspectedProfile && progress && (
        <ProfileModal
          profile={inspectedProfile}
          isOwnProfile={
            inspectedProfile.id === progress.profile.playerId ||
            inspectedProfile.id.startsWith("local-")
          }
          isAdvancedUnlocked={advancedUnlocked}
          progress={progress}
          syncCode={progress.profile.syncCode}
          onlineSynced={progress.profile.onlineSynced}
          challenges={challengesQuery.data?.challenges ?? []}
          loadingChallenges={challengesQuery.isLoading}
          telemetry={telemetry}
          onClearTelemetry={() => setTelemetry(clearPlaytestTelemetry())}
          onToggleAdvanced={() => updatePrefs({ showAdvanced: !prefs.showAdvanced })}
          onChallengeGhost={(target) => startRivalChallenge(target, "rival")}
          onChallengeHabit={(target) => startRivalChallenge(target, "habit")}
          onShareGhostLink={(handle) => copyText(buildRivalInviteUrl(handle))}
          onShareHabitLink={(handle) => copyText(buildHabitChallengeUrl(handle))}
          onRotateSyncCode={async () => {
            const newSyncCode = generateSyncCode();
            const rotated: PlayerProgress = {
              ...progress,
              profile: {
                ...progress.profile,
                syncCode: newSyncCode,
              },
            };
            if (!rotated.profile.created) {
              saveProgress(rotated);
              setProgress(rotated);
              setInspectedProfile(buildLocalSelfAsOnlineProfile(rotated));
              showToast("Local Sync Code rotated (offline mode).");
              return { ok: true, localOnly: true };
            }
            const res = await syncProfileToSupabase(
              rotated,
              {
                handle: rotated.profile.handle,
                avatarGlyph: rotated.profile.avatarGlyph,
                avatarHue: rotated.profile.avatarHue,
                bio: rotated.profile.bio,
              },
              { requireLiveSync: true },
            );
            if (!res.ok || !res.updatedProgress) {
              const errMsg =
                res.error ??
                "Offline: couldn't reach server to rotate Sync Code. Your previous code remains active.";
              showToast(errMsg);
              return { ok: false, error: errMsg };
            }
            setInspectedProfile(buildLocalSelfAsOnlineProfile(res.updatedProgress));
            if (res.status === "live") {
              showToast("Sync Code rotated — old code is no longer valid.");
              return { ok: true, localOnly: false };
            }
            showToast("Local Sync Code rotated (offline mode).");
            return { ok: true, localOnly: true };
          }}
          onEditProfile={() => {
            setInspectedProfile(null);
            setProfileSetupMode("edit");
          }}
          onResetBrain={() => {
            const resetProgress: PlayerProgress = {
              ...progress,
              brain: createDefaultBrain(),
            };
            saveProgress(resetProgress);
            setProgress(resetProgress);
            setInspectedProfile(buildLocalSelfAsOnlineProfile(resetProgress));
            showToast("Ghost Brain reset — play fresh runs to re-train it!");
          }}
          onClose={() => setInspectedProfile(null)}
        />
      )}

      {/* Online Arena Hub (Rivals, Global, Human-Only Daily) */}
      {onlineHubTab && progress && mySelfProfile && (
        <OnlineHubModal
          initialTab={onlineHubTab}
          seed={today}
          myProfile={mySelfProfile}
          hasCreatedProfile={progress.profile.created}
          isAdvancedUnlocked={advancedUnlocked}
          dailyAttemptToday={dailyAttemptToday}
          dailyShareCard={dailyShareCardHub}
          streakCurrent={progress.dailyStreak.current}
          streakBest={progress.dailyStreak.best}
          streakHistory={progress.dailyStreak.history}
          myDailyBest={progress.bests.dailyByDate[today] ?? 0}
          players={playersQuery.data?.players ?? []}
          playersStatus={playersQuery.data?.status ?? dailyQuery.data?.status ?? "unconfigured"}
          loadingPlayers={playersQuery.isLoading}
          adaptiveRuns={adaptiveBoardQuery.data?.runs ?? []}
          adaptiveStatus={
            adaptiveBoardQuery.data?.status ?? dailyQuery.data?.status ?? "unconfigured"
          }
          loadingAdaptive={adaptiveBoardQuery.isLoading}
          dailyLeaderboard={dailyQuery.data}
          loadingDaily={dailyQuery.isLoading}
          searchQuery={rivalSearch}
          onSearchChange={setRivalSearch}
          onInspectPlayer={(player) => {
            setOnlineHubTab(null);
            setInspectedProfile(player);
          }}
          onChallengePlayer={(target) => startRivalChallenge(target, "rival")}
          onChallengeHabit={(target) => startRivalChallenge(target, "habit")}
          onShareHabitLink={(handle) => copyText(buildHabitChallengeUrl(handle))}
          onWatchAdaptiveRun={watchAdaptiveEntry}
          onWatchDailyEntry={watchDailyEntry}
          onRaceDailyEntry={raceDailyEntry}
          onCopyDailyResult={(cardText) => copyText(cardText)}
          onShareInviteLink={() =>
            copyText(
              progress.profile.handle
                ? buildRivalInviteUrl(progress.profile.handle)
                : window.location.origin,
            )
          }
          onOpenProfileSetup={() => setProfileSetupMode("onboarding")}
          onPlayDaily={() => switchMode("daily")}
          onClose={() => setOnlineHubTab(null)}
        />
      )}

      {/* Studio Drawer */}
      {studioTab && progress && (
        <StudioDrawer
          initialTab={studioTab}
          prefs={prefs}
          progress={progress}
          unlockedThemes={progress.unlockedThemes}
          discoveredSecrets={progress.discoveredSecrets}
          labMutators={progress.labMutators}
          isAdvancedUnlocked={advancedUnlocked}
          telemetry={telemetry}
          onClearTelemetry={() => setTelemetry(clearPlaytestTelemetry())}
          onUpdatePrefs={(patch) => {
            updatePrefs(patch);
            if (
              patch.showAdvanced === false &&
              progress.stats.runsPlayed < 3 &&
              !progress.chapters.completed.includes("ch5") &&
              (mode === "lab" || mode === "zen")
            ) {
              switchMode("flow");
            }
          }}
          onSelectCosmetic={({ avatarGlyph, avatarHue }) => {
            const safeGlyph =
              avatarGlyph !== undefined && progress.unlockedSigils.includes(avatarGlyph)
                ? avatarGlyph
                : undefined;
            const safeHue =
              avatarHue !== undefined && progress.unlockedColors.includes(avatarHue)
                ? avatarHue
                : undefined;
            if (safeGlyph === undefined && safeHue === undefined) return;
            const nextProfile = {
              ...progress.profile,
              ...(safeGlyph !== undefined ? { avatarGlyph: safeGlyph } : {}),
              ...(safeHue !== undefined ? { avatarHue: safeHue } : {}),
            };
            const updated: PlayerProgress = { ...progress, profile: nextProfile };
            saveProgress(updated);
            setProgress(updated);
          }}
          onUpdateLab={(mutators) => {
            const updated: PlayerProgress = { ...progress, labMutators: mutators };
            setProgress(updated);
            saveProgress(updated);
          }}
          onLaunchLab={(mutators, labDiff) => {
            const updated: PlayerProgress = { ...progress, labMutators: mutators };
            setProgress(updated);
            saveProgress(updated);
            startFreshRun("lab", { mutators, difficulty: labDiff });
          }}
          onLaunchZen={() => switchMode("zen")}
          onClose={() => setStudioTab(null)}
        />
      )}

      {showGuide && (
        <GuideModal
          onClose={() => setShowGuide(false)}
          onReplayTutorial={startTutorial}
          isAdvancedUnlocked={advancedUnlocked}
        />
      )}

      {/* Run Summary Sheet with Rival Verdict & AI Coach Insight */}
      {showSummary && (game.status === "dead" || game.status === "won") && (
        <RunSummarySheet
          game={game}
          bestForMode={bestForMode}
          isNewBest={summaryMeta.isNewBest}
          newlyUnlocked={summaryMeta.newlyUnlocked}
          newlyUnlockedSigils={summaryMeta.newlyUnlockedSigils ?? []}
          newlyUnlockedColors={summaryMeta.newlyUnlockedColors ?? []}
          secretNotices={summaryMeta.secretNotices ?? []}
          insight={summaryMeta.insight ?? null}
          isAdvancedUnlocked={advancedUnlocked}
          challengeMode={activeChallengeMode}
          isDailyCounted={summaryMeta.dailyCounted ?? true}
          {...(game.mode === "daily"
            ? {
                dailyShareCard: formatDailyShareCard(game, {
                  ...(progress?.dailyStreak.current
                    ? { streak: progress.dailyStreak.current }
                    : {}),
                  ...(summaryMeta.dailyResult?.rank !== undefined
                    ? { rank: summaryMeta.dailyResult.rank }
                    : {}),
                  ...(summaryMeta.dailyResult?.percentile !== undefined
                    ? { percentile: summaryMeta.dailyResult.percentile }
                    : {}),
                  practice: summaryMeta.dailyCounted === false,
                }),
              }
            : {})}
          showProfilePrompt={Boolean(
            progress && !progress.profile.created && !progress.profile.guestSkipped,
          )}
          savedProfileHandle={postRunSavedHandle}
          onQuickSaveHandle={async (handle) => {
            if (!progress) return { ok: false, error: "Profile not loaded." };
            const res = await syncProfileToSupabase(progress, {
              handle,
              avatarGlyph: progress.profile.avatarGlyph,
              avatarHue: progress.profile.avatarHue,
              bio: progress.profile.bio,
            });
            if (!res.ok) {
              return res.error ? { ok: false, error: res.error } : { ok: false };
            }
            setPostRunSavedHandle(handle);
            if (res.updatedProgress && game.turn > 0) {
              void syncFinishedRunOnline(
                game,
                res.updatedProgress,
                summaryMeta.dailyCounted ?? false,
              );
            }
            const reaction = SECRET_HANDLE_REACTIONS[handle.toLowerCase()];
            showToast(reaction ? `★ ${reaction}` : `Welcome @${handle} — your Ghost is awake!`);
            return { ok: true };
          }}
          onOpenFullProfileSetup={() => {
            setShowSummary(false);
            setProfileSetupMode("onboarding");
          }}
          onSkipProfilePrompt={() => {
            if (!progress) return;
            const skipped: PlayerProgress = {
              ...progress,
              profile: { ...progress.profile, guestSkipped: true },
            };
            saveProgress(skipped);
            setProgress(skipped);
          }}
          {...(summaryMeta.dailyResult?.percentile !== undefined
            ? { dailyPercentile: summaryMeta.dailyResult.percentile }
            : {})}
          {...(summaryMeta.dailyResult?.rank !== undefined
            ? { dailyRank: summaryMeta.dailyResult.rank }
            : {})}
          {...(summaryMeta.dailyResult?.totalRuns !== undefined
            ? { dailyTotal: summaryMeta.dailyResult.totalRuns }
            : {})}
          {...(game.mode === "chapter" && game.chapterId && getNextChapterId(game.chapterId)
            ? {
                onNextChapter: () => {
                  const nextId = getNextChapterId(game.chapterId!);
                  if (nextId) {
                    setShowSummary(false);
                    switchChapter(nextId);
                  }
                },
              }
            : {})}
          onRestart={() => {
            trackReplayClick();
            startFreshRun(mode, {
              difficulty,
              rival: game.rival,
              ...(mode === "chapter" ? { chapterId: activeChapterId } : {}),
            });
          }}
          onWatchReplay={() => {
            trackReplayClick();
            startWatchReplay(game);
          }}
          onShareCard={() => {
            const card = buildShareCard(game, {
              ...(game.mode === "daily" && progress?.dailyStreak.current
                ? { streak: progress.dailyStreak.current }
                : {}),
              ...(summaryMeta.dailyResult?.percentile !== undefined
                ? { percentile: summaryMeta.dailyResult.percentile }
                : {}),
              ...(game.mode === "daily" ? { practice: summaryMeta.dailyCounted === false } : {}),
              shareUrl: buildChallengeUrl(game),
            });
            return copyText(card);
          }}
          onCopyDailyResult={(cardText) => copyText(cardText)}
          onCopyChallenge={() => copyText(buildChallengeUrl(game))}
          onOpenOnlineHub={() => {
            setShowSummary(false);
            setOnlineHubTab(game.mode === "daily" ? "daily" : "rivals");
          }}
          onOpenProfile={() => {
            setShowSummary(false);
            if (mySelfProfile) {
              setInspectedProfile(mySelfProfile);
            } else {
              setProfileSetupMode("onboarding");
            }
          }}
          onClose={() => setShowSummary(false)}
        />
      )}
    </div>
  );
}
