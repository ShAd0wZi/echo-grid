import {
  getChapterById,
  getChapterFromSeed,
  selectChapterSpawnRole,
  type ChapterDefinition,
  type ChapterId,
} from "./chapters.ts";
import { selectAdaptiveMonolithCandidate, selectAdaptiveSignalCandidate } from "./director.ts";
import {
  computeBackgroundPressure,
  computeReadPrediction,
  computeSquadProfile,
  getTopPredictedAction,
  pickHunterSpawnTile,
  planHunterSquadMoves,
  selectNextHunterRole,
  type HunterEchoInput,
  type HunterIntent,
  type HunterRole,
} from "./ghostAI.ts";
import {
  computeEffectiveBrain,
  createDefaultBrain,
  createLiveLearner,
  recordLiveStep,
  sanitizeBrain,
  type DeathCause,
  type LiveRunLearner,
  type PlayerBrain,
  type RivalProfile,
} from "./playerModel.ts";

export const RULES_VERSION = 4 as const;
export const DEFAULT_GRID_SIZE = 6 as const;
export const ECHO_INTERVAL = 9;
export const PRISM_CADENCE = 5;
export const MAX_FLOW = 8;
export const MAX_SHIELDS = 3;
export const INITIAL_SHIELDS = 2;
export const INITIAL_REWINDS = 3;
export const RESONANCE_GOAL = 3;
export const MONOLITH_LIFETIME = 14;
export const OVERDRIVE_FLOW = 5;
export const DEFAULT_ECHO_FALLBACK_MOVES = "URRDLUURRDLDDLLUURRDLUDL";

export type GridSize = 5 | 6 | 7;
export type Mode = "flow" | "daily" | "zen" | "lab" | "rival" | "chapter" | "echo";
export type Difficulty = "easy" | "medium" | "hard";
export type Direction = "U" | "D" | "L" | "R";
export type Action = Direction | "P";
export type EchoKind =
  "standard" | "inverse" | "swift" | "stalker" | "predictor" | "interceptor" | "herder";

export type SecretId = "konami" | "stillness" | "compass" | "ghost_dancer" | "echo_whisper";

export type DifficultyConfig = {
  id: Difficulty;
  label: string;
  tagline: string;
  initialShields: number;
  maxShields: number;
  initialRewinds: number;
  baseEchoInterval: number;
  minEchoInterval: number;
  baseMaxEchoes: number;
  lateMaxEchoes: number;
  baseResonanceGoal: number;
  resonanceStep: number;
  prismCadence: number;
  parGrace: number;
  twistStartSignal: number;
  monolithMax: number;
  scoreMultiplier: number;
};

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: "easy",
    label: "Easy",
    tagline: "Gentle start, generous shields — ghosts learn and warm up as you flow",
    initialShields: 2,
    maxShields: 3,
    initialRewinds: 3,
    baseEchoInterval: 9,
    minEchoInterval: 7,
    baseMaxEchoes: 5,
    lateMaxEchoes: 7,
    baseResonanceGoal: 3,
    resonanceStep: 1,
    prismCadence: 5,
    parGrace: 2,
    twistStartSignal: 8,
    monolithMax: 1,
    scoreMultiplier: 1,
  },
  medium: {
    id: "medium",
    label: "Medium",
    tagline: "Balanced hunting pace, lane-breaking monoliths & dynamic tension",
    initialShields: 1,
    maxShields: 2,
    initialRewinds: 1,
    baseEchoInterval: 8,
    minEchoInterval: 5,
    baseMaxEchoes: 6,
    lateMaxEchoes: 8,
    baseResonanceGoal: 4,
    resonanceStep: 2,
    prismCadence: 6,
    parGrace: 1,
    twistStartSignal: 4,
    monolithMax: 1,
    scoreMultiplier: 1.25,
  },
  hard: {
    id: "hard",
    label: "Hard",
    tagline: "Zero starting shields, relentless habit hunters & dual monoliths",
    initialShields: 0,
    maxShields: 1,
    initialRewinds: 0,
    baseEchoInterval: 7,
    minEchoInterval: 5,
    baseMaxEchoes: 7,
    lateMaxEchoes: 10,
    baseResonanceGoal: 6,
    resonanceStep: 3,
    prismCadence: 7,
    parGrace: 1,
    twistStartSignal: 2,
    monolithMax: 2,
    scoreMultiplier: 1.6,
  },
};

export type Mutators = {
  gridSize: GridSize;
  wrapGrid: boolean;
  mirrorEcho: boolean;
  twinSignals: boolean;
  purist: boolean;
};

export const DEFAULT_MUTATORS: Mutators = {
  gridSize: 6,
  wrapGrid: false,
  mirrorEcho: false,
  twinSignals: false,
  purist: false,
};

export const MAX_ECHOES_BY_SIZE: Record<GridSize, number> = {
  5: 4,
  6: 6,
  7: 7,
};

export type Point = { x: number; y: number };
export type SignalKind = "standard" | "prism";

export type Signal = {
  id: number;
  position: Point;
  kind: SignalKind;
  parTurns: number;
  turnsSpent: number;
};

export type Echo = {
  id: number;
  kind: EchoKind;
  delay: number;
  historyIndex: number;
  stepDir: 1 | -1;
  swiftCharge: number;
  position: Point;
  previous: Point | null;
  next: Point | null;
  next2: Point | null;
  bornTurn: number;
  mirrored: boolean;
  intent?: HunterIntent;
  trail?: Point[];
};

export type Monolith = {
  id: number;
  position: Point;
  turnsLeft: number;
};

export type PendingMonolith = {
  position: Point;
  turnsUntil: number;
};

export type ReadPhase = "idle" | "warning" | "active" | "resolved";

export type ReadGuess = {
  action: Action;
  tile: Point;
  confidence: number;
  reason: string;
};

export type ReadReveal = {
  turn: number;
  predictedAction: Action;
  predictedPos: Point;
  actualAction: Action;
  actualPos: Point;
  hit: boolean;
  shieldLost: number;
  potLost: number;
  bonusPoints: number;
  bonusToPot: boolean;
  penaltyPoints: number;
  flowBroken: boolean;
};

export type StepEvent =
  | { type: "move"; from: Point; to: Point; direction: Direction }
  | { type: "pulse"; at: Point }
  | { type: "graze"; at: Point; echoId: number; points: number }
  | {
      type: "signal";
      at: Point;
      kind: SignalKind;
      points: number;
      potBanked: number;
      flow: number;
      inPar: boolean;
      overdrive: boolean;
    }
  | { type: "pot_banked"; at: Point; amount: number }
  | { type: "pot_lost"; at: Point; amount: number }
  | { type: "read_warning"; at: Point }
  | {
      type: "read_resolved";
      at: Point;
      predictedAction: Action;
      predictedPos: Point;
      actualAction: Action;
      actualPos: Point;
      hit: boolean;
      shieldLost: number;
      potLost: number;
      bonusPoints: number;
      bonusToPot: boolean;
      penaltyPoints: number;
    }
  | { type: "echo_clear"; at: Point; echoId: number; reason: "prism" | "shield"; bonus: number }
  | { type: "echo_spawn"; at: Point; echoId: number; kind: EchoKind }
  | { type: "echo_fade"; at: Point; echoId: number }
  | { type: "monolith_spawn"; at: Point }
  | { type: "monolith_fade"; at: Point }
  | { type: "phase_shift"; phase: number; name: string }
  | { type: "rival_cracked"; handle: string; targetScore: number }
  | { type: "shield_gain"; shields: number }
  | { type: "harmony_surge"; at: Point; points: number }
  | { type: "shield_break"; at: Point; echoId: number; shieldsLeft: number; potLost: number }
  | { type: "zen_phase"; at: Point; echoId: number }
  | { type: "secret"; id: SecretId; at: Point; title: string; points: number }
  | { type: "chapter_clear"; chapterId: ChapterId; score: number; turns: number }
  | { type: "death"; at: Point; echoId: number; swap: boolean; potLost: number };

export type EchoPhantomState = {
  position: Point;
  previous: Point | null;
  next: Point | null;
  trajectory: Point[];
  cursor: number;
  stepDir: 1 | -1;
  trailHazards: Point[];
  sourceMoves: string;
  isFallback: boolean;
};

export type CreateGameOptions = {
  playerBrain?: PlayerBrain;
  rival?: RivalProfile | null;
  chapterId?: ChapterId;
  echoMoves?: string;
  echoIsFallback?: boolean;
};

export type GameState = {
  rulesVersion: number;
  seed: string;
  mode: Mode;
  difficulty: Difficulty;
  mutators: Mutators;
  chapterId: ChapterId | null;
  chapterTargetSignals: number;
  hunterActive: boolean;
  playerBrainSnapshot: PlayerBrain;
  rival: RivalProfile | null;
  rivalCracked: boolean;
  liveLearner: LiveRunLearner;
  /** Internal background intensity peak (0..100) for player analytics & brain training */
  adaptationPeak: number;
  turn: number;
  player: Point;
  history: Point[];
  moves: string;
  signals: Signal[];
  nextSignal: Point | null;
  signalStreamIndex: number;
  nextSignalId: number;
  echoes: Echo[];
  echoPhantom: EchoPhantomState | null;
  nextEchoId: number;
  nextEchoSpawnTurn: number;
  echoSpawnCount: number;
  monoliths: Monolith[];
  pendingMonolith: PendingMonolith | null;
  nextMonolithId: number;
  monolithStreamIndex: number;
  phase: number; // 1=Drift, 2=Surge, 3=Fracture, 4=Crescendo
  score: number;
  nearMissPot: number;
  totalPotBanked: number;
  totalPotLost: number;
  maxPot: number;
  maxPotBanked: number;
  lastPotBanked: number;
  lastPotLost: number;
  signalsCollected: number;
  flow: number;
  peakFlow: number;
  resonance: number;
  resonanceGoal: number;
  shieldsEarned: number;
  pendingPrism: boolean;
  shields: number;
  maxShields: number;
  rewindsLeft: number;
  rewindsUsed: number;
  grazes: number;
  grazeStreak: number;
  pulseStreak: number;
  visitedCorners: number; // 4-bit mask for corners TL(1), TR(2), BL(4), BR(8)
  secretsTriggered: SecretId[];
  echoesCleared: number;
  readState: ReadPhase;
  readCooldown: number;
  pendingReadGuess: ReadGuess | null;
  lastReadReveal: ReadReveal | null;
  readHits: number;
  readAttempts: number;
  readOutsmartStreak: number;
  status: "playing" | "dead" | "won";
  fatalEchoId: number | null;
  fatalSwap: boolean;
  deathCause: DeathCause | null;
  lastEvents: StepEvent[];
};

export type DangerInfo = {
  blocked: boolean;
  monolith: boolean;
  lethal: boolean;
  shieldHit: boolean;
  swap: boolean;
  echoId: number | null;
  target: Point | null;
};

export type UpcomingSpawn = {
  turnsUntil: number;
  interval: number;
  tile: Point | null;
  delay: number;
  kind: EchoKind;
};

const DELTAS: Record<Direction, Point> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

export const ALL_ACTIONS: readonly Action[] = ["U", "D", "L", "R", "P"];
const KONAMI_SEQUENCE = "UUDDLRLR";

export function isHunterEchoKind(kind: EchoKind): kind is HunterRole {
  return kind === "stalker" || kind === "predictor" || kind === "interceptor" || kind === "herder";
}

/**
 * In competitive levels and modes (Easy, Medium, Hard, Daily, Lab, Rival, Chapter),
 * ghosts adapt cleanly. Zen and Race Your Echo stay focused on trail phantoms.
 */
export function isHunterModeActive(mode: Mode): boolean {
  return mode !== "zen" && mode !== "echo";
}

export function traceEchoTrajectory(
  moves: string,
  gridSize: GridSize = DEFAULT_GRID_SIZE,
  wrapGrid = false,
): Point[] {
  const start = startPosition(gridSize);
  const trajectory: Point[] = [start];
  let cur = start;
  for (let i = 0; i < moves.length && trajectory.length < 4000; i++) {
    const ch = moves[i] ?? "";
    if (!isValidActionChar(ch)) continue;
    const next = resolveDestination(cur, ch, gridSize, wrapGrid);
    if (next) {
      cur = next;
      trajectory.push(cur);
    }
  }
  return trajectory;
}

export function sameTile(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function mirrorPoint(point: Point, gridSize: GridSize): Point {
  return { x: gridSize - 1 - point.x, y: gridSize - 1 - point.y };
}

export function distance(
  a: Point,
  b: Point,
  gridSize: GridSize = DEFAULT_GRID_SIZE,
  wrapGrid = false,
): number {
  const rawDx = Math.abs(a.x - b.x);
  const rawDy = Math.abs(a.y - b.y);
  if (!wrapGrid) return rawDx + rawDy;
  return Math.min(rawDx, gridSize - rawDx) + Math.min(rawDy, gridSize - rawDy);
}

export function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function effectiveDifficulty(
  mode: Mode,
  requested?: Difficulty,
  chapter?: ChapterDefinition | null,
): Difficulty {
  if (mode === "zen") return "easy";
  if (mode === "daily" || mode === "rival" || mode === "echo") return "medium";
  if (mode === "chapter" && chapter) return chapter.difficulty;
  if (requested === "easy" || requested === "medium" || requested === "hard") {
    return requested;
  }
  return "medium";
}

export function normalizeMutators(mode: Mode, partial?: Partial<Mutators>): Mutators {
  if (mode !== "lab") {
    return { ...DEFAULT_MUTATORS };
  }
  const size = partial?.gridSize === 5 || partial?.gridSize === 7 ? partial.gridSize : 6;
  return {
    gridSize: size,
    wrapGrid: Boolean(partial?.wrapGrid),
    mirrorEcho: Boolean(partial?.mirrorEcho),
    twinSignals: Boolean(partial?.twinSignals),
    purist: Boolean(partial?.purist),
  };
}

export function isStandardMutators(mutators: Mutators): boolean {
  return (
    mutators.gridSize === DEFAULT_MUTATORS.gridSize &&
    !mutators.wrapGrid &&
    !mutators.mirrorEcho &&
    !mutators.twinSignals &&
    !mutators.purist
  );
}

export function startPosition(gridSize: GridSize): Point {
  return { x: Math.floor((gridSize - 1) / 2), y: Math.floor(gridSize / 2) };
}

export function phaseForState(
  signalsCollected: number,
  difficulty: Difficulty,
  mode: Mode,
): number {
  if (mode === "zen") return 1;
  const cfg = DIFFICULTY_CONFIGS[difficulty];
  if (signalsCollected < cfg.twistStartSignal) return 1;
  if (signalsCollected < cfg.twistStartSignal + 6) return 2;
  if (signalsCollected < cfg.twistStartSignal + 13) return 3;
  return 4;
}

export function phaseName(phase: number): string {
  if (phase <= 1) return "Drift";
  if (phase === 2) return "Surge";
  if (phase === 3) return "Fracture";
  return "Crescendo";
}

export function currentEchoInterval(
  difficulty: Difficulty,
  signalsCollected: number,
  mode: Mode,
  cadenceOffset = 0,
  chapterId?: ChapterId | null,
): number {
  if (mode === "zen" || mode === "echo") return 9;
  if (mode === "chapter" && chapterId) return getChapterById(chapterId).echoInterval;
  const cfg = DIFFICULTY_CONFIGS[difficulty];
  const phase = phaseForState(signalsCollected, difficulty, mode);
  let base = cfg.baseEchoInterval;
  if (phase === 2) base = Math.max(cfg.minEchoInterval, cfg.baseEchoInterval - 1);
  else if (phase >= 3) base = cfg.minEchoInterval;
  return Math.max(cfg.minEchoInterval, Math.min(cfg.baseEchoInterval + 1, base + cadenceOffset));
}

export function currentMaxEchoes(
  difficulty: Difficulty,
  gridSize: GridSize,
  signalsCollected: number,
  mode: Mode,
  chapterId?: ChapterId | null,
): number {
  if (mode === "zen") return MAX_ECHOES_BY_SIZE[gridSize];
  if (mode === "echo") return 3;
  if (mode === "chapter" && chapterId) return getChapterById(chapterId).maxEchoes;
  const cfg = DIFFICULTY_CONFIGS[difficulty];
  const sizeOffset = gridSize === 5 ? -2 : gridSize === 7 ? 2 : 0;
  const phase = phaseForState(signalsCollected, difficulty, mode);
  const base = phase >= 3 ? cfg.lateMaxEchoes : cfg.baseMaxEchoes;
  return Math.max(3, base + sizeOffset);
}

function seededGridOrder(seed: string, streamIndex: number, gridSize: GridSize): Point[] {
  const points: Point[] = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      points.push({ x, y });
    }
  }
  const rng = mulberry32(hashSeed(`${seed}:slot:${streamIndex}:${gridSize}`));
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = points[i];
    const swap = points[j];
    if (current && swap) {
      points[i] = swap;
      points[j] = current;
    }
  }
  return points;
}

function advanceEchoHistory(
  index: number,
  stepDir: 1 | -1,
  maxIndex: number,
): { index: number; stepDir: 1 | -1 } {
  if (maxIndex <= 0) return { index: 0, stepDir: 1 };
  let dir = stepDir;
  let nextIdx = index + dir;
  if (nextIdx < 0) {
    dir = 1;
    nextIdx = Math.min(maxIndex, 1);
  } else if (nextIdx > maxIndex) {
    dir = -1;
    nextIdx = Math.max(0, maxIndex - 1);
  }
  return { index: nextIdx, stepDir: dir };
}

function pointAtHistory(
  history: Point[],
  index: number,
  mirrored: boolean,
  gridSize: GridSize,
): Point | null {
  const raw = history[index];
  if (!raw) return null;
  return mirrored ? mirrorPoint(raw, gridSize) : raw;
}

function computeEchoPreviews(
  history: Point[],
  historyIndex: number,
  stepDir: 1 | -1,
  kind: EchoKind,
  swiftCharge: number,
  mirrored: boolean,
  gridSize: GridSize,
): { next: Point | null; next2: Point | null } {
  const maxIndex = Math.max(0, history.length - 1);
  const s1 = advanceEchoHistory(historyIndex, stepDir, maxIndex);
  const next = pointAtHistory(history, s1.index, mirrored, gridSize);
  if (kind === "swift" && swiftCharge === 2) {
    const s2 = advanceEchoHistory(s1.index, s1.stepDir, maxIndex);
    const next2 = pointAtHistory(history, s2.index, mirrored, gridSize);
    return { next, next2 };
  }
  return { next, next2: null };
}

function projectedEchoTiles(
  echoes: Echo[],
  history: Point[],
  gridSize: GridSize,
  stepsAhead: number,
): Point[] {
  const tiles: Point[] = [];
  const maxIndex = Math.max(0, history.length - 1);
  for (const echo of echoes) {
    if (isHunterEchoKind(echo.kind)) {
      if (stepsAhead === 1 && echo.next) tiles.push(echo.next);
      else if (stepsAhead >= 2 && echo.next2) tiles.push(echo.next2);
      else if (echo.next) tiles.push(echo.next);
      continue;
    }
    let idx = echo.historyIndex;
    let dir = echo.stepDir;
    for (let s = 0; s < stepsAhead; s++) {
      const adv = advanceEchoHistory(idx, dir, maxIndex);
      idx = adv.index;
      dir = adv.stepDir;
    }
    const pt = pointAtHistory(history, idx, echo.mirrored, gridSize);
    if (pt) tiles.push(pt);
  }
  return tiles;
}

function isGridConnectedWithout(blocked: Point[], gridSize: GridSize, wrapGrid: boolean): boolean {
  const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
  const totalOpen = gridSize * gridSize - blockedSet.size;
  if (totalOpen <= 0) return false;

  let start: Point | null = null;
  for (let y = 0; y < gridSize && !start; y++) {
    for (let x = 0; x < gridSize; x++) {
      if (!blockedSet.has(`${x},${y}`)) {
        start = { x, y };
        break;
      }
    }
  }
  if (!start) return false;

  const visited = new Set<string>([`${start.x},${start.y}`]);
  const queue: Point[] = [start];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const dir of ["U", "D", "L", "R"] as const) {
      const nb = resolveDestination(cur, dir, gridSize, wrapGrid);
      if (!nb) continue;
      const key = `${nb.x},${nb.y}`;
      if (!blockedSet.has(key) && !visited.has(key)) {
        visited.add(key);
        queue.push(nb);
      }
    }
  }
  return visited.size === totalOpen;
}

function fairDistanceBand(gridSize: GridSize): [number, number] {
  if (gridSize === 5) return [2, 4];
  if (gridSize === 7) return [3, 6];
  return [3, 5];
}

function isTileSafeForSignal(
  point: Point,
  player: Point,
  occupiedSignals: Point[],
  blockedTiles: Point[],
  monoliths: Point[],
  gridSize: GridSize,
  wrapGrid: boolean,
  minDist: number,
  maxDist: number,
): boolean {
  const dist = distance(point, player, gridSize, wrapGrid);
  if (dist < minDist || dist > maxDist) return false;
  if (occupiedSignals.some((tile) => sameTile(tile, point))) return false;
  if (monoliths.some((tile) => sameTile(tile, point))) return false;
  if (blockedTiles.some((tile) => sameTile(tile, point))) return false;
  return true;
}

type AdaptivePickContext = {
  effectiveBrain: PlayerBrain;
  rivalBrain?: PlayerBrain | null;
  recentShieldBreak: boolean;
  flow: number;
};

function pickFromStream(
  seed: string,
  streamIndex: number,
  player: Point,
  echoes: Echo[],
  history: Point[],
  occupiedSignals: Point[],
  monolithTiles: Point[],
  upcomingTile: Point | null,
  mutators: Mutators,
  adaptiveCtx?: AdaptivePickContext,
): Point | null {
  const order = seededGridOrder(seed, streamIndex, mutators.gridSize);
  const [minFair, maxFair] = fairDistanceBand(mutators.gridSize);
  const blockedStrict: Point[] = [
    ...echoes.map((e) => e.position),
    ...projectedEchoTiles(echoes, history, mutators.gridSize, 1),
    ...projectedEchoTiles(echoes, history, mutators.gridSize, 2),
  ];
  if (upcomingTile) blockedStrict.push(upcomingTile);

  const strictCandidates: Point[] = [];
  for (const candidate of order) {
    if (
      isTileSafeForSignal(
        candidate,
        player,
        occupiedSignals,
        blockedStrict,
        monolithTiles,
        mutators.gridSize,
        mutators.wrapGrid,
        minFair,
        maxFair,
      )
    ) {
      if (!adaptiveCtx) return candidate;
      strictCandidates.push(candidate);
    }
  }

  if (adaptiveCtx && strictCandidates.length > 0) {
    const squadProfile = computeSquadProfile(adaptiveCtx.effectiveBrain, adaptiveCtx.rivalBrain);
    const chosen = selectAdaptiveSignalCandidate({
      candidates: strictCandidates,
      player,
      gridSize: mutators.gridSize,
      wrapGrid: mutators.wrapGrid,
      effectiveBrain: adaptiveCtx.effectiveBrain,
      squadProfile,
      recentShieldBreak: adaptiveCtx.recentShieldBreak,
      flow: adaptiveCtx.flow,
    });
    if (chosen) return chosen;
  }

  const blockedArrival = projectedEchoTiles(echoes, history, mutators.gridSize, 2);
  for (const candidate of order) {
    if (
      isTileSafeForSignal(
        candidate,
        player,
        occupiedSignals,
        blockedArrival,
        monolithTiles,
        mutators.gridSize,
        mutators.wrapGrid,
        2,
        mutators.gridSize * 2,
      )
    ) {
      return candidate;
    }
  }

  for (const candidate of order) {
    if (
      !sameTile(candidate, player) &&
      !monolithTiles.some((tile) => sameTile(tile, candidate)) &&
      !occupiedSignals.some((tile) => sameTile(tile, candidate))
    ) {
      return candidate;
    }
  }

  return null;
}

function pickMonolithTile(
  seed: string,
  streamIndex: number,
  player: Point,
  signals: Signal[],
  nextSignal: Point | null,
  existingMonoliths: Monolith[],
  mutators: Mutators,
  adaptiveMonoCtx?: {
    effectiveBrain: PlayerBrain;
    rivalBrain?: PlayerBrain | null;
    learner: LiveRunLearner;
  },
): Point | null {
  const order = seededGridOrder(`${seed}:mono`, streamIndex, mutators.gridSize);
  const occupied = [
    player,
    ...signals.map((s) => s.position),
    ...(nextSignal ? [nextSignal] : []),
    ...existingMonoliths.map((m) => m.position),
  ];

  const valid: Point[] = [];
  for (const pt of order) {
    if (occupied.some((o) => sameTile(o, pt))) continue;
    if (distance(pt, player, mutators.gridSize, mutators.wrapGrid) < 2) continue;
    const candidateBlocked = [...existingMonoliths.map((m) => m.position), pt];
    if (isGridConnectedWithout(candidateBlocked, mutators.gridSize, mutators.wrapGrid)) {
      if (!adaptiveMonoCtx) return pt;
      valid.push(pt);
    }
  }

  if (adaptiveMonoCtx && valid.length > 0) {
    const squadProfile = computeSquadProfile(
      adaptiveMonoCtx.effectiveBrain,
      adaptiveMonoCtx.rivalBrain,
    );
    return selectAdaptiveMonolithCandidate({
      candidates: valid,
      gridSize: mutators.gridSize,
      effectiveBrain: adaptiveMonoCtx.effectiveBrain,
      learner: adaptiveMonoCtx.learner,
      squadProfile,
    });
  }
  return null;
}

function parForTarget(
  from: Point,
  to: Point,
  gridSize: GridSize,
  wrapGrid: boolean,
  difficulty: Difficulty,
): number {
  const grace = DIFFICULTY_CONFIGS[difficulty].parGrace;
  return Math.max(3, distance(from, to, gridSize, wrapGrid) + grace);
}

function findNextDelaySlot(
  echoes: Echo[],
  nextTurn: number,
  maxEchoes: number,
  interval: number,
): { delay: number; fadeEcho: Echo | null } {
  let working = echoes;
  let fadeEcho: Echo | null = null;
  if (working.length >= maxEchoes) {
    const oldest = working.reduce<Echo | null>(
      (acc, echo) => (!acc || echo.bornTurn < acc.bornTurn ? echo : acc),
      null,
    );
    if (oldest) {
      fadeEcho = oldest;
      working = working.filter((e) => e.id !== oldest.id);
    }
  }

  const usedDelays = new Set(working.map((e) => e.delay));
  for (let delay = interval; delay <= nextTurn; delay += interval) {
    if (!usedDelays.has(delay)) {
      return { delay, fadeEcho };
    }
  }
  for (let delay = 5; delay <= nextTurn; delay += 2) {
    if (!usedDelays.has(delay)) {
      return { delay, fadeEcho };
    }
  }
  return { delay: Math.min(nextTurn, interval), fadeEcho };
}

export function upcomingEchoSpawn(state: GameState): UpcomingSpawn {
  const chapter = state.mode === "chapter" ? getChapterById(state.chapterId) : null;
  const effectiveBrain = state.hunterActive
    ? computeEffectiveBrain(state.playerBrainSnapshot, state.liveLearner)
    : state.playerBrainSnapshot;
  const squadProfile = state.hunterActive
    ? computeSquadProfile(effectiveBrain, state.rival?.brain)
    : null;
  const pressure = state.hunterActive
    ? computeBackgroundPressure({
        difficulty: state.difficulty,
        turn: state.turn,
        flow: state.flow,
        signalsCollected: state.signalsCollected,
        recentShieldBreak: false,
        learner: state.liveLearner,
        playerBrain: state.playerBrainSnapshot,
        ...(state.rival ? { rivalGhostLevel: state.rival.ghostLevel } : {}),
      })
    : null;
  const cadenceOffset =
    chapter !== null
      ? 0
      : (state.mode === "rival" && squadProfile ? squadProfile.cadenceOffset : 0) +
        (pressure ? pressure.cadenceShift : 0);

  const interval = currentEchoInterval(
    state.difficulty,
    state.signalsCollected,
    state.mode,
    cadenceOffset,
    state.chapterId,
  );
  const turnsUntil = Math.max(1, state.nextEchoSpawnTurn - state.turn);
  const spawnTurn = state.nextEchoSpawnTurn;
  const maxEchoes = currentMaxEchoes(
    state.difficulty,
    state.mutators.gridSize,
    state.signalsCollected,
    state.mode,
    state.chapterId,
  );
  const { delay } = findNextDelaySlot(state.echoes, spawnTurn, maxEchoes, interval);

  if (state.hunterActive && squadProfile) {
    const existingRoles = state.echoes.map((e) =>
      isHunterEchoKind(e.kind) ? e.kind : ("stalker" as HunterRole),
    );
    const role = chapter
      ? selectChapterSpawnRole(chapter, existingRoles, state.echoSpawnCount + 1)
      : selectNextHunterRole({
          spawnCount: state.echoSpawnCount + 1,
          existingRoles,
          squadProfile,
          signalsCollected: state.signalsCollected,
          difficulty: state.difficulty,
          isRivalMode: state.mode === "rival",
        });
    const tile = pickHunterSpawnTile({
      seed: state.seed,
      turn: spawnTurn,
      delay,
      gridSize: state.mutators.gridSize,
      wrapGrid: state.mutators.wrapGrid,
      player: state.player,
      history: state.history,
      echoPositions: state.echoes.map((e) => e.position),
      monoliths: state.monoliths.map((m) => m.position),
      signals: state.signals.map((s) => s.position),
      mirrored: state.mutators.mirrorEcho,
    });
    return { turnsUntil, interval, tile, delay, kind: role };
  }

  const spawnHistoryIndex = Math.max(0, spawnTurn - delay);
  const rawTile = state.history[spawnHistoryIndex];
  const tile = rawTile
    ? state.mutators.mirrorEcho
      ? mirrorPoint(rawTile, state.mutators.gridSize)
      : rawTile
    : null;
  return { turnsUntil, interval, tile, delay, kind: "standard" };
}

function cornerBit(point: Point, gridSize: GridSize): number {
  const max = gridSize - 1;
  if (point.x === 0 && point.y === 0) return 1;
  if (point.x === max && point.y === 0) return 2;
  if (point.x === 0 && point.y === max) return 4;
  if (point.x === max && point.y === max) return 8;
  return 0;
}

export function createGame(
  seed: string,
  mode: Mode = "flow",
  mutatorOverrides?: Partial<Mutators>,
  difficultyOverride?: Difficulty,
  options?: CreateGameOptions,
): GameState {
  const chapter =
    mode === "chapter"
      ? options?.chapterId
        ? getChapterById(options.chapterId)
        : (getChapterFromSeed(seed) ?? getChapterById("ch1"))
      : null;
  const mutators = normalizeMutators(mode, mutatorOverrides);
  const difficulty = effectiveDifficulty(mode, difficultyOverride, chapter);
  const hunterActive = isHunterModeActive(mode);

  // Daily starts from a clean neutral prior so every player starts on the exact same fair board
  const playerBrainSnapshot =
    mode === "daily" ? createDefaultBrain() : sanitizeBrain(options?.playerBrain);
  const rival: RivalProfile | null =
    mode === "rival" && options?.rival
      ? { ...options.rival, brain: sanitizeBrain(options.rival.brain) }
      : null;

  const cfg = DIFFICULTY_CONFIGS[difficulty];
  const player = startPosition(mutators.gridSize);
  const history = [player];
  const desiredSignals = mutators.twinSignals ? 2 : 1;

  let streamIndex = 0;
  let nextSignalId = 1;
  const signals: Signal[] = [];

  for (let i = 0; i < desiredSignals; i++) {
    const occupied = signals.map((s) => s.position);
    const pos = pickFromStream(
      seed,
      streamIndex,
      player,
      [],
      history,
      occupied,
      [],
      null,
      mutators,
    );
    streamIndex += 1;
    if (pos) {
      signals.push({
        id: nextSignalId,
        position: pos,
        kind: "standard",
        parTurns: parForTarget(player, pos, mutators.gridSize, mutators.wrapGrid, difficulty),
        turnsSpent: 0,
      });
      nextSignalId += 1;
    }
  }

  const nextSignal = pickFromStream(
    seed,
    streamIndex,
    player,
    [],
    history,
    signals.map((s) => s.position),
    [],
    null,
    mutators,
  );
  streamIndex += 1;

  const isZen = mode === "zen";
  const shields = chapter
    ? chapter.initialShields
    : mutators.purist
      ? 0
      : isZen
        ? MAX_SHIELDS
        : cfg.initialShields;
  const maxShields = chapter
    ? chapter.maxShields
    : mutators.purist
      ? 0
      : isZen
        ? MAX_SHIELDS
        : cfg.maxShields;
  const rewindsLeft = chapter
    ? chapter.initialRewinds
    : mutators.purist
      ? 0
      : isZen
        ? 999
        : cfg.initialRewinds;
  const squadProfile = hunterActive ? computeSquadProfile(playerBrainSnapshot, rival?.brain) : null;
  const cadenceOffset =
    !chapter && mode === "rival" && squadProfile ? squadProfile.cadenceOffset : 0;
  const initialCadence = currentEchoInterval(
    difficulty,
    0,
    mode,
    cadenceOffset,
    chapter?.id ?? null,
  );

  const liveLearner = createLiveLearner();
  const initialPressure = hunterActive
    ? computeBackgroundPressure({
        difficulty,
        turn: 0,
        flow: 1,
        signalsCollected: 0,
        recentShieldBreak: false,
        learner: liveLearner,
        playerBrain: playerBrainSnapshot,
        ...(rival ? { rivalGhostLevel: rival.ghostLevel } : {}),
      })
    : null;

  let initialEchoes: Echo[] = [];
  let nextEchoId = 1;
  let echoSpawnCount = 0;
  let nextEchoSpawnTurn = initialCadence;

  if (chapter && squadProfile && initialPressure) {
    const initialRoles: HunterRole[] =
      chapter.id === "ch5" ? ["predictor", "interceptor"] : [chapter.allowedRoles[0] ?? "stalker"];
    for (const role of initialRoles) {
      echoSpawnCount += 1;
      const spawnPos = pickHunterSpawnTile({
        seed,
        turn: echoSpawnCount,
        delay: 4 + echoSpawnCount,
        gridSize: mutators.gridSize,
        wrapGrid: mutators.wrapGrid,
        player,
        history,
        echoPositions: initialEchoes.map((e) => e.position),
        monoliths: [],
        signals: signals.map((s) => s.position),
        mirrored: false,
      });
      initialEchoes.push({
        id: nextEchoId,
        kind: role,
        delay: 4 + echoSpawnCount,
        historyIndex: 0,
        stepDir: 1,
        swiftCharge: 0,
        position: spawnPos,
        previous: null,
        next: null,
        next2: null,
        bornTurn: 0,
        mirrored: false,
        intent:
          role === "predictor"
            ? "predict"
            : role === "interceptor"
              ? "guard"
              : role === "herder"
                ? "flank"
                : "trail",
        trail: [],
      });
      nextEchoId += 1;
    }

    const planned = planHunterSquadMoves({
      seed,
      turn: 0,
      gridSize: mutators.gridSize,
      wrapGrid: mutators.wrapGrid,
      player,
      history,
      signals,
      nextSignal,
      monoliths: [],
      echoes: initialEchoes.map((e) => ({
        id: e.id,
        role: e.kind as HunterRole,
        position: e.position,
        previous: e.previous,
        swiftCharge: e.swiftCharge,
        bornTurn: e.bornTurn,
      })),
      learner: liveLearner,
      effectiveBrain: playerBrainSnapshot,
      squadProfile,
      pressure: initialPressure,
      phase: 1,
      difficulty,
      isRivalMode: false,
    });
    initialEchoes = initialEchoes.map((e) => {
      const plan = planned.get(e.id);
      return plan ? { ...e, next: plan.next, next2: plan.next2, intent: plan.intent } : e;
    });
    nextEchoSpawnTurn = chapter.id === "ch5" ? 3 : chapter.echoInterval;
  }

  let echoPhantom: EchoPhantomState | null = null;
  if (mode === "echo") {
    const cleanMoves =
      options?.echoMoves && options.echoMoves.trim().length > 0 ? options.echoMoves.trim() : "";
    const hasCustom = cleanMoves.length > 0;
    const resolvedMoves = hasCustom ? cleanMoves : DEFAULT_ECHO_FALLBACK_MOVES;
    const trajectory = traceEchoTrajectory(resolvedMoves, mutators.gridSize, mutators.wrapGrid);
    const nextIdx = trajectory.length > 1 ? 1 : 0;
    echoPhantom = {
      position: trajectory[0] ?? player,
      previous: null,
      next: trajectory[nextIdx] ?? trajectory[0] ?? player,
      trajectory,
      cursor: 0,
      stepDir: 1,
      trailHazards: [],
      sourceMoves: resolvedMoves,
      isFallback: options?.echoIsFallback ?? !hasCustom,
    };
  }

  return {
    rulesVersion: RULES_VERSION,
    seed,
    mode,
    difficulty,
    mutators,
    chapterId: chapter?.id ?? null,
    chapterTargetSignals: chapter?.targetSignals ?? 0,
    hunterActive,
    playerBrainSnapshot,
    rival,
    rivalCracked: false,
    liveLearner,
    adaptationPeak: initialPressure ? Math.round(initialPressure.intensity * 100) : 0,
    turn: 0,
    player,
    history,
    moves: "",
    signals,
    nextSignal,
    signalStreamIndex: streamIndex,
    nextSignalId,
    echoes: initialEchoes,
    echoPhantom,
    nextEchoId,
    nextEchoSpawnTurn,
    echoSpawnCount,
    monoliths: [],
    pendingMonolith: null,
    nextMonolithId: 1,
    monolithStreamIndex: 0,
    phase: 1,
    score: 0,
    nearMissPot: 0,
    totalPotBanked: 0,
    totalPotLost: 0,
    maxPot: 0,
    maxPotBanked: 0,
    lastPotBanked: 0,
    lastPotLost: 0,
    signalsCollected: 0,
    flow: 1,
    peakFlow: 1,
    resonance: 0,
    resonanceGoal: cfg.baseResonanceGoal,
    shieldsEarned: 0,
    pendingPrism: false,
    shields,
    maxShields,
    rewindsLeft,
    rewindsUsed: 0,
    grazes: 0,
    grazeStreak: 0,
    pulseStreak: 0,
    visitedCorners: cornerBit(player, mutators.gridSize),
    secretsTriggered: [],
    echoesCleared: 0,
    readState: "idle",
    readCooldown: 1,
    pendingReadGuess: null,
    lastReadReveal: null,
    readHits: 0,
    readAttempts: 0,
    readOutsmartStreak: 0,
    status: "playing",
    fatalEchoId: null,
    fatalSwap: false,
    deathCause: null,
    lastEvents: [],
  };
}

export function resolveDestination(
  from: Point,
  action: Action,
  gridSize: GridSize,
  wrapGrid: boolean,
  monoliths?: Monolith[],
): Point | null {
  if (action === "P") return from;
  const delta = DELTAS[action];
  const rawX = from.x + delta.x;
  const rawY = from.y + delta.y;
  let dest: Point;
  if (wrapGrid) {
    dest = {
      x: (rawX + gridSize) % gridSize,
      y: (rawY + gridSize) % gridSize,
    };
  } else {
    if (rawX < 0 || rawX >= gridSize || rawY < 0 || rawY >= gridSize) {
      return null;
    }
    dest = { x: rawX, y: rawY };
  }
  if (monoliths && monoliths.some((m) => sameTile(m.position, dest))) {
    return null;
  }
  return dest;
}

export function step(state: GameState, action: Action): GameState {
  if (state.status !== "playing") return state;

  const { gridSize, wrapGrid, mirrorEcho, twinSignals, purist } = state.mutators;
  const cfg = DIFFICULTY_CONFIGS[state.difficulty];
  const nextPlayer = resolveDestination(state.player, action, gridSize, wrapGrid, state.monoliths);
  if (!nextPlayer) return state;

  const nextTurn = state.turn + 1;
  const nextHistory = [...state.history, nextPlayer];
  const nextMoves = state.moves + action;
  const events: StepEvent[] = [];

  if (action === "P") {
    events.push({ type: "pulse", at: nextPlayer });
  } else {
    events.push({ type: "move", from: state.player, to: nextPlayer, direction: action });
  }

  let nearestPreEchoPos: Point | null = null;
  let nearestPreEchoDist = Infinity;
  for (const e of state.echoes) {
    const d = distance(state.player, e.position, gridSize, wrapGrid);
    if (d < nearestPreEchoDist) {
      nearestPreEchoDist = d;
      nearestPreEchoPos = e.position;
    }
  }
  const legalPreActions: Action[] = ALL_ACTIONS.filter(
    (a) => resolveDestination(state.player, a, gridSize, wrapGrid, state.monoliths) !== null,
  );
  const preOpenExits = (["U", "D", "L", "R"] as const).filter(
    (d) => resolveDestination(state.player, d, gridSize, wrapGrid, state.monoliths) !== null,
  ).length;
  const preEffectiveBrain = computeEffectiveBrain(state.playerBrainSnapshot, state.liveLearner);
  const predictedTopAction =
    state.turn >= 2
      ? getTopPredictedAction({
          player: state.player,
          gridSize,
          wrapGrid,
          prevAction: state.liveLearner.prevAction,
          prevDir: state.liveLearner.prevDir,
          signalPos: state.signals[0]?.position ?? null,
          nearestEchoPos: nearestPreEchoPos,
          nearestEchoDist: nearestPreEchoDist,
          legalActions: legalPreActions,
          brain: preEffectiveBrain,
          learner: state.liveLearner,
          echoes: state.echoes,
          monoliths: state.monoliths,
        })
      : null;

  const wasReadActive = state.readState === "active" && state.pendingReadGuess !== null;
  const activeReadGuess = wasReadActive ? state.pendingReadGuess : null;
  let readHits = state.readHits;
  let readAttempts = state.readAttempts;
  let readOutsmartStreak = state.readOutsmartStreak;
  let lastReadReveal = state.lastReadReveal;
  const chapter = state.mode === "chapter" ? getChapterById(state.chapterId) : null;

  // 1. Advance existing ghosts (committed Living Hunter Ghosts in all levels; calm trails in Zen/Echo)
  const swiftMidpoints = new Map<number, Point>();
  let activeEchoes: Echo[] = state.echoes.map((echo) => {
    if (isHunterEchoKind(echo.kind)) {
      const prevTrail = echo.trail ?? [];
      if (echo.next && echo.next2) {
        swiftMidpoints.set(echo.id, echo.next);
        return {
          ...echo,
          swiftCharge: 0,
          previous: echo.position,
          position: echo.next2,
          next: null,
          next2: null,
          trail: [...prevTrail, echo.position, echo.next].slice(-4),
        };
      }
      const nextPos = echo.next ?? echo.position;
      const nextCharge = echo.kind === "interceptor" ? echo.swiftCharge + 1 : 0;
      return {
        ...echo,
        swiftCharge: nextCharge,
        previous: echo.position,
        position: nextPos,
        next: null,
        next2: null,
        trail: [...prevTrail, echo.position].slice(-4),
      };
    }

    const maxIndex = Math.max(0, nextHistory.length - 1);
    const s1 = advanceEchoHistory(echo.historyIndex, echo.stepDir, maxIndex);
    const pos1 = pointAtHistory(nextHistory, s1.index, echo.mirrored, gridSize) ?? nextPlayer;
    const previews = computeEchoPreviews(
      nextHistory,
      s1.index,
      s1.stepDir,
      echo.kind,
      0,
      echo.mirrored,
      gridSize,
    );
    return {
      ...echo,
      historyIndex: s1.index,
      stepDir: s1.stepDir,
      previous: echo.position,
      position: pos1,
      next: previews.next,
      next2: previews.next2,
    };
  });

  // 1b. Advance Player Echo phantom in Race Your Echo mode
  let nextEchoPhantom: EchoPhantomState | null = state.echoPhantom;
  if (state.mode === "echo" && state.echoPhantom) {
    const ph = state.echoPhantom;
    const maxTraj = Math.max(0, ph.trajectory.length - 1);
    const adv = advanceEchoHistory(ph.cursor, ph.stepDir, maxTraj);
    const newPos = ph.trajectory[adv.index] ?? ph.position;
    const nextAdv = advanceEchoHistory(adv.index, adv.stepDir, maxTraj);
    const nextPreview = ph.trajectory[nextAdv.index] ?? newPos;
    const nextTrail = [ph.position, ...ph.trailHazards.filter((t) => !sameTile(t, newPos))].slice(
      0,
      3,
    );
    nextEchoPhantom = {
      ...ph,
      position: newPos,
      previous: ph.position,
      next: nextPreview,
      cursor: adv.index,
      stepDir: adv.stepDir,
      trailHazards: nextTrail,
    };
  }

  // 2. Spawn a new ghost on dynamically scaled cadence beats
  let nextEchoId = state.nextEchoId;
  let nextEchoSpawnTurn = state.nextEchoSpawnTurn;
  let echoSpawnCount = state.echoSpawnCount;
  const squadProfilePre = state.hunterActive
    ? computeSquadProfile(preEffectiveBrain, state.rival?.brain)
    : null;
  const prePressure = state.hunterActive
    ? computeBackgroundPressure({
        difficulty: state.difficulty,
        turn: nextTurn,
        flow: state.flow,
        signalsCollected: state.signalsCollected,
        recentShieldBreak: false,
        learner: state.liveLearner,
        playerBrain: state.playerBrainSnapshot,
        ...(state.rival ? { rivalGhostLevel: state.rival.ghostLevel } : {}),
      })
    : null;
  const cadenceOffset = chapter
    ? 0
    : (state.mode === "rival" && squadProfilePre ? squadProfilePre.cadenceOffset : 0) +
      (prePressure ? prePressure.cadenceShift : 0);

  if (nextTurn >= state.nextEchoSpawnTurn) {
    const interval = currentEchoInterval(
      state.difficulty,
      state.signalsCollected,
      state.mode,
      cadenceOffset,
      state.chapterId,
    );
    const maxEchoes = currentMaxEchoes(
      state.difficulty,
      gridSize,
      state.signalsCollected,
      state.mode,
      state.chapterId,
    );
    const { delay, fadeEcho } = findNextDelaySlot(activeEchoes, nextTurn, maxEchoes, interval);
    if (fadeEcho) {
      activeEchoes = activeEchoes.filter((e) => e.id !== fadeEcho.id);
      events.push({ type: "echo_fade", at: fadeEcho.position, echoId: fadeEcho.id });
    }

    echoSpawnCount += 1;

    if (state.hunterActive && squadProfilePre) {
      const existingRoles = activeEchoes.map((e) =>
        isHunterEchoKind(e.kind) ? e.kind : ("stalker" as HunterRole),
      );
      const role = chapter
        ? selectChapterSpawnRole(chapter, existingRoles, echoSpawnCount)
        : selectNextHunterRole({
            spawnCount: echoSpawnCount,
            existingRoles,
            squadProfile: squadProfilePre,
            signalsCollected: state.signalsCollected,
            difficulty: state.difficulty,
            isRivalMode: state.mode === "rival",
          });
      const spawnPos = pickHunterSpawnTile({
        seed: state.seed,
        turn: nextTurn,
        delay,
        gridSize,
        wrapGrid,
        player: nextPlayer,
        history: nextHistory,
        echoPositions: activeEchoes.map((e) => e.position),
        monoliths: state.monoliths.map((m) => m.position),
        signals: state.signals.map((s) => s.position),
        mirrored: mirrorEcho,
      });
      const born: Echo = {
        id: nextEchoId,
        kind: role,
        delay,
        historyIndex: Math.max(0, nextTurn - delay),
        stepDir: 1,
        swiftCharge: 0,
        position: spawnPos,
        previous: null,
        next: null,
        next2: null,
        bornTurn: nextTurn,
        mirrored: mirrorEcho,
        intent:
          role === "predictor"
            ? "predict"
            : role === "interceptor"
              ? "guard"
              : role === "herder"
                ? "flank"
                : "trail",
        trail: [],
      };
      nextEchoId += 1;
      activeEchoes.push(born);
      nextEchoSpawnTurn = nextTurn + interval;
      events.push({ type: "echo_spawn", at: spawnPos, echoId: born.id, kind: role });
    } else {
      const spawnIdx = Math.max(0, nextTurn - delay);
      const spawnPos =
        pointAtHistory(nextHistory, spawnIdx, mirrorEcho, gridSize) ?? nextHistory[0] ?? nextPlayer;
      const previews = computeEchoPreviews(
        nextHistory,
        spawnIdx,
        1,
        "standard",
        0,
        mirrorEcho,
        gridSize,
      );
      const born: Echo = {
        id: nextEchoId,
        kind: "standard",
        delay,
        historyIndex: spawnIdx,
        stepDir: 1,
        swiftCharge: 0,
        position: spawnPos,
        previous: null,
        next: previews.next,
        next2: previews.next2,
        bornTurn: nextTurn,
        mirrored: mirrorEcho,
      };
      nextEchoId += 1;
      activeEchoes.push(born);
      nextEchoSpawnTurn = nextTurn + interval;
      events.push({ type: "echo_spawn", at: spawnPos, echoId: born.id, kind: "standard" });
    }
  }

  // 3. Evaluate collisions (direct hit, surge pass-through, head-on swap, or Echo phantom trail)
  const colliding: Array<{ echo: Echo; swap: boolean }> = [];
  for (const echo of activeEchoes) {
    const mid = swiftMidpoints.get(echo.id);
    const direct =
      sameTile(nextPlayer, echo.position) || (mid !== undefined && sameTile(nextPlayer, mid));
    const swap =
      !direct &&
      echo.previous !== null &&
      ((sameTile(state.player, echo.position) && sameTile(nextPlayer, echo.previous)) ||
        (mid !== undefined && sameTile(state.player, mid) && sameTile(nextPlayer, echo.previous)));
    if (direct || swap) {
      colliding.push({ echo, swap });
    }
  }

  if (nextEchoPhantom) {
    const phantomDirect = sameTile(nextPlayer, nextEchoPhantom.position);
    const phantomSwap =
      !phantomDirect &&
      nextEchoPhantom.previous !== null &&
      sameTile(state.player, nextEchoPhantom.position) &&
      sameTile(nextPlayer, nextEchoPhantom.previous);
    const phantomTrail =
      !phantomDirect &&
      !phantomSwap &&
      nextEchoPhantom.trailHazards.some((t) => sameTile(nextPlayer, t));
    if (phantomDirect || phantomSwap || phantomTrail) {
      colliding.push({
        echo: {
          id: 0,
          kind: "standard",
          delay: 0,
          historyIndex: nextEchoPhantom.cursor,
          stepDir: nextEchoPhantom.stepDir,
          swiftCharge: 0,
          position: nextEchoPhantom.position,
          previous: nextEchoPhantom.previous,
          next: nextEchoPhantom.next,
          next2: null,
          bornTurn: 0,
          mirrored: false,
        },
        swap: phantomSwap,
      });
    }
  }

  let score = state.score;
  let nearMissPot = state.nearMissPot;
  let totalPotBanked = state.totalPotBanked;
  let totalPotLost = state.totalPotLost;
  let maxPot = state.maxPot;
  let maxPotBanked = state.maxPotBanked;
  let lastPotBanked = 0;
  let lastPotLost = 0;
  let signalsCollected = state.signalsCollected;
  let flow = state.flow;
  let peakFlow = state.peakFlow;
  let resonance = state.resonance;
  let resonanceGoal = state.resonanceGoal;
  let shieldsEarned = state.shieldsEarned;
  let pendingPrism = state.pendingPrism;
  let shields = state.shields;
  let grazes = state.grazes;
  let grazeStreak = state.grazeStreak;
  let echoesCleared = state.echoesCleared;
  let turnGrazes = 0;
  let recentShieldBreak = false;
  const secretsTriggered: SecretId[] = [...state.secretsTriggered];

  const triggerSecret = (id: SecretId, title: string, bonus: number) => {
    if (secretsTriggered.includes(id)) return;
    secretsTriggered.push(id);
    score += bonus;
    events.push({ type: "secret", id, at: nextPlayer, title, points: bonus });
  };

  if (colliding.length > 0) {
    grazeStreak = 0;
    const first = colliding[0];
    if (state.mode === "zen") {
      const hitIds = new Set(colliding.map((c) => c.echo.id));
      activeEchoes = activeEchoes.filter((e) => !hitIds.has(e.id));
      flow = 1;
      for (const hit of colliding) {
        events.push({ type: "zen_phase", at: nextPlayer, echoId: hit.echo.id });
      }
    } else if (shields > 0) {
      shields -= 1;
      flow = 1;
      recentShieldBreak = true;
      if (nearMissPot > 0) {
        lastPotLost = nearMissPot;
        totalPotLost += nearMissPot;
        nearMissPot = 0;
        events.push({ type: "pot_lost", at: nextPlayer, amount: lastPotLost });
      }
      const hitIds = new Set(colliding.map((c) => c.echo.id));
      activeEchoes = activeEchoes.filter((e) => !hitIds.has(e.id));
      if (hitIds.has(0) && nextEchoPhantom) {
        nextEchoPhantom = { ...nextEchoPhantom, trailHazards: [] };
      }
      echoesCleared += colliding.filter((c) => c.echo.id !== 0).length;
      colliding.forEach((hit, idx) => {
        events.push({
          type: "shield_break",
          at: nextPlayer,
          echoId: hit.echo.id,
          shieldsLeft: shields,
          potLost: idx === 0 ? lastPotLost : 0,
        });
        if (hit.echo.id !== 0) {
          events.push({
            type: "echo_clear",
            at: hit.echo.position,
            echoId: hit.echo.id,
            reason: "shield",
            bonus: 0,
          });
        }
      });
    } else if (first) {
      if (nearMissPot > 0) {
        lastPotLost = nearMissPot;
        totalPotLost += nearMissPot;
        nearMissPot = 0;
        events.push({ type: "pot_lost", at: nextPlayer, amount: lastPotLost });
      }
      let deathCause: DeathCause = "direct";
      if (first.swap) {
        deathCause = "swap";
      } else if (
        first.echo.kind === "swift" ||
        (first.echo.kind === "interceptor" && swiftMidpoints.has(first.echo.id))
      ) {
        deathCause = "swift";
      } else if (first.echo.kind === "inverse") {
        deathCause = "inverse";
      } else {
        const isCorner =
          (state.player.x === 0 || state.player.x === gridSize - 1) &&
          (state.player.y === 0 || state.player.y === gridSize - 1);
        const adjacentThreats = activeEchoes.filter(
          (e) => distance(nextPlayer, e.position, gridSize, wrapGrid) <= 1,
        ).length;
        if (isCorner || adjacentThreats >= 2) {
          deathCause = "cornered";
        } else if (isHunterEchoKind(first.echo.kind)) {
          deathCause = "hunter";
        }
      }

      const finalLearner = recordLiveStep(state.liveLearner, {
        prevPlayer: state.player,
        nextPlayer,
        action,
        gridSize,
        wrapGrid,
        signalPos: state.signals[0]?.position ?? null,
        nearestEchoPos: nearestPreEchoPos,
        nearestEchoDist: nearestPreEchoDist,
        openExits: preOpenExits,
        grazedThisTurn: 0,
        collectedSignalInPar: null,
        predictedTopAction,
      });

      if (activeReadGuess) {
        const hit = action === activeReadGuess.action;
        readAttempts += 1;
        if (hit) {
          readHits += 1;
          readOutsmartStreak = 0;
        } else {
          readOutsmartStreak += 1;
        }
        lastReadReveal = {
          turn: nextTurn,
          predictedAction: activeReadGuess.action,
          predictedPos: activeReadGuess.tile,
          actualAction: action,
          actualPos: nextPlayer,
          hit,
          shieldLost: 0,
          potLost: 0,
          bonusPoints: 0,
          bonusToPot: false,
          penaltyPoints: 0,
          flowBroken: false,
        };
        events.push({
          type: "read_resolved",
          at: nextPlayer,
          predictedAction: activeReadGuess.action,
          predictedPos: activeReadGuess.tile,
          actualAction: action,
          actualPos: nextPlayer,
          hit,
          shieldLost: 0,
          potLost: 0,
          bonusPoints: 0,
          bonusToPot: false,
          penaltyPoints: 0,
        });
      }

      events.push({
        type: "death",
        at: nextPlayer,
        echoId: first.echo.id,
        swap: first.swap,
        potLost: lastPotLost,
      });
      return {
        ...state,
        liveLearner: finalLearner,
        turn: nextTurn,
        player: nextPlayer,
        history: nextHistory,
        moves: nextMoves,
        echoes: activeEchoes,
        echoPhantom: nextEchoPhantom,
        nextEchoId,
        nextEchoSpawnTurn,
        echoSpawnCount,
        nearMissPot,
        totalPotBanked,
        totalPotLost,
        maxPot,
        maxPotBanked,
        lastPotBanked: 0,
        lastPotLost,
        grazeStreak: 0,
        readState: wasReadActive
          ? "resolved"
          : state.readState === "resolved"
            ? "idle"
            : state.readState,
        pendingReadGuess: null,
        lastReadReveal,
        readHits,
        readAttempts,
        readOutsmartStreak,
        status: "dead",
        fatalEchoId: first.echo.id,
        fatalSwap: first.swap,
        deathCause,
        lastEvents: events,
      };
    }
  } else {
    // 4. Echo Graze detection (routes near-miss points into the unbanked bankable pot)
    const grazeTargets: Array<{ id: number; position: Point; previous: Point | null }> = [
      ...activeEchoes.map((e) => ({ id: e.id, position: e.position, previous: e.previous })),
      ...(nextEchoPhantom
        ? [
            {
              id: 0,
              position: nextEchoPhantom.position,
              previous: nextEchoPhantom.previous,
            },
          ]
        : []),
    ];

    for (const echo of grazeTargets) {
      if (turnGrazes >= 2) break;
      const nowAdj = distance(nextPlayer, echo.position, gridSize, wrapGrid) === 1;
      const slipstream =
        echo.previous !== null &&
        sameTile(nextPlayer, echo.previous) &&
        !sameTile(state.player, echo.position);
      const wasAlreadyAdj =
        echo.previous !== null && distance(state.player, echo.previous, gridSize, wrapGrid) === 1;

      if ((nowAdj && !wasAlreadyAdj) || slipstream) {
        turnGrazes += 1;
        grazes += 1;
        const grazePoints = Math.round(5 * flow * cfg.scoreMultiplier);
        nearMissPot += grazePoints;
        maxPot = Math.max(maxPot, nearMissPot);
        resonance += 1;
        events.push({ type: "graze", at: nextPlayer, echoId: echo.id, points: grazePoints });

        if (resonance >= resonanceGoal) {
          resonance -= resonanceGoal;
          if (!purist && state.mode !== "zen" && shields < state.maxShields) {
            shields += 1;
            shieldsEarned += 1;
            resonanceGoal = cfg.baseResonanceGoal + shieldsEarned * cfg.resonanceStep;
            events.push({ type: "shield_gain", shields });
          } else {
            pendingPrism = true;
            const surgePoints = Math.round(15 * flow * cfg.scoreMultiplier);
            nearMissPot += surgePoints;
            maxPot = Math.max(maxPot, nearMissPot);
            events.push({ type: "harmony_surge", at: nextPlayer, points: surgePoints });
          }
        }
      }
    }

    if (turnGrazes > 0) {
      grazeStreak += 1;
      if (grazeStreak >= 3) {
        triggerSecret("ghost_dancer", "GHOST DANCER", 60);
      }
    } else {
      grazeStreak = 0;
    }
  }

  // 4b. Resolve "The Read" (right guess costs a shield or pot; wrong guess pays an outsmart bonus)
  if (activeReadGuess) {
    const hit = action === activeReadGuess.action;
    readAttempts += 1;
    let shieldLost = 0;
    let readPotLost = 0;
    let bonusPoints = 0;
    let bonusToPot = false;
    let penaltyPoints = 0;
    let flowBroken = false;

    if (hit) {
      readHits += 1;
      readOutsmartStreak = 0;
      if (shields > 0 && state.mode !== "zen") {
        shields -= 1;
        shieldLost = 1;
      } else if (nearMissPot > 0) {
        readPotLost = nearMissPot;
        lastPotLost += nearMissPot;
        totalPotLost += nearMissPot;
        nearMissPot = 0;
        events.push({ type: "pot_lost", at: nextPlayer, amount: readPotLost });
      } else {
        if (flow > 1) {
          flow = 1;
          flowBroken = true;
        }
        penaltyPoints = Math.min(score, Math.round(15 * cfg.scoreMultiplier));
        score -= penaltyPoints;
      }
    } else {
      readOutsmartStreak += 1;
      const streakExtra = Math.min(3, readOutsmartStreak - 1) * 4;
      if (signalsCollected > 0) {
        bonusPoints = Math.round((14 * flow + streakExtra) * cfg.scoreMultiplier);
        score += bonusPoints;
      } else {
        // Before banking a first gem, outsmart rewards charge the Near-Miss Pot (requires gem to cash in)
        const potGain = Math.round((20 + streakExtra) * cfg.scoreMultiplier);
        nearMissPot += potGain;
        maxPot = Math.max(maxPot, nearMissPot);
        bonusPoints = potGain;
        bonusToPot = true;
      }
    }

    lastReadReveal = {
      turn: nextTurn,
      predictedAction: activeReadGuess.action,
      predictedPos: activeReadGuess.tile,
      actualAction: action,
      actualPos: nextPlayer,
      hit,
      shieldLost,
      potLost: readPotLost,
      bonusPoints,
      bonusToPot,
      penaltyPoints,
      flowBroken,
    };
    events.push({
      type: "read_resolved",
      at: nextPlayer,
      predictedAction: activeReadGuess.action,
      predictedPos: activeReadGuess.tile,
      actualAction: action,
      actualPos: nextPlayer,
      hit,
      shieldLost,
      potLost: readPotLost,
      bonusPoints,
      bonusToPot,
      penaltyPoints,
    });
  }

  // 5. Secret Easter Eggs
  const pulseStreak = action === "P" ? state.pulseStreak + 1 : 0;
  if (pulseStreak >= 5 && !secretsTriggered.includes("stillness")) {
    resonance = Math.min(resonanceGoal - 1, resonance + 1);
    triggerSecret("stillness", "STILLNESS", 50);
  }

  if (nextMoves.endsWith(KONAMI_SEQUENCE) && !secretsTriggered.includes("konami")) {
    triggerSecret("konami", "SECRET HARMONY", 100);
  }

  const visitedCorners = state.visitedCorners | cornerBit(nextPlayer, gridSize);
  if (visitedCorners === 15 && !secretsTriggered.includes("compass")) {
    triggerSecret("compass", "FOUR CORNERS", 75);
  }

  // 6. Shifting Monoliths lifecycle
  let monoliths: Monolith[] = [];
  for (const mono of state.monoliths) {
    if (mono.turnsLeft <= 1) {
      events.push({ type: "monolith_fade", at: mono.position });
    } else {
      monoliths.push({ ...mono, turnsLeft: mono.turnsLeft - 1 });
    }
  }
  let pendingMonolith = state.pendingMonolith;
  let nextMonolithId = state.nextMonolithId;
  let monolithStreamIndex = state.monolithStreamIndex;

  if (pendingMonolith) {
    if (pendingMonolith.turnsUntil <= 1) {
      const targetPos = pendingMonolith.position;
      const blockedByEntity =
        sameTile(targetPos, nextPlayer) ||
        state.signals.some((s) => sameTile(s.position, targetPos)) ||
        activeEchoes.some((e) => sameTile(e.position, targetPos));
      if (
        !blockedByEntity &&
        isGridConnectedWithout([...monoliths.map((m) => m.position), targetPos], gridSize, wrapGrid)
      ) {
        monoliths.push({
          id: nextMonolithId,
          position: targetPos,
          turnsLeft: MONOLITH_LIFETIME,
        });
        nextMonolithId += 1;
        events.push({ type: "monolith_spawn", at: targetPos });
      }
      pendingMonolith = null;
    } else {
      pendingMonolith = {
        ...pendingMonolith,
        turnsUntil: pendingMonolith.turnsUntil - 1,
      };
    }
  }

  // 7. Signals: pickup, Flow + Overdrive scoring, Prism echo-clear, and Foresight promotion
  let signalStreamIndex = state.signalStreamIndex;
  let nextSignalId = state.nextSignalId;
  let nextSignal = state.nextSignal;
  const remainingSignals: Signal[] = [];
  let collectedSignal: Signal | null = null;
  let collectedInPar: boolean | null = null;

  for (const sig of state.signals) {
    const aged: Signal = { ...sig, turnsSpent: sig.turnsSpent + 1 };
    if (!collectedSignal && sameTile(aged.position, nextPlayer)) {
      collectedSignal = aged;
    } else {
      remainingSignals.push(aged);
    }
  }

  if (collectedSignal) {
    signalsCollected += 1;
    const inPar = collectedSignal.turnsSpent <= collectedSignal.parTurns;
    collectedInPar = inPar;
    flow = inPar ? Math.min(MAX_FLOW, flow + 1) : 1;
    peakFlow = Math.max(peakFlow, flow);
    const overdrive = flow >= OVERDRIVE_FLOW;

    const basePoints = collectedSignal.kind === "prism" ? 25 : 10;
    const overdriveBonus = overdrive ? 1.5 : 1;
    const pickupPoints = Math.round(basePoints * flow * cfg.scoreMultiplier * overdriveBonus);
    const potBanked = nearMissPot;
    if (potBanked > 0) {
      lastPotBanked = potBanked;
      maxPotBanked = Math.max(maxPotBanked, potBanked);
      totalPotBanked += potBanked;
      nearMissPot = 0;
    }
    score += pickupPoints + potBanked;
    events.push({
      type: "signal",
      at: nextPlayer,
      kind: collectedSignal.kind,
      points: pickupPoints,
      potBanked,
      flow,
      inPar,
      overdrive,
    });
    if (potBanked > 0) {
      events.push({ type: "pot_banked", at: nextPlayer, amount: potBanked });
    }

    if (collectedSignal.kind === "prism") {
      if (activeEchoes.length > 0) {
        const oldest = activeEchoes.reduce<Echo | null>(
          (acc, echo) => (!acc || echo.bornTurn < acc.bornTurn ? echo : acc),
          null,
        );
        if (oldest) {
          activeEchoes = activeEchoes.filter((e) => e.id !== oldest.id);
          echoesCleared += 1;
          const clearBonus = Math.round(15 * flow * cfg.scoreMultiplier);
          score += clearBonus;
          events.push({
            type: "echo_clear",
            at: oldest.position,
            echoId: oldest.id,
            reason: "prism",
            bonus: clearBonus,
          });
        }
      }
      if (monoliths.length > 0) {
        monoliths = monoliths
          .map((m) => ({ ...m, turnsLeft: m.turnsLeft - 5 }))
          .filter((m) => {
            if (m.turnsLeft <= 0) {
              events.push({ type: "monolith_fade", at: m.position });
              return false;
            }
            return true;
          });
      }
    }
  }

  let rivalCracked = state.rivalCracked;
  if (state.mode === "rival" && state.rival && !rivalCracked && score >= state.rival.targetScore) {
    rivalCracked = true;
    events.push({
      type: "rival_cracked",
      handle: state.rival.handle,
      targetScore: state.rival.targetScore,
    });
  }

  // 8. Silent background learning & dynamic difficulty pressure update
  const nextLearner = recordLiveStep(state.liveLearner, {
    prevPlayer: state.player,
    nextPlayer,
    action,
    gridSize,
    wrapGrid,
    signalPos: state.signals[0]?.position ?? null,
    nearestEchoPos: nearestPreEchoPos,
    nearestEchoDist: nearestPreEchoDist,
    openExits: preOpenExits,
    grazedThisTurn: turnGrazes,
    collectedSignalInPar: collectedInPar,
    predictedTopAction,
  });

  const effectiveBrain = computeEffectiveBrain(state.playerBrainSnapshot, nextLearner);
  const nextPressure = state.hunterActive
    ? computeBackgroundPressure({
        difficulty: state.difficulty,
        turn: nextTurn,
        flow,
        signalsCollected,
        recentShieldBreak,
        learner: nextLearner,
        playerBrain: state.playerBrainSnapshot,
        ...(state.rival ? { rivalGhostLevel: state.rival.ghostLevel } : {}),
      })
    : { intensity: 0, cadenceShift: 0, predictionWeight: 0 };

  const adaptationPeak = Math.max(state.adaptationPeak, Math.round(nextPressure.intensity * 100));

  if (chapter && signalsCollected >= state.chapterTargetSignals) {
    events.push({
      type: "chapter_clear",
      chapterId: chapter.id,
      score,
      turns: nextTurn,
    });
    return {
      ...state,
      liveLearner: nextLearner,
      adaptationPeak,
      turn: nextTurn,
      player: nextPlayer,
      history: nextHistory,
      moves: nextMoves,
      signals: remainingSignals,
      nextSignal,
      signalStreamIndex,
      nextSignalId,
      echoes: activeEchoes,
      echoPhantom: nextEchoPhantom,
      nextEchoId,
      nextEchoSpawnTurn,
      echoSpawnCount,
      monoliths,
      pendingMonolith,
      nextMonolithId,
      monolithStreamIndex,
      score,
      nearMissPot,
      totalPotBanked,
      totalPotLost,
      maxPot,
      maxPotBanked,
      lastPotBanked,
      lastPotLost,
      signalsCollected,
      flow,
      peakFlow,
      resonance,
      resonanceGoal,
      shieldsEarned,
      pendingPrism,
      shields,
      grazes,
      grazeStreak,
      pulseStreak,
      visitedCorners,
      secretsTriggered,
      echoesCleared,
      readState: wasReadActive
        ? "resolved"
        : state.readState === "resolved"
          ? "idle"
          : state.readState,
      pendingReadGuess: null,
      lastReadReveal,
      readHits,
      readAttempts,
      readOutsmartStreak,
      status: "won",
      fatalEchoId: null,
      fatalSwap: false,
      deathCause: null,
      lastEvents: events,
    };
  }

  const nextPhase = phaseForState(signalsCollected, state.difficulty, state.mode);
  if (nextPhase > state.phase) {
    events.push({ type: "phase_shift", phase: nextPhase, name: phaseName(nextPhase) });
  }

  const monolithTriggerMod = state.difficulty === "hard" ? 5 : 6;
  const chapterMonolithMax = chapter ? (chapter.enableMonoliths ? 1 : 0) : cfg.monolithMax;
  const monolithAllowed =
    state.mode !== "zen" &&
    state.mode !== "echo" &&
    chapterMonolithMax > 0 &&
    (nextPhase >= 2 ||
      (state.mode === "rival" && nextTurn >= 15) ||
      Boolean(chapter?.enableMonoliths && nextTurn >= 10)) &&
    !pendingMonolith &&
    monoliths.length < chapterMonolithMax &&
    nextTurn % monolithTriggerMod === 0;

  if (monolithAllowed) {
    const monoPos = pickMonolithTile(
      state.seed,
      monolithStreamIndex,
      nextPlayer,
      remainingSignals,
      nextSignal,
      monoliths,
      state.mutators,
      state.hunterActive
        ? {
            effectiveBrain,
            rivalBrain: state.rival?.brain ?? null,
            learner: nextLearner,
          }
        : undefined,
    );
    monolithStreamIndex += 1;
    if (monoPos) {
      pendingMonolith = { position: monoPos, turnsUntil: 2 };
    }
  }

  const desiredSignals = twinSignals ? 2 : 1;
  const monolithTiles = [
    ...monoliths.map((m) => m.position),
    ...(pendingMonolith ? [pendingMonolith.position] : []),
  ];
  const adaptiveSignalCtx: AdaptivePickContext | undefined = state.hunterActive
    ? {
        effectiveBrain,
        rivalBrain: state.rival?.brain ?? null,
        recentShieldBreak,
        flow,
      }
    : undefined;

  const runHunterPlanning = (sigs: Signal[], previewSig: Point | null) => {
    if (!state.hunterActive) return;
    const hunterInputs: HunterEchoInput[] = [];
    for (const e of activeEchoes) {
      if (isHunterEchoKind(e.kind)) {
        hunterInputs.push({
          id: e.id,
          role: e.kind,
          position: e.position,
          previous: e.previous,
          swiftCharge: e.swiftCharge,
          bornTurn: e.bornTurn,
        });
      }
    }
    if (hunterInputs.length === 0) return;

    const squadProfile = computeSquadProfile(effectiveBrain, state.rival?.brain);
    const planned = planHunterSquadMoves({
      seed: state.seed,
      turn: nextTurn,
      gridSize,
      wrapGrid,
      player: nextPlayer,
      history: nextHistory,
      signals: sigs,
      nextSignal: previewSig,
      monoliths,
      echoes: hunterInputs,
      learner: nextLearner,
      effectiveBrain,
      squadProfile,
      pressure: nextPressure,
      phase: nextPhase,
      difficulty: state.difficulty,
      isRivalMode: state.mode === "rival",
    });

    activeEchoes = activeEchoes.map((e) => {
      const plan = planned.get(e.id);
      if (!plan) return e;
      return {
        ...e,
        next: plan.next,
        next2: plan.next2,
        intent: plan.intent,
      };
    });
  };

  runHunterPlanning(remainingSignals, nextSignal);

  const previewStateForUpcoming: GameState = {
    ...state,
    liveLearner: nextLearner,
    turn: nextTurn,
    player: nextPlayer,
    history: nextHistory,
    echoes: activeEchoes,
    monoliths,
    signals: remainingSignals,
    nextEchoSpawnTurn,
    echoSpawnCount,
    signalsCollected,
  };
  const upcomingTile = upcomingEchoSpawn(previewStateForUpcoming).tile;

  let signalsChanged = false;
  while (remainingSignals.length < desiredSignals) {
    const occupied = remainingSignals.map((s) => s.position);
    const blockedArrival = projectedEchoTiles(activeEchoes, nextHistory, gridSize, 2);

    let chosenPos: Point | null = null;
    if (
      nextSignal &&
      !sameTile(nextSignal, nextPlayer) &&
      !monolithTiles.some((tile) => sameTile(tile, nextSignal as Point)) &&
      !occupied.some((tile) => sameTile(tile, nextSignal as Point)) &&
      !blockedArrival.some((tile) => sameTile(tile, nextSignal as Point))
    ) {
      chosenPos = nextSignal;
      nextSignal = null;
    } else {
      chosenPos = pickFromStream(
        state.seed,
        signalStreamIndex,
        nextPlayer,
        activeEchoes,
        nextHistory,
        occupied,
        monolithTiles,
        upcomingTile,
        state.mutators,
        adaptiveSignalCtx,
      );
      signalStreamIndex += 1;
    }

    if (!chosenPos) break;

    const totalIssued = signalsCollected + remainingSignals.length + 1;
    const makePrism =
      pendingPrism ||
      (recentShieldBreak && state.hunterActive && !purist && signalsCollected >= 2) ||
      (totalIssued > 0 && totalIssued % cfg.prismCadence === 0 && !purist);
    if (pendingPrism) pendingPrism = false;

    remainingSignals.push({
      id: nextSignalId,
      position: chosenPos,
      kind: makePrism ? "prism" : "standard",
      parTurns: parForTarget(nextPlayer, chosenPos, gridSize, wrapGrid, state.difficulty),
      turnsSpent: 0,
    });
    nextSignalId += 1;
    signalsChanged = true;
  }

  if (
    !nextSignal ||
    sameTile(nextSignal, nextPlayer) ||
    monolithTiles.some((tile) => sameTile(tile, nextSignal as Point)) ||
    remainingSignals.some((s) => sameTile(s.position, nextSignal as Point))
  ) {
    nextSignal = pickFromStream(
      state.seed,
      signalStreamIndex,
      nextPlayer,
      activeEchoes,
      nextHistory,
      remainingSignals.map((s) => s.position),
      monolithTiles,
      upcomingTile,
      state.mutators,
      adaptiveSignalCtx,
    );
    signalStreamIndex += 1;
  }

  if (signalsChanged && state.hunterActive) {
    runHunterPlanning(remainingSignals, nextSignal);
  }

  // 9. Advance Predictor Read cycle (1-turn warning -> secret hidden guess commit -> post-move reveal)
  const readAllowed = state.hunterActive && (!chapter || chapter.enableRead);
  const predictorEcho = readAllowed
    ? (activeEchoes.find((e) => e.kind === "predictor") ?? null)
    : null;
  let nextReadState: ReadPhase = "idle";
  let nextReadCooldown = 1;
  let nextPendingReadGuess: ReadGuess | null = null;

  if (!predictorEcho) {
    nextReadState = wasReadActive ? "resolved" : "idle";
    nextReadCooldown = 1;
    nextPendingReadGuess = null;
  } else if (wasReadActive) {
    nextReadState = "resolved";
    nextReadCooldown = 2;
    nextPendingReadGuess = null;
  } else if (state.readState === "warning") {
    let nearestPostPos: Point | null = null;
    let nearestPostDist = Infinity;
    for (const e of activeEchoes) {
      const d = distance(nextPlayer, e.position, gridSize, wrapGrid);
      if (d < nearestPostDist) {
        nearestPostDist = d;
        nearestPostPos = e.position;
      }
    }
    const legalPostActions: Action[] = ALL_ACTIONS.filter(
      (a) => resolveDestination(nextPlayer, a, gridSize, wrapGrid, monoliths) !== null,
    );
    const prediction = computeReadPrediction({
      player: nextPlayer,
      gridSize,
      wrapGrid,
      signalPos: remainingSignals[0]?.position ?? null,
      nearestEchoPos: nearestPostPos,
      nearestEchoDist: nearestPostDist,
      legalActions: legalPostActions,
      brain: effectiveBrain,
      learner: nextLearner,
      echoes: activeEchoes,
      monoliths,
    });
    if (prediction) {
      nextReadState = "active";
      nextReadCooldown = 0;
      nextPendingReadGuess = prediction;
    } else {
      nextReadState = "idle";
      nextReadCooldown = 1;
      nextPendingReadGuess = null;
    }
  } else if (state.readState === "resolved") {
    nextReadState = "idle";
    nextReadCooldown = state.readCooldown;
    nextPendingReadGuess = null;
  } else if (state.readCooldown <= 1) {
    nextReadState = "warning";
    nextReadCooldown = 0;
    nextPendingReadGuess = null;
    events.push({ type: "read_warning", at: predictorEcho.position });
  } else {
    nextReadState = "idle";
    nextReadCooldown = state.readCooldown - 1;
    nextPendingReadGuess = null;
  }

  return {
    ...state,
    rivalCracked,
    liveLearner: nextLearner,
    adaptationPeak,
    turn: nextTurn,
    player: nextPlayer,
    history: nextHistory,
    moves: nextMoves,
    signals: remainingSignals,
    nextSignal,
    signalStreamIndex,
    nextSignalId,
    echoes: activeEchoes,
    echoPhantom: nextEchoPhantom,
    nextEchoId,
    nextEchoSpawnTurn,
    echoSpawnCount,
    monoliths,
    pendingMonolith,
    nextMonolithId,
    monolithStreamIndex,
    phase: nextPhase,
    score,
    nearMissPot,
    totalPotBanked,
    totalPotLost,
    maxPot,
    maxPotBanked,
    lastPotBanked,
    lastPotLost,
    signalsCollected,
    flow,
    peakFlow,
    resonance,
    resonanceGoal,
    shieldsEarned,
    pendingPrism,
    shields,
    grazes,
    grazeStreak,
    pulseStreak,
    visitedCorners,
    secretsTriggered,
    echoesCleared,
    readState: nextReadState,
    readCooldown: nextReadCooldown,
    pendingReadGuess: nextPendingReadGuess,
    lastReadReveal,
    readHits,
    readAttempts,
    readOutsmartStreak,
    status: "playing",
    fatalEchoId: null,
    fatalSwap: false,
    deathCause: null,
    lastEvents: events,
  };
}

export function getDangerMap(state: GameState): Record<Action, DangerInfo> {
  const result = {} as Record<Action, DangerInfo>;
  for (const action of ALL_ACTIONS) {
    const rawDest = resolveDestination(
      state.player,
      action,
      state.mutators.gridSize,
      state.mutators.wrapGrid,
    );
    const hitMonolith =
      rawDest !== null && state.monoliths.some((m) => sameTile(m.position, rawDest));
    const dest = hitMonolith ? null : rawDest;
    if (!dest) {
      result[action] = {
        blocked: true,
        monolith: hitMonolith,
        lethal: false,
        shieldHit: false,
        swap: false,
        echoId: null,
        target: rawDest,
      };
      continue;
    }
    const simulated = step(state, action);
    const deathEvt = simulated.lastEvents.find((e) => e.type === "death");
    const shieldEvt = simulated.lastEvents.find((e) => e.type === "shield_break");
    const zenEvt = simulated.lastEvents.find((e) => e.type === "zen_phase");
    result[action] = {
      blocked: false,
      monolith: false,
      lethal: Boolean(deathEvt),
      shieldHit: Boolean(shieldEvt || zenEvt),
      swap: deathEvt?.type === "death" ? deathEvt.swap : false,
      echoId:
        deathEvt?.type === "death"
          ? deathEvt.echoId
          : shieldEvt?.type === "shield_break"
            ? shieldEvt.echoId
            : zenEvt?.type === "zen_phase"
              ? zenEvt.echoId
              : null,
      target: dest,
    };
  }
  return result;
}

export function getEchoTrail(state: GameState, echo: Echo, length = 3): Point[] {
  if (isHunterEchoKind(echo.kind)) {
    const t = echo.trail ?? [];
    return t.slice(Math.max(0, t.length - length));
  }
  const trail: Point[] = [];
  for (let offset = length; offset >= 1; offset--) {
    const idx = echo.historyIndex - offset * echo.stepDir;
    if (idx >= 0 && idx < state.history.length) {
      const pt = pointAtHistory(state.history, idx, echo.mirrored, state.mutators.gridSize);
      if (pt) trail.push(pt);
    }
  }
  return trail;
}

export function swipeDirection(dx: number, dy: number, threshold = 24): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U";
}

export function dailySeed(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

const DAILY_EPOCH_MS = Date.UTC(2026, 11, 1);

export function dailyNumber(seedDate: string): number {
  const parsed = Date.parse(`${seedDate}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.floor((parsed - DAILY_EPOCH_MS) / 86_400_000) + 1);
}

export function bestScore(previous: number, score: number): number {
  return Math.max(previous, score);
}

export function isValidActionChar(char: string): char is Action {
  return char === "U" || char === "D" || char === "L" || char === "R" || char === "P";
}
