export type GridPoint = { x: number; y: number };
export type MoveDir = "U" | "D" | "L" | "R";
export type MoveAction = MoveDir | "P";

export type AvatarGlyph = "diamond" | "orbit" | "prism" | "wave" | "hex" | "crown";

export const AVATAR_GLYPHS: readonly { id: AvatarGlyph; label: string }[] = [
  { id: "diamond", label: "Diamond" },
  { id: "orbit", label: "Orbit" },
  { id: "prism", label: "Prism" },
  { id: "wave", label: "Wave" },
  { id: "hex", label: "Hex" },
  { id: "crown", label: "Crown" },
];

export const AVATAR_HUES: readonly { hue: number; name: string }[] = [
  { hue: 184, name: "Cyan" },
  { hue: 346, name: "Rose" },
  { hue: 132, name: "Signal" },
  { hue: 82, name: "Gold" },
  { hue: 285, name: "Violet" },
  { hue: 28, name: "Ember" },
];

export type ArchetypeId =
  "uncalibrated" | "sprinter" | "dancer" | "perimeter" | "tactician" | "weaver" | "architect";

export type DeathCause = "direct" | "swap" | "swift" | "inverse" | "hunter" | "cornered";

export type BrainTraits = {
  aggression: number; // 0..1: direct par-chasing speed toward signals
  patience: number; // 0..1: pulse mastery & deliberate timing
  risk: number; // 0..1: graze appetite & close-quarters weaving
  centerBias: number; // 0..1: 0 = perimeter/wall runner, 1 = center dominant
  unpredictability: number; // 0..1: entropy & orbit reversals
  adaptation: number; // 0..1: sustained high flow & survival vs hunter pressure
};

export type PlayerBrain = {
  version: 2;
  runsAnalyzed: number;
  totalTurns: number;
  archetype: ArchetypeId;
  traits: BrainTraits;
  /** 36-element canonical 6x6 visitation heatmap (values normalized 0..1) */
  heatmap: number[];
  /** 4-element directional bias [U, D, L, R] summing to 1 */
  dirBias: [number, number, number, number];
  /** Signed orbit bias: -1 (counter-clockwise) .. +1 (clockwise) */
  orbitBias: number;
  /** 5x5 Markov transition matrix: prevAction (U,D,L,R,P) -> nextAction (U,D,L,R,P) */
  transitions: number[];
  /** 4x5 dodge reflex matrix: threatDir (U,D,L,R) -> playerAction (U,D,L,R,P) */
  dodgeResponse: number[];
  /** Exponentially decayed death-cause profile */
  deathCauses: Record<DeathCause, number>;
  avgScore: number;
  avgTurns: number;
  avgPeakFlow: number;
  parRate: number;
  pulseRate: number;
  grazePer10: number;
};

export type ActionCounts5 = [number, number, number, number, number]; // U, D, L, R, P

export type LiveRunLearner = {
  heatmap: number[]; // 36 counts on canonical 6x6
  dirCounts: [number, number, number, number];
  cwTurns: number;
  ccwTurns: number;
  transitions: number[]; // 25 raw counts
  dodgeCounts: number[]; // 20 raw counts
  parHits: number;
  parTotal: number;
  pulses: number;
  turns: number;
  grazes: number;
  centerSteps: number;
  prevAction: MoveAction | null;
  prevDir: MoveDir | null;
  predictability: number; // 0..1 rolling estimate
  predictionHits: number;
  predictionSamples: number;
  /** Phase 2 Context Predictor state (recency-decayed, pure deterministic counting) */
  recentActions: MoveAction[];
  ngram3: Record<string, ActionCounts5>;
  ngram2: Record<string, ActionCounts5>;
  ngram1: Record<string, ActionCounts5>;
  gemDirCounts: Record<string, ActionCounts5>;
  axisPref: [number, number]; // [horizontal-first, vertical-first] on diagonal gem vectors
  threatActionCounts: Record<string, ActionCounts5>;
  dodgeRelCounts: ActionCounts5; // [away, perpCW, perpCCW, toward, pulse]
  cornerCounts: ActionCounts5; // [U, D, L, R, P] when cornered / low exits near ghost
  contextCounts: Record<string, ActionCounts5>; // `${last1}|${gemDir}|${threatTag}`
  gemApproachAligned: number;
  gemApproachOpportunities: number;
};

export type RivalProfile = {
  playerId: string;
  handle: string;
  avatarGlyph: AvatarGlyph;
  avatarHue: number;
  bio: string;
  archetype: ArchetypeId;
  ghostLevel: number;
  targetScore: number;
  bestScore: number;
  ghostWins: number;
  ghostLosses: number;
  brain: PlayerBrain;
};

export type ArchetypeMeta = {
  id: ArchetypeId;
  name: string;
  shortName: string;
  tagline: string;
  ghostStyle: string;
  accentHue: number;
};

export const ARCHETYPE_META: Record<ArchetypeId, ArchetypeMeta> = {
  uncalibrated: {
    id: "uncalibrated",
    name: "Fresh Signal",
    shortName: "Fresh",
    tagline: "Play your first run so your Ghost can start learning how you move.",
    ghostStyle: "Balanced patrol that studies your opening turns",
    accentHue: 184,
  },
  sprinter: {
    id: "sprinter",
    name: "Overdrive Sprinter",
    shortName: "Sprinter",
    tagline: "Relentless par-chaser who cuts straight lines to every signal.",
    ghostStyle: "High-tempo interceptors & charged surge rushes",
    accentHue: 82,
  },
  dancer: {
    id: "dancer",
    name: "Ghost Dancer",
    shortName: "Dancer",
    tagline: "Thrives on razor-thin grazes and living inside the danger zone.",
    ghostStyle: "Tight-orbit stalkers & close-range ambush flankers",
    accentHue: 346,
  },
  perimeter: {
    id: "perimeter",
    name: "Perimeter Drift",
    shortName: "Perimeter",
    tagline: "Carves clean loops along outer lanes and corner corridors.",
    ghostStyle: "Pincher squad that walls off edge highways & corners",
    accentHue: 215,
  },
  tactician: {
    id: "tactician",
    name: "Stillness Tactician",
    shortName: "Tactician",
    tagline: "Uses Pulse with surgical patience to let chaos glide past.",
    ghostStyle: "Chokepoint herders & patient center lockdowns",
    accentHue: 285,
  },
  weaver: {
    id: "weaver",
    name: "Chaos Weaver",
    shortName: "Weaver",
    tagline: "Constantly breaks rhythm and flips orbit to dodge prediction.",
    ghostStyle: "Split-angle predictors & multi-lane crossfire",
    accentHue: 145,
  },
  architect: {
    id: "architect",
    name: "Grid Architect",
    shortName: "Architect",
    tagline: "Balanced mastery across tempo, geometry, and late-phase survival.",
    ghostStyle: "Full-spectrum coordinated hunter net",
    accentHue: 184,
  },
};

export type RunTelemetry = {
  score: number;
  turns: number;
  signalsCollected: number;
  peakFlow: number;
  grazes: number;
  learner: LiveRunLearner;
  deathCause: DeathCause | null;
  adaptationPeak: number;
};

export type RunInsight = {
  headline: string;
  detail: string;
  focusTag: string;
  learnedHabit: string;
};

export type PredictContextEcho = {
  position: GridPoint;
  previous: GridPoint | null;
  next: GridPoint | null;
  next2: GridPoint | null;
};

const ACTION_INDEX: Record<MoveAction, number> = { U: 0, D: 1, L: 2, R: 3, P: 4 };
const DIR_INDEX: Record<MoveDir, number> = { U: 0, D: 1, L: 2, R: 3 };
const INDEX_TO_ACTION: readonly MoveAction[] = ["U", "D", "L", "R", "P"];

const CONTEXT_DECAY_GLOBAL = 0.92;
const CONTEXT_DECAY_LOCAL = 0.78;
const PRUNE_MIN_SUM = 0.015;

const DIR_DELTAS: Record<MoveDir, GridPoint> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function emptyCounts5(): ActionCounts5 {
  return [0, 0, 0, 0, 0];
}

function sumCounts5(row: readonly number[] | undefined): number {
  if (!row) return 0;
  return (row[0] ?? 0) + (row[1] ?? 0) + (row[2] ?? 0) + (row[3] ?? 0) + (row[4] ?? 0);
}

function decayRow5(row: readonly number[] | undefined, factor: number): ActionCounts5 {
  if (!row) return emptyCounts5();
  return [
    round4((row[0] ?? 0) * factor),
    round4((row[1] ?? 0) * factor),
    round4((row[2] ?? 0) * factor),
    round4((row[3] ?? 0) * factor),
    round4((row[4] ?? 0) * factor),
  ];
}

function decayCountMap(
  map: Record<string, ActionCounts5>,
  factor: number,
): Record<string, ActionCounts5> {
  const next: Record<string, ActionCounts5> = {};
  for (const [k, row] of Object.entries(map)) {
    const decayed = decayRow5(row, factor);
    if (sumCounts5(decayed) >= PRUNE_MIN_SUM) {
      next[k] = decayed;
    }
  }
  return next;
}

function bumpMapCount(
  map: Record<string, ActionCounts5>,
  key: string,
  actionIdx: number,
): Record<string, ActionCounts5> {
  const row = decayRow5(map[key], CONTEXT_DECAY_LOCAL);
  row[actionIdx] = round4((row[actionIdx] ?? 0) + 1);
  return {
    ...map,
    [key]: row,
  };
}

function signedGridDelta(
  from: GridPoint,
  to: GridPoint,
  gridSize: number,
  wrapGrid: boolean,
): GridPoint {
  let dx = to.x - from.x;
  let dy = to.y - from.y;
  if (wrapGrid && gridSize > 0) {
    if (dx > gridSize / 2) dx -= gridSize;
    else if (dx < -gridSize / 2) dx += gridSize;
    if (dy > gridSize / 2) dy -= gridSize;
    else if (dy < -gridSize / 2) dy += gridSize;
  }
  return { x: dx, y: dy };
}

export function relativeGemDirection(
  player: GridPoint,
  signalPos: GridPoint | null,
  gridSize = 6,
  wrapGrid = false,
): string {
  if (!signalPos) return "NONE";
  const { x: dx, y: dy } = signedGridDelta(player, signalPos, gridSize, wrapGrid);
  if (dx === 0 && dy === 0) return "NONE";
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  if (sx === 0 && sy < 0) return "N";
  if (sx > 0 && sy < 0) return "NE";
  if (sx > 0 && sy === 0) return "E";
  if (sx > 0 && sy > 0) return "SE";
  if (sx === 0 && sy > 0) return "S";
  if (sx < 0 && sy > 0) return "SW";
  if (sx < 0 && sy === 0) return "W";
  return "NW";
}

function threatDistanceBand(dist: number): "near" | "mid" | "far" {
  if (dist <= 2) return "near";
  if (dist <= 4) return "mid";
  return "far";
}

function relativeDodgeBucket(threatDir: MoveDir, action: MoveAction): number {
  if (action === "P") return 4;
  const opp: Record<MoveDir, MoveDir> = { U: "D", D: "U", L: "R", R: "L" };
  const cw: Record<MoveDir, MoveDir> = { U: "R", R: "D", D: "L", L: "U" };
  const ccw: Record<MoveDir, MoveDir> = { U: "L", L: "D", D: "R", R: "U" };
  if (action === opp[threatDir]) return 0; // away
  if (action === cw[threatDir]) return 1; // perpendicular CW
  if (action === ccw[threatDir]) return 2; // perpendicular CCW
  return 3; // toward
}

function stepDestForAction(
  from: GridPoint,
  action: MoveAction,
  gridSize: number,
  wrapGrid: boolean,
): GridPoint | null {
  if (action === "P") return from;
  const d = DIR_DELTAS[action];
  const rx = from.x + d.x;
  const ry = from.y + d.y;
  if (wrapGrid) {
    return {
      x: (rx + gridSize) % gridSize,
      y: (ry + gridSize) % gridSize,
    };
  }
  if (rx < 0 || rx >= gridSize || ry < 0 || ry >= gridSize) return null;
  return { x: rx, y: ry };
}

function gridManhattan(a: GridPoint, b: GridPoint, gridSize: number, wrapGrid: boolean): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (!wrapGrid) return dx + dy;
  return Math.min(dx, gridSize - dx) + Math.min(dy, gridSize - dy);
}

export function canonicalIndex(point: GridPoint, gridSize: number): number {
  const cx = Math.max(0, Math.min(5, Math.floor((point.x / Math.max(1, gridSize)) * 6)));
  const cy = Math.max(0, Math.min(5, Math.floor((point.y / Math.max(1, gridSize)) * 6)));
  return cy * 6 + cx;
}

export function isCenterTile(point: GridPoint, gridSize: number): boolean {
  const margin = gridSize >= 6 ? 1 : 0;
  return (
    point.x > margin &&
    point.x < gridSize - 1 - margin &&
    point.y > margin &&
    point.y < gridSize - 1 - margin
  );
}

export function isEdgeTile(point: GridPoint, gridSize: number): boolean {
  return point.x === 0 || point.y === 0 || point.x === gridSize - 1 || point.y === gridSize - 1;
}

function defaultUniformTransitions(): number[] {
  // Slight prior toward movement over pulse
  const row = [0.22, 0.22, 0.22, 0.22, 0.12];
  return [...row, ...row, ...row, ...row, ...row];
}

function defaultDodgeResponse(): number[] {
  // For threat coming from U(0), D(1), L(2), R(3): naturally favor moving away / perpendicular
  return [
    0.05,
    0.35,
    0.25,
    0.25,
    0.1, // Threat U -> dodge D/L/R
    0.35,
    0.05,
    0.25,
    0.25,
    0.1, // Threat D -> dodge U/L/R
    0.25,
    0.25,
    0.05,
    0.35,
    0.1, // Threat L -> dodge R/U/D
    0.25,
    0.25,
    0.35,
    0.05,
    0.1, // Threat R -> dodge L/U/D
  ];
}

export function createDefaultBrain(): PlayerBrain {
  return {
    version: 2,
    runsAnalyzed: 0,
    totalTurns: 0,
    archetype: "uncalibrated",
    traits: {
      aggression: 0.5,
      patience: 0.35,
      risk: 0.35,
      centerBias: 0.5,
      unpredictability: 0.5,
      adaptation: 0.4,
    },
    heatmap: Array.from({ length: 36 }, () => 0.25),
    dirBias: [0.25, 0.25, 0.25, 0.25],
    orbitBias: 0,
    transitions: defaultUniformTransitions(),
    dodgeResponse: defaultDodgeResponse(),
    deathCauses: {
      direct: 0,
      swap: 0,
      swift: 0,
      inverse: 0,
      hunter: 0,
      cornered: 0,
    },
    avgScore: 0,
    avgTurns: 0,
    avgPeakFlow: 1,
    parRate: 0.5,
    pulseRate: 0.1,
    grazePer10: 0,
  };
}

export function createLiveLearner(): LiveRunLearner {
  return {
    heatmap: Array.from({ length: 36 }, () => 0),
    dirCounts: [0, 0, 0, 0],
    cwTurns: 0,
    ccwTurns: 0,
    transitions: Array.from({ length: 25 }, () => 0),
    dodgeCounts: Array.from({ length: 20 }, () => 0),
    parHits: 0,
    parTotal: 0,
    pulses: 0,
    turns: 0,
    grazes: 0,
    centerSteps: 0,
    prevAction: null,
    prevDir: null,
    predictability: 0.35,
    predictionHits: 0,
    predictionSamples: 0,
    recentActions: [],
    ngram3: {},
    ngram2: {},
    ngram1: {},
    gemDirCounts: {},
    axisPref: [0, 0],
    threatActionCounts: {},
    dodgeRelCounts: emptyCounts5(),
    cornerCounts: emptyCounts5(),
    contextCounts: {},
    gemApproachAligned: 0,
    gemApproachOpportunities: 0,
  };
}

export function sanitizeBrain(raw: unknown): PlayerBrain {
  const fallback = createDefaultBrain();
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Partial<PlayerBrain>;

  const heatmap =
    Array.isArray(obj.heatmap) && obj.heatmap.length === 36
      ? obj.heatmap.map((v) => round3(clamp01(Number(v))))
      : fallback.heatmap;

  const rawDir = Array.isArray(obj.dirBias) && obj.dirBias.length === 4 ? obj.dirBias : null;
  const dirSum = rawDir ? rawDir.reduce((a, b) => a + Math.max(0, Number(b) || 0), 0) : 0;
  const dirBias: [number, number, number, number] =
    rawDir && dirSum > 0
      ? [
          round3(Math.max(0, Number(rawDir[0]) || 0) / dirSum),
          round3(Math.max(0, Number(rawDir[1]) || 0) / dirSum),
          round3(Math.max(0, Number(rawDir[2]) || 0) / dirSum),
          round3(Math.max(0, Number(rawDir[3]) || 0) / dirSum),
        ]
      : fallback.dirBias;

  const transitions =
    Array.isArray(obj.transitions) && obj.transitions.length === 25
      ? obj.transitions.map((v) => round3(clamp01(Number(v))))
      : fallback.transitions;

  const dodgeResponse =
    Array.isArray(obj.dodgeResponse) && obj.dodgeResponse.length === 20
      ? obj.dodgeResponse.map((v) => round3(clamp01(Number(v))))
      : fallback.dodgeResponse;

  const traits: BrainTraits = {
    aggression: round3(clamp01(Number(obj.traits?.aggression ?? fallback.traits.aggression))),
    patience: round3(clamp01(Number(obj.traits?.patience ?? fallback.traits.patience))),
    risk: round3(clamp01(Number(obj.traits?.risk ?? fallback.traits.risk))),
    centerBias: round3(clamp01(Number(obj.traits?.centerBias ?? fallback.traits.centerBias))),
    unpredictability: round3(
      clamp01(Number(obj.traits?.unpredictability ?? fallback.traits.unpredictability)),
    ),
    adaptation: round3(clamp01(Number(obj.traits?.adaptation ?? fallback.traits.adaptation))),
  };

  const runsAnalyzed = Math.max(0, Math.floor(Number(obj.runsAnalyzed) || 0));
  const validArchetypes = new Set<ArchetypeId>(Object.keys(ARCHETYPE_META) as ArchetypeId[]);
  const rawArch = obj.archetype as ArchetypeId | undefined;
  const archetype =
    rawArch && validArchetypes.has(rawArch) ? rawArch : classifyArchetype(traits, runsAnalyzed);

  return {
    version: 2,
    runsAnalyzed,
    totalTurns: Math.max(0, Math.floor(Number(obj.totalTurns) || 0)),
    archetype,
    traits,
    heatmap,
    dirBias,
    orbitBias: round3(Math.max(-1, Math.min(1, Number(obj.orbitBias) || 0))),
    transitions,
    dodgeResponse,
    deathCauses: {
      direct: Math.max(0, Number(obj.deathCauses?.direct) || 0),
      swap: Math.max(0, Number(obj.deathCauses?.swap) || 0),
      swift: Math.max(0, Number(obj.deathCauses?.swift) || 0),
      inverse: Math.max(0, Number(obj.deathCauses?.inverse) || 0),
      hunter: Math.max(0, Number(obj.deathCauses?.hunter) || 0),
      cornered: Math.max(0, Number(obj.deathCauses?.cornered) || 0),
    },
    avgScore: Math.max(0, Math.round(Number(obj.avgScore) || 0)),
    avgTurns: Math.max(0, Math.round(Number(obj.avgTurns) || 0)),
    avgPeakFlow: Math.max(1, round3(Number(obj.avgPeakFlow) || 1)),
    parRate: round3(clamp01(Number(obj.parRate ?? 0.5))),
    pulseRate: round3(clamp01(Number(obj.pulseRate ?? 0.1))),
    grazePer10: Math.max(0, round3(Number(obj.grazePer10) || 0)),
  };
}

function relativeThreatDirection(
  player: GridPoint,
  threat: GridPoint,
  gridSize = 6,
  wrapGrid = false,
): MoveDir {
  const { x: dx, y: dy } = signedGridDelta(player, threat, gridSize, wrapGrid);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "R" : "L";
  }
  return dy >= 0 ? "D" : "U";
}

function turnOrientation(prev: MoveDir, next: MoveDir): 1 | -1 | 0 {
  // Screen coordinates (y increases downward):
  // Clockwise cycles: R -> D -> L -> U -> R
  if (
    (prev === "R" && next === "D") ||
    (prev === "D" && next === "L") ||
    (prev === "L" && next === "U") ||
    (prev === "U" && next === "R")
  ) {
    return 1;
  }
  if (
    (prev === "R" && next === "U") ||
    (prev === "U" && next === "L") ||
    (prev === "L" && next === "D") ||
    (prev === "D" && next === "R")
  ) {
    return -1;
  }
  return 0;
}

export function recordLiveStep(
  learner: LiveRunLearner,
  params: {
    prevPlayer: GridPoint;
    nextPlayer: GridPoint;
    action: MoveAction;
    gridSize: number;
    wrapGrid?: boolean;
    signalPos?: GridPoint | null;
    nearestEchoPos: GridPoint | null;
    nearestEchoDist: number;
    openExits?: number;
    grazedThisTurn: number;
    collectedSignalInPar: boolean | null;
    predictedTopAction?: MoveAction | null;
  },
): LiveRunLearner {
  const wrap = Boolean(params.wrapGrid);
  const heatmap = [...learner.heatmap];
  const idx = canonicalIndex(params.nextPlayer, params.gridSize);
  heatmap[idx] = (heatmap[idx] ?? 0) + 1;

  const dirCounts: [number, number, number, number] = [...learner.dirCounts];
  let cwTurns = learner.cwTurns;
  let ccwTurns = learner.ccwTurns;
  let pulses = learner.pulses;
  let prevDir = learner.prevDir;

  if (params.action === "P") {
    pulses += 1;
  } else {
    const dIdx = DIR_INDEX[params.action];
    dirCounts[dIdx] = (dirCounts[dIdx] ?? 0) + 1;
    if (prevDir) {
      const orient = turnOrientation(prevDir, params.action);
      if (orient === 1) cwTurns += 1;
      else if (orient === -1) ccwTurns += 1;
    }
    prevDir = params.action;
  }

  const transitions = [...learner.transitions];
  if (learner.prevAction) {
    const tIdx = ACTION_INDEX[learner.prevAction] * 5 + ACTION_INDEX[params.action];
    transitions[tIdx] = (transitions[tIdx] ?? 0) + 1;
  }

  const dodgeCounts = [...learner.dodgeCounts];
  const actIdx = ACTION_INDEX[params.action];
  const hasNearbyThreat = params.nearestEchoPos !== null && params.nearestEchoDist <= 3;
  const threatDir = params.nearestEchoPos
    ? relativeThreatDirection(params.prevPlayer, params.nearestEchoPos, params.gridSize, wrap)
    : null;

  if (hasNearbyThreat && threatDir) {
    const dodgeIdx = DIR_INDEX[threatDir] * 5 + actIdx;
    dodgeCounts[dodgeIdx] = (dodgeCounts[dodgeIdx] ?? 0) + 1;
  }

  // Phase 2 Context Predictor updates with deterministic recency decay
  let ngram3 = decayCountMap(learner.ngram3 ?? {}, CONTEXT_DECAY_GLOBAL);
  let ngram2 = decayCountMap(learner.ngram2 ?? {}, CONTEXT_DECAY_GLOBAL);
  let ngram1 = decayCountMap(learner.ngram1 ?? {}, CONTEXT_DECAY_GLOBAL);
  let gemDirCounts = decayCountMap(learner.gemDirCounts ?? {}, CONTEXT_DECAY_GLOBAL);
  let threatActionCounts = decayCountMap(learner.threatActionCounts ?? {}, CONTEXT_DECAY_GLOBAL);
  let contextCounts = decayCountMap(learner.contextCounts ?? {}, CONTEXT_DECAY_GLOBAL);

  const recent = learner.recentActions ?? (learner.prevAction ? [learner.prevAction] : []);
  if (recent.length >= 3) {
    ngram3 = bumpMapCount(ngram3, recent.slice(-3).join(""), actIdx);
  }
  if (recent.length >= 2) {
    ngram2 = bumpMapCount(ngram2, recent.slice(-2).join(""), actIdx);
  }
  if (recent.length >= 1) {
    ngram1 = bumpMapCount(ngram1, recent[recent.length - 1]!, actIdx);
  }

  const gemDir = relativeGemDirection(
    params.prevPlayer,
    params.signalPos ?? null,
    params.gridSize,
    wrap,
  );
  let axisPref: [number, number] = [
    round4((learner.axisPref?.[0] ?? 0) * 0.94),
    round4((learner.axisPref?.[1] ?? 0) * 0.94),
  ];
  let gemApproachAligned = learner.gemApproachAligned ?? 0;
  let gemApproachOpportunities = learner.gemApproachOpportunities ?? 0;

  if (params.signalPos) {
    gemDirCounts = bumpMapCount(gemDirCounts, gemDir, actIdx);
    const curDist = gridManhattan(params.prevPlayer, params.signalPos, params.gridSize, wrap);
    const nextDist = gridManhattan(params.nextPlayer, params.signalPos, params.gridSize, wrap);
    if (curDist > 0) {
      gemApproachOpportunities += 1;
      if (nextDist < curDist) gemApproachAligned += 1;
    }
    const delta = signedGridDelta(params.prevPlayer, params.signalPos, params.gridSize, wrap);
    if (delta.x !== 0 && delta.y !== 0 && params.action !== "P" && nextDist < curDist) {
      axisPref = [round4(axisPref[0] * 0.85), round4(axisPref[1] * 0.85)];
      if (params.action === "L" || params.action === "R") {
        axisPref[0] = round4(axisPref[0] + 1);
      } else {
        axisPref[1] = round4(axisPref[1] + 1);
      }
    }
  }

  const dodgeRelCounts = decayRow5(learner.dodgeRelCounts, CONTEXT_DECAY_GLOBAL);
  const cornerCounts = decayRow5(learner.cornerCounts, CONTEXT_DECAY_GLOBAL);

  const threatBand =
    params.nearestEchoPos && params.nearestEchoDist <= 4
      ? threatDistanceBand(params.nearestEchoDist)
      : "far";
  if (params.nearestEchoPos && params.nearestEchoDist <= 4 && threatDir) {
    threatActionCounts = bumpMapCount(threatActionCounts, `${threatDir}:${threatBand}`, actIdx);
    if (params.nearestEchoDist <= 3) {
      const relBucket = relativeDodgeBucket(threatDir, params.action);
      dodgeRelCounts[relBucket] = round4(
        (dodgeRelCounts[relBucket] ?? 0) * CONTEXT_DECAY_LOCAL + 1,
      );
    }
  }

  const isCornerOrPinched =
    (params.openExits !== undefined && params.openExits <= 2) ||
    (isEdgeTile(params.prevPlayer, params.gridSize) && params.nearestEchoDist <= 2);
  if (isCornerOrPinched && params.nearestEchoDist <= 3) {
    cornerCounts[actIdx] = round4((cornerCounts[actIdx] ?? 0) * CONTEXT_DECAY_LOCAL + 1);
  }

  const last1 = recent.length >= 1 ? recent[recent.length - 1]! : "NONE";
  const threatTag =
    threatDir && params.nearestEchoDist <= 3 ? `${threatDir}:${threatBand}` : "SAFE";
  contextCounts = bumpMapCount(contextCounts, `${last1}|${gemDir}|${threatTag}`, actIdx);

  const nextRecentActions = [...recent, params.action].slice(-3);

  const turns = learner.turns + 1;
  const parTotal = learner.parTotal + (params.collectedSignalInPar !== null ? 1 : 0);
  const parHits = learner.parHits + (params.collectedSignalInPar === true ? 1 : 0);
  const centerSteps =
    learner.centerSteps + (!isEdgeTile(params.nextPlayer, params.gridSize) ? 1 : 0);

  let predictionHits = learner.predictionHits;
  let predictionSamples = learner.predictionSamples;
  if (params.predictedTopAction) {
    predictionSamples += 1;
    if (params.predictedTopAction === params.action) {
      predictionHits += 1;
    }
  }

  // Rolling predictability combines actual prediction hit-rate + orbit consistency
  const orbitTotal = cwTurns + ccwTurns;
  const orbitConsistency = orbitTotal >= 3 ? Math.abs(cwTurns - ccwTurns) / orbitTotal : 0.25;
  const hitRate = predictionSamples >= 4 ? predictionHits / predictionSamples : 0.35;
  const predictability = round3(clamp01(hitRate * 0.65 + orbitConsistency * 0.35));

  return {
    heatmap,
    dirCounts,
    cwTurns,
    ccwTurns,
    transitions,
    dodgeCounts,
    parHits,
    parTotal,
    pulses,
    turns,
    grazes: learner.grazes + params.grazedThisTurn,
    centerSteps,
    prevAction: params.action,
    prevDir,
    predictability,
    predictionHits,
    predictionSamples,
    recentActions: nextRecentActions,
    ngram3,
    ngram2,
    ngram1,
    gemDirCounts,
    axisPref,
    threatActionCounts,
    dodgeRelCounts,
    cornerCounts,
    contextCounts,
    gemApproachAligned,
    gemApproachOpportunities,
  };
}

function normalizeRows(counts: number[], rows: number, cols: number, prior: number[]): number[] {
  const out = new Array<number>(rows * cols).fill(0);
  for (let r = 0; r < rows; r++) {
    let rowSum = 0;
    for (let c = 0; c < cols; c++) {
      rowSum += counts[r * cols + c] ?? 0;
    }
    const priorWeight = 2; // Laplace smoothing toward prior
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const num = (counts[i] ?? 0) + priorWeight * (prior[i] ?? 1 / cols);
      out[i] = round3(num / (rowSum + priorWeight));
    }
  }
  return out;
}

function computeMatrixEntropy(matrix: number[], rows: number, cols: number): number {
  let totalEntropy = 0;
  const maxEntropy = Math.log2(cols);
  for (let r = 0; r < rows; r++) {
    let h = 0;
    for (let c = 0; c < cols; c++) {
      const p = matrix[r * cols + c] ?? 0;
      if (p > 0.0001) h -= p * Math.log2(p);
    }
    totalEntropy += h / maxEntropy;
  }
  return clamp01(totalEntropy / rows);
}

export function classifyArchetype(traits: BrainTraits, runsAnalyzed: number): ArchetypeId {
  if (runsAnalyzed <= 0) return "uncalibrated";

  // Check clear signature specialties first
  if (traits.patience >= 0.56) return "tactician";
  if (traits.risk >= 0.58) return "dancer";
  if (traits.centerBias <= 0.36) return "perimeter";
  if (traits.aggression >= 0.68 && traits.patience < 0.42) return "sprinter";
  if (traits.unpredictability >= 0.68) return "weaver";
  if (traits.adaptation >= 0.62 && traits.aggression >= 0.5) return "architect";

  // Fallback to strongest relative axis so every calibrated player gets a vivid identity
  const scores: Array<[ArchetypeId, number]> = [
    ["sprinter", traits.aggression * 1.05 - traits.patience * 0.2],
    ["dancer", traits.risk * 1.15],
    ["perimeter", (1 - traits.centerBias) * 1.1],
    ["tactician", traits.patience * 1.2],
    ["weaver", traits.unpredictability * 1.0],
    ["architect", traits.adaptation * 0.95 + traits.centerBias * 0.25],
  ];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0]?.[0] ?? "architect";
}

export function computeEffectiveBrain(
  baseBrain: PlayerBrain,
  learner: LiveRunLearner,
): PlayerBrain {
  if (learner.turns < 3) return baseBrain;

  // Live adaptation weight ramps smoothly up to 68% within a single run
  const liveWeight =
    baseBrain.runsAnalyzed === 0
      ? clamp01(learner.turns / 10)
      : clamp01((learner.turns / 24) * 0.68);
  const baseWeight = 1 - liveWeight;

  const maxHeat = Math.max(1, ...learner.heatmap);
  const liveHeat = learner.heatmap.map((c) => c / maxHeat);
  const heatmap = baseBrain.heatmap.map((b, i) =>
    round3(b * baseWeight + (liveHeat[i] ?? 0) * liveWeight),
  );

  const dirTotal = learner.dirCounts.reduce((a, b) => a + b, 0);
  const liveDir: [number, number, number, number] =
    dirTotal > 0
      ? [
          learner.dirCounts[0] / dirTotal,
          learner.dirCounts[1] / dirTotal,
          learner.dirCounts[2] / dirTotal,
          learner.dirCounts[3] / dirTotal,
        ]
      : baseBrain.dirBias;

  const dirBias: [number, number, number, number] = [
    round3(baseBrain.dirBias[0] * baseWeight + liveDir[0] * liveWeight),
    round3(baseBrain.dirBias[1] * baseWeight + liveDir[1] * liveWeight),
    round3(baseBrain.dirBias[2] * baseWeight + liveDir[2] * liveWeight),
    round3(baseBrain.dirBias[3] * baseWeight + liveDir[3] * liveWeight),
  ];

  const orbitTotal = learner.cwTurns + learner.ccwTurns;
  const liveOrbit = orbitTotal > 0 ? (learner.cwTurns - learner.ccwTurns) / orbitTotal : 0;
  const orbitBias = round3(baseBrain.orbitBias * baseWeight + liveOrbit * liveWeight);

  const liveTransitions = normalizeRows(learner.transitions, 5, 5, baseBrain.transitions);
  const transitions = baseBrain.transitions.map((b, i) =>
    round3(b * baseWeight + (liveTransitions[i] ?? b) * liveWeight),
  );

  const liveDodge = normalizeRows(learner.dodgeCounts, 4, 5, baseBrain.dodgeResponse);
  const dodgeResponse = baseBrain.dodgeResponse.map((b, i) =>
    round3(b * baseWeight + (liveDodge[i] ?? b) * liveWeight),
  );

  const livePulseRate = learner.pulses / Math.max(1, learner.turns);
  const liveParRate = learner.parTotal > 0 ? learner.parHits / learner.parTotal : baseBrain.parRate;
  const liveCenter = learner.centerSteps / Math.max(1, learner.turns);
  const liveGrazePer10 = (learner.grazes / Math.max(1, learner.turns)) * 10;

  const traits: BrainTraits = {
    aggression: round3(
      baseBrain.traits.aggression * baseWeight +
        clamp01(liveParRate * 0.72 + (1 - livePulseRate) * 0.28) * liveWeight,
    ),
    patience: round3(
      baseBrain.traits.patience * baseWeight + clamp01(livePulseRate * 3.2) * liveWeight,
    ),
    risk: round3(baseBrain.traits.risk * baseWeight + clamp01(liveGrazePer10 / 4.2) * liveWeight),
    centerBias: round3(baseBrain.traits.centerBias * baseWeight + liveCenter * liveWeight),
    unpredictability: round3(
      baseBrain.traits.unpredictability * baseWeight +
        clamp01(1 - learner.predictability) * liveWeight,
    ),
    adaptation: baseBrain.traits.adaptation,
  };

  return {
    ...baseBrain,
    traits,
    heatmap,
    dirBias,
    orbitBias,
    transitions,
    dodgeResponse,
    parRate: round3(baseBrain.parRate * baseWeight + liveParRate * liveWeight),
    pulseRate: round3(baseBrain.pulseRate * baseWeight + livePulseRate * liveWeight),
    grazePer10: round3(baseBrain.grazePer10 * baseWeight + liveGrazePer10 * liveWeight),
  };
}

export function updateBrainFromRun(current: PlayerBrain, run: RunTelemetry): PlayerBrain {
  if (run.turns < 4) return current;

  const nextRuns = current.runsAnalyzed + 1;
  // Faster initial calibration over first 3 runs, then responsive EMA forgetting curve
  const alpha = nextRuns === 1 ? 0.85 : nextRuns === 2 ? 0.55 : nextRuns === 3 ? 0.4 : 0.28;
  const keep = 1 - alpha;

  const { learner } = run;
  const maxHeat = Math.max(1, ...learner.heatmap);
  const runHeat = learner.heatmap.map((c) => c / maxHeat);
  const heatmap = current.heatmap.map((v, i) => round3(v * keep + (runHeat[i] ?? 0) * alpha));

  const dirTotal = learner.dirCounts.reduce((a, b) => a + b, 0);
  const runDir: [number, number, number, number] =
    dirTotal > 0
      ? [
          learner.dirCounts[0] / dirTotal,
          learner.dirCounts[1] / dirTotal,
          learner.dirCounts[2] / dirTotal,
          learner.dirCounts[3] / dirTotal,
        ]
      : current.dirBias;
  const rawDir = [
    current.dirBias[0] * keep + runDir[0] * alpha,
    current.dirBias[1] * keep + runDir[1] * alpha,
    current.dirBias[2] * keep + runDir[2] * alpha,
    current.dirBias[3] * keep + runDir[3] * alpha,
  ];
  const dirSum = rawDir.reduce((a, b) => a + b, 0) || 1;
  const dirBias: [number, number, number, number] = [
    round3((rawDir[0] ?? 0.25) / dirSum),
    round3((rawDir[1] ?? 0.25) / dirSum),
    round3((rawDir[2] ?? 0.25) / dirSum),
    round3((rawDir[3] ?? 0.25) / dirSum),
  ];

  const orbitTotal = learner.cwTurns + learner.ccwTurns;
  const runOrbit = orbitTotal >= 2 ? (learner.cwTurns - learner.ccwTurns) / orbitTotal : 0;
  const orbitBias = round3(current.orbitBias * keep + runOrbit * alpha);

  const runTransitions = normalizeRows(learner.transitions, 5, 5, current.transitions);
  const transitions = current.transitions.map((v, i) =>
    round3(v * keep + (runTransitions[i] ?? v) * alpha),
  );

  const runDodge = normalizeRows(learner.dodgeCounts, 4, 5, current.dodgeResponse);
  const dodgeResponse = current.dodgeResponse.map((v, i) =>
    round3(v * keep + (runDodge[i] ?? v) * alpha),
  );

  const runPulseRate = learner.pulses / Math.max(1, run.turns);
  const runParRate =
    learner.parTotal > 0
      ? learner.parHits / learner.parTotal
      : run.signalsCollected > 0
        ? 0.65
        : 0.35;
  const runCenterBias = learner.centerSteps / Math.max(1, run.turns);
  const runGrazePer10 = (run.grazes / Math.max(1, run.turns)) * 10;

  const entropy = computeMatrixEntropy(transitions, 5, 5);
  const orbitDiversity = 1 - Math.abs(orbitBias);
  const runUnpredictability = clamp01(entropy * 0.6 + orbitDiversity * 0.4);
  const runAdaptation = clamp01(
    (run.peakFlow / 7) * 0.45 + (run.turns / 55) * 0.35 + (run.adaptationPeak / 100) * 0.2,
  );

  const pulseRate = round3(current.pulseRate * keep + runPulseRate * alpha);
  const parRate = round3(current.parRate * keep + runParRate * alpha);
  const grazePer10 = round3(current.grazePer10 * keep + runGrazePer10 * alpha);

  const traits: BrainTraits = {
    aggression: round3(
      current.traits.aggression * keep +
        clamp01(runParRate * 0.68 + (1 - Math.min(1, runPulseRate * 2.5)) * 0.32) * alpha,
    ),
    patience: round3(current.traits.patience * keep + clamp01(runPulseRate * 3.4) * alpha),
    risk: round3(current.traits.risk * keep + clamp01(runGrazePer10 / 4) * alpha),
    centerBias: round3(current.traits.centerBias * keep + runCenterBias * alpha),
    unpredictability: round3(current.traits.unpredictability * keep + runUnpredictability * alpha),
    adaptation: round3(current.traits.adaptation * keep + runAdaptation * alpha),
  };

  // Exponentially decay death causes and add the latest cause
  const decay = 0.86;
  const deathCauses: Record<DeathCause, number> = {
    direct: round3(current.deathCauses.direct * decay),
    swap: round3(current.deathCauses.swap * decay),
    swift: round3(current.deathCauses.swift * decay),
    inverse: round3(current.deathCauses.inverse * decay),
    hunter: round3(current.deathCauses.hunter * decay),
    cornered: round3(current.deathCauses.cornered * decay),
  };
  if (run.deathCause) {
    deathCauses[run.deathCause] = round3(deathCauses[run.deathCause] + 1);
  }

  const archetype = classifyArchetype(traits, nextRuns);

  return {
    version: 2,
    runsAnalyzed: nextRuns,
    totalTurns: current.totalTurns + run.turns,
    archetype,
    traits,
    heatmap,
    dirBias,
    orbitBias,
    transitions,
    dodgeResponse,
    deathCauses,
    avgScore: Math.round(current.avgScore * keep + run.score * alpha),
    avgTurns: Math.round(current.avgTurns * keep + run.turns * alpha),
    avgPeakFlow: round3(current.avgPeakFlow * keep + run.peakFlow * alpha),
    parRate,
    pulseRate,
    grazePer10,
  };
}

export function predictNextActions(params: {
  player: GridPoint;
  gridSize: number;
  wrapGrid: boolean;
  prevAction: MoveAction | null;
  prevDir: MoveDir | null;
  signalPos: GridPoint | null;
  nearestEchoPos: GridPoint | null;
  nearestEchoDist: number;
  legalActions: readonly MoveAction[];
  brain: PlayerBrain;
  recentActions?: readonly MoveAction[];
  learner?: LiveRunLearner;
  echoes?: readonly PredictContextEcho[];
  monoliths?: readonly { position: GridPoint }[];
  openExits?: number;
}): Record<MoveAction, number> {
  const weights: Record<MoveAction, number> = { U: 0, D: 0, L: 0, R: 0, P: 0 };
  const legalSet = new Set(params.legalActions);
  if (params.legalActions.length === 0) return weights;

  const learner = params.learner;
  const recent =
    params.recentActions ??
    learner?.recentActions ??
    (params.prevAction ? [params.prevAction] : []);
  const prevAct = recent.length > 0 ? recent[recent.length - 1]! : params.prevAction;
  const prevRow = prevAct ? ACTION_INDEX[prevAct] : -1;

  const threatDir =
    params.nearestEchoPos && params.nearestEchoDist <= 4
      ? relativeThreatDirection(
          params.player,
          params.nearestEchoPos,
          params.gridSize,
          params.wrapGrid,
        )
      : null;
  const threatRow = threatDir && params.nearestEchoDist <= 3 ? DIR_INDEX[threatDir] : -1;

  const gemDir = relativeGemDirection(
    params.player,
    params.signalPos,
    params.gridSize,
    params.wrapGrid,
  );
  const gemDelta = params.signalPos
    ? signedGridDelta(params.player, params.signalPos, params.gridSize, params.wrapGrid)
    : null;
  const curSignalDist = params.signalPos
    ? gridManhattan(params.player, params.signalPos, params.gridSize, params.wrapGrid)
    : 0;

  const monolithKeys = new Set(
    (params.monoliths ?? []).map((m) => `${m.position.x},${m.position.y}`),
  );

  // Check visible collisions from public echo telegraphs (NEVER reads hidden Read state)
  const visibleCollisionByAction: Record<MoveAction, boolean> = {
    U: false,
    D: false,
    L: false,
    R: false,
    P: false,
  };
  let hasSafeLegalAction = false;
  if (params.echoes && params.echoes.length > 0) {
    for (const act of INDEX_TO_ACTION) {
      if (!legalSet.has(act)) continue;
      const dest = stepDestForAction(params.player, act, params.gridSize, params.wrapGrid);
      if (!dest) continue;
      let hit = false;
      for (const e of params.echoes) {
        const eNext = e.next2 ?? e.next ?? e.position;
        const eMid = e.next2 ? e.next : null;
        const direct =
          (dest.x === eNext.x && dest.y === eNext.y) ||
          (eMid !== null && dest.x === eMid.x && dest.y === eMid.y);
        const swap =
          !direct &&
          ((params.player.x === eNext.x &&
            params.player.y === eNext.y &&
            dest.x === e.position.x &&
            dest.y === e.position.y) ||
            (eMid !== null &&
              params.player.x === eMid.x &&
              params.player.y === eMid.y &&
              dest.x === e.position.x &&
              dest.y === e.position.y));
        if (direct || swap) {
          hit = true;
          break;
        }
      }
      visibleCollisionByAction[act] = hit;
      if (!hit) hasSafeLegalAction = true;
    }
  }

  // Context tables from LiveRunLearner (recency-decayed)
  const row3 =
    learner && recent.length >= 3 ? learner.ngram3?.[recent.slice(-3).join("")] : undefined;
  const sum3 = sumCounts5(row3);
  const row2 =
    learner && recent.length >= 2 ? learner.ngram2?.[recent.slice(-2).join("")] : undefined;
  const sum2 = sumCounts5(row2);
  const row1 = learner && prevAct ? learner.ngram1?.[prevAct] : undefined;
  const sum1 = sumCounts5(row1);

  const gemRow = learner && params.signalPos ? learner.gemDirCounts?.[gemDir] : undefined;
  const sumGem = sumCounts5(gemRow);

  const threatBand =
    params.nearestEchoPos && params.nearestEchoDist <= 4
      ? threatDistanceBand(params.nearestEchoDist)
      : "far";
  const threatActRow =
    learner && threatDir ? learner.threatActionCounts?.[`${threatDir}:${threatBand}`] : undefined;
  const sumThreat = sumCounts5(threatActRow);

  const relDodgeRow = learner && params.nearestEchoDist <= 3 ? learner.dodgeRelCounts : undefined;
  const sumRelDodge = sumCounts5(relDodgeRow);

  const isCornerOrPinched =
    (params.openExits !== undefined && params.openExits <= 2) ||
    (isEdgeTile(params.player, params.gridSize) && params.nearestEchoDist <= 2);
  const cornerRow =
    learner && isCornerOrPinched && params.nearestEchoDist <= 3 ? learner.cornerCounts : undefined;
  const sumCorner = sumCounts5(cornerRow);

  const threatTag =
    threatDir && params.nearestEchoDist <= 3 ? `${threatDir}:${threatBand}` : "SAFE";
  const ctxKey = `${prevAct ?? "NONE"}|${gemDir}|${threatTag}`;
  const ctxRow = learner ? learner.contextCounts?.[ctxKey] : undefined;
  const sumCtx = sumCounts5(ctxRow);

  const axisHoriz = learner?.axisPref?.[0] ?? 0;
  const axisVert = learner?.axisPref?.[1] ?? 0;
  const axisTotal = axisHoriz + axisVert;

  for (const act of INDEX_TO_ACTION) {
    if (!legalSet.has(act)) continue;
    const col = ACTION_INDEX[act];
    const dest =
      stepDestForAction(params.player, act, params.gridSize, params.wrapGrid) ?? params.player;

    // 1. Baseline Prior (sensible cold-start: toward signal, open exits, long-term brain)
    const markovP = prevRow >= 0 ? (params.brain.transitions[prevRow * 5 + col] ?? 0.2) : 0.2;
    const dodgeP = threatRow >= 0 ? (params.brain.dodgeResponse[threatRow * 5 + col] ?? 0.2) : 0.2;

    let dirP =
      act === "P" ? Math.max(0.05, params.brain.pulseRate) : (params.brain.dirBias[col] ?? 0.25);
    if (act !== "P" && params.prevDir) {
      const orient = turnOrientation(params.prevDir, act);
      if (orient === 1 && params.brain.orbitBias > 0.15) {
        dirP += params.brain.orbitBias * 0.22;
      } else if (orient === -1 && params.brain.orbitBias < -0.15) {
        dirP += Math.abs(params.brain.orbitBias) * 0.22;
      }
    }

    let signalBonus = 0;
    let reducesSignalDist = false;
    if (params.signalPos && act !== "P") {
      const nextDist = gridManhattan(dest, params.signalPos, params.gridSize, params.wrapGrid);
      if (nextDist < curSignalDist) {
        reducesSignalDist = true;
        signalBonus =
          nextDist === 0
            ? 0.42 + params.brain.traits.aggression * 0.25
            : 0.22 + params.brain.traits.aggression * 0.28;
      }
    }

    let destExits = 0;
    for (const d of ["U", "D", "L", "R"] as const) {
      const nb = stepDestForAction(dest, d, params.gridSize, params.wrapGrid);
      if (nb && !monolithKeys.has(`${nb.x},${nb.y}`)) destExits += 1;
    }
    const exitPrior = Math.min(4, destExits) * 0.035;
    const heatBonus =
      act !== "P"
        ? (params.brain.heatmap[canonicalIndex(dest, params.gridSize)] ?? 0.25) * 0.12
        : 0;

    let score =
      markovP * 0.28 +
      (threatRow >= 0 ? dodgeP * 0.26 : dirP * 0.16) +
      dirP * 0.14 +
      signalBonus +
      exitPrior +
      heatBonus;

    // 2. Last 3 moves n-gram ladder (3-gram > 2-gram > 1-gram)
    if (sum3 > 0.15 && row3) {
      const c3 = sum3 / (sum3 + 1.2);
      score += 1.85 * c3 * ((row3[col] ?? 0) / sum3);
    }
    if (sum2 > 0.15 && row2) {
      const c2 = sum2 / (sum2 + 1.4);
      score += 1.2 * c2 * ((row2[col] ?? 0) / sum2);
    }
    if (sum1 > 0.15 && row1) {
      const c1 = sum1 / (sum1 + 1.5);
      score += 0.75 * c1 * ((row1[col] ?? 0) / sum1);
    }

    // 3. Gem direction & horizontal/vertical diagonal tie-break preference
    if (sumGem > 0.15 && gemRow) {
      const cg = sumGem / (sumGem + 1.4);
      score += 1.15 * cg * ((gemRow[col] ?? 0) / sumGem);
    }
    if (gemDelta && gemDelta.x !== 0 && gemDelta.y !== 0 && reducesSignalDist && axisTotal >= 0.6) {
      const isHoriz = act === "L" || act === "R";
      const share = (isHoriz ? axisHoriz : axisVert) / axisTotal;
      const ca = axisTotal / (axisTotal + 1.5);
      score += 0.95 * ca * share;
    }

    // 4. Nearest ghost direction, relative dodge reflex, and cornered habit
    if (sumThreat > 0.15 && threatActRow) {
      const ct = sumThreat / (sumThreat + 1.3);
      score += 0.95 * ct * ((threatActRow[col] ?? 0) / sumThreat);
    }
    if (sumRelDodge > 0.15 && relDodgeRow && threatDir) {
      const relBucket = relativeDodgeBucket(threatDir, act);
      const cd = sumRelDodge / (sumRelDodge + 1.4);
      score += 0.9 * cd * ((relDodgeRow[relBucket] ?? 0) / sumRelDodge);
    }
    if (sumCorner > 0.15 && cornerRow) {
      const ck = sumCorner / (sumCorner + 1.2);
      score += 1.1 * ck * ((cornerRow[col] ?? 0) / sumCorner);
    }

    // 5. Composite context (prevAction | gemDir | threatTag)
    if (sumCtx > 0.15 && ctxRow) {
      const cc = sumCtx / (sumCtx + 1.1);
      score += 1.5 * cc * ((ctxRow[col] ?? 0) / sumCtx);
    }

    // 6. Visible danger awareness (never guess obvious visible suicide when safe exits exist)
    if (visibleCollisionByAction[act] && hasSafeLegalAction) {
      score *= 0.04;
    }

    weights[act] = score;
  }

  const total = weights.U + weights.D + weights.L + weights.R + weights.P;
  if (total <= 0) {
    const uniform = 1 / Math.max(1, params.legalActions.length);
    for (const act of params.legalActions) {
      weights[act] = round3(uniform);
    }
    return weights;
  }

  for (const act of INDEX_TO_ACTION) {
    weights[act] = round3(weights[act] / total);
  }
  return weights;
}

export function ghostLevelForBrain(brain: PlayerBrain): {
  level: number;
  tier: "Seed" | "Learning" | "Sharp" | "Mastered";
  progress: number;
} {
  if (brain.runsAnalyzed <= 0) {
    return { level: 1, tier: "Seed", progress: 0 };
  }
  const xp =
    brain.runsAnalyzed * 18 +
    Math.min(180, brain.totalTurns * 0.35) +
    Math.min(120, brain.avgScore * 0.18) +
    brain.avgPeakFlow * 10;
  const rawLevel = 1 + Math.floor(xp / 26);
  const level = Math.max(1, Math.min(20, rawLevel));
  const progress = level >= 20 ? 1 : round3((xp % 26) / 26);
  const tier =
    brain.runsAnalyzed < 2
      ? "Seed"
      : brain.runsAnalyzed < 5
        ? "Learning"
        : brain.runsAnalyzed < 12
          ? "Sharp"
          : "Mastered";
  return { level, tier, progress };
}

export function topBlindSpot(
  brain: PlayerBrain,
): { cause: DeathCause; label: string; tip: string } | null {
  const entries = (Object.entries(brain.deathCauses) as Array<[DeathCause, number]>).filter(
    ([, v]) => v >= 0.65,
  );
  if (entries.length === 0) return null;
  entries.sort((a, b) => b[1] - a[1]);
  const top = entries[0]![0];

  const copy: Record<DeathCause, { label: string; tip: string }> = {
    swap: {
      label: "Head-on Swaps",
      tip: "Watch dashed vectors before stepping into a ghost's lane — Pulse 1 beat to let it pass.",
    },
    swift: {
      label: "Surge Bursts",
      tip: "Amber Interceptors jump 2 tiles when glowing; check the double-dot arrow before committing.",
    },
    inverse: {
      label: "Backtrack Reversals",
      tip: "Violet echoes unwind your own trail — avoid retreating down the line you just walked.",
    },
    hunter: {
      label: "Predicted Interceptions",
      tip: "Predictors read your favorite dodge reflex — break your usual orbit to juke their lock.",
    },
    cornered: {
      label: "Corner Pinch Traps",
      tip: "Herder ghosts love pushing you into 2-exit corners — rotate back through the center earlier.",
    },
    direct: {
      label: "Direct Lane Collisions",
      tip: "Scan lethal red-tinted tiles before tapping and chain Grazes to keep a phase shield up.",
    },
  };
  return { cause: top, ...copy[top] };
}

const ACTION_WORDS: Record<MoveAction, string> = {
  U: "up",
  D: "down",
  L: "left",
  R: "right",
  P: "Pulse in place",
};

/**
 * Derives one crisp, human-readable habit the Predictor observed during the run
 * (e.g. "You go left when cornered", "You rush straight toward gems").
 */
export function deriveLearnedHabitInsight(learner: LiveRunLearner): string {
  if (learner.turns <= 0) {
    return "Play a few moves so the Predictor can map your habits";
  }

  // 1. Cornered / pinched direction reflex
  const cornerSum = sumCounts5(learner.cornerCounts);
  if (cornerSum >= 1.2) {
    let topIdx = 0;
    let topVal = -1;
    for (let i = 0; i < 5; i++) {
      const v = learner.cornerCounts[i] ?? 0;
      if (v > topVal) {
        topVal = v;
        topIdx = i;
      }
    }
    if (topVal / cornerSum >= 0.44) {
      const act = INDEX_TO_ACTION[topIdx]!;
      return act === "P"
        ? "You freeze with Pulse when cornered"
        : `You go ${ACTION_WORDS[act]} when cornered`;
    }
  }

  // 2. Repeated 3-move or 2-move sequence habit
  let bestSeqKey: string | null = null;
  let bestSeqAction: MoveAction | null = null;
  let bestSeqScore = 0;
  for (const [key, row] of Object.entries(learner.ngram2 ?? {})) {
    const s = sumCounts5(row);
    if (s < 1.5) continue;
    for (let i = 0; i < 5; i++) {
      const share = (row[i] ?? 0) / s;
      const strength = s * share;
      if (share >= 0.6 && strength > bestSeqScore) {
        bestSeqScore = strength;
        bestSeqKey = key;
        bestSeqAction = INDEX_TO_ACTION[i]!;
      }
    }
  }
  const orbitTotal = learner.cwTurns + learner.ccwTurns;
  if (orbitTotal >= 4) {
    const cwRatio = learner.cwTurns / orbitTotal;
    if (cwRatio >= 0.72) return "You orbit clockwise around threats";
    if (cwRatio <= 0.28) return "You orbit counter-clockwise around threats";
  }

  // 3. Diagonal gem-approach axis habit or direct gem rush
  const axisHoriz = learner.axisPref?.[0] ?? 0;
  const axisVert = learner.axisPref?.[1] ?? 0;
  const axisTotal = axisHoriz + axisVert;
  if (axisTotal >= 2.0) {
    const horizShare = axisHoriz / axisTotal;
    if (horizShare >= 0.68) return "You clear horizontal lanes first toward gems";
    if (horizShare <= 0.32) return "You climb vertically first toward gems";
  }

  if (
    learner.gemApproachOpportunities >= 4 &&
    learner.gemApproachAligned / learner.gemApproachOpportunities >= 0.74
  ) {
    return "You rush straight toward gems";
  }

  // 4. Relative threat dodge reflex
  const relSum = sumCounts5(learner.dodgeRelCounts);
  if (relSum >= 1.6) {
    let topB = 0;
    let topV = -1;
    for (let i = 0; i < 5; i++) {
      const v = learner.dodgeRelCounts[i] ?? 0;
      if (v > topV) {
        topV = v;
        topB = i;
      }
    }
    if (topV / relSum >= 0.48) {
      if (topB === 0) return "You back straight away from approaching ghosts";
      if (topB === 1) return "You sidestep clockwise when ghosts close in";
      if (topB === 2) return "You sidestep counter-clockwise when ghosts close in";
      if (topB === 4) return "You Pulse in place when ghosts get close";
    }
  }

  if (bestSeqKey && bestSeqAction) {
    const chain = `${bestSeqKey.split("").join("→")}→${bestSeqAction}`;
    return `You repeat ${chain} rhythms under pressure`;
  }

  // 5. Pulse / edge / directional dominance from real counts
  if (learner.turns >= 4 && learner.pulses / learner.turns >= 0.28) {
    return "You stall with Pulse to let ghosts overshoot";
  }
  if (learner.turns >= 5 && learner.centerSteps / learner.turns <= 0.34) {
    return "You hug the outer edge lanes under pressure";
  }

  const dirSum =
    learner.dirCounts[0] + learner.dirCounts[1] + learner.dirCounts[2] + learner.dirCounts[3];
  if (dirSum > 0) {
    const vertShare = (learner.dirCounts[0] + learner.dirCounts[1]) / dirSum;
    if (dirSum >= 4 && vertShare >= 0.68) return "You repeat vertical steps across the grid";
    if (dirSum >= 4 && vertShare <= 0.32) return "You favor horizontal lanes across the grid";

    let bestDirIdx = 0;
    for (let i = 1; i < 4; i++) {
      if ((learner.dirCounts[i] ?? 0) > (learner.dirCounts[bestDirIdx] ?? 0)) {
        bestDirIdx = i;
      }
    }
    const dirNames = ["up", "down", "left", "right"] as const;
    const pct = Math.round(((learner.dirCounts[bestDirIdx] ?? 0) / dirSum) * 100);
    return `You favor moving ${dirNames[bestDirIdx]} (${pct}% of moves)`;
  }

  return "You open cautiously by Pulsing in place";
}

/**
 * Derives a concise, human-readable habit summary from a player's long-term
 * PlayerBrain for friend challenges and Online Arena cards.
 */
export function deriveFriendHabitSummary(brain: PlayerBrain): string {
  const safe = sanitizeBrain(brain);
  if (safe.runsAnalyzed <= 0) {
    return "Fresh Ghost — calibrating opening habits";
  }

  if (safe.orbitBias >= 0.25) {
    const pct = Math.round((0.5 + safe.orbitBias / 2) * 100);
    return `Orbits clockwise around ghosts (${pct}%)`;
  }
  if (safe.orbitBias <= -0.25) {
    const pct = Math.round((0.5 + Math.abs(safe.orbitBias) / 2) * 100);
    return `Orbits counter-clockwise around ghosts (${pct}%)`;
  }

  if (safe.traits.patience >= 0.56 || safe.pulseRate >= 0.2) {
    return "Stalls with Pulse to bait ghost overshoots";
  }
  if (safe.traits.risk >= 0.58 || safe.grazePer10 >= 2.6) {
    return "Weaves razor-thin grazes inside danger zones";
  }
  if (safe.traits.centerBias <= 0.36) {
    return "Hugs perimeter highways and corner lanes";
  }
  if (safe.traits.centerBias >= 0.68) {
    return "Controls center lanes and cuts sharp diagonals";
  }
  if (safe.traits.aggression >= 0.65 && safe.parRate >= 0.6) {
    return "Rushes straight toward gems under par";
  }
  if (safe.traits.unpredictability >= 0.65) {
    return "Breaks rhythm and flips lanes unpredictably";
  }

  const dirLabels = [
    "upward lanes",
    "downward lanes",
    "left-side cuts",
    "right-side cuts",
  ] as const;
  let maxDirIdx = 0;
  for (let i = 1; i < 4; i++) {
    if ((safe.dirBias[i] ?? 0) > (safe.dirBias[maxDirIdx] ?? 0)) {
      maxDirIdx = i;
    }
  }
  if ((safe.dirBias[maxDirIdx] ?? 0.25) >= 0.34) {
    const pct = Math.round((safe.dirBias[maxDirIdx] ?? 0.25) * 100);
    return `Favors ${dirLabels[maxDirIdx]} (${pct}% of moves)`;
  }

  return ARCHETYPE_META[safe.archetype]?.tagline ?? "Adaptive grid movement across lanes";
}

export function generateRunInsight(run: RunTelemetry, brainAfter: PlayerBrain): RunInsight {
  const { learner } = run;
  const learnedHabit = deriveLearnedHabitInsight(learner);
  const orbitTotal = learner.cwTurns + learner.ccwTurns;
  const cwPct = orbitTotal >= 4 ? Math.round((learner.cwTurns / orbitTotal) * 100) : 50;
  const pulsePct = Math.round((learner.pulses / Math.max(1, run.turns)) * 100);
  const arch = ARCHETYPE_META[brainAfter.archetype];

  if (run.deathCause === "swap") {
    return {
      headline: "Caught in a head-on swap",
      detail:
        "Stepping straight onto a ghost's current tile swaps positions and triggers a hit. Next time, tap your piece to Pulse 1 beat and slipstream behind it.",
      focusTag: "Swap Discipline",
      learnedHabit,
    };
  }

  if (run.deathCause === "cornered") {
    return {
      headline: "Boxed into a corner pocket",
      detail:
        "The Herder squad cut off your outer escape lanes. Cutting across the center 2 turns earlier keeps 4 exits open.",
      focusTag: "Center Escape",
      learnedHabit,
    };
  }

  if (orbitTotal >= 5 && (cwPct >= 70 || cwPct <= 30)) {
    const dirLabel = cwPct >= 70 ? "clockwise" : "counter-clockwise";
    const pct = cwPct >= 70 ? cwPct : 100 - cwPct;
    return {
      headline: `${pct}% ${dirLabel} loop detected`,
      detail: `Hunter ghosts locked onto your ${dirLabel} orbit and began cutting your lane. Flipping direction mid-loop breaks their prediction.`,
      focusTag: "Break The Loop",
      learnedHabit,
    };
  }

  if (run.turns >= 16 && pulsePct <= 3) {
    return {
      headline: `Zero-pause tempo (${pulsePct}% Pulse)`,
      detail:
        "You stayed in constant motion — Predictor ghosts started leading your steps. One deliberate Pulse can make an entire squad overshoot you.",
      focusTag: "Pulse Timing",
      learnedHabit,
    };
  }

  if (run.grazes >= 5 && run.peakFlow >= 4) {
    return {
      headline: `${arch.name} rhythm sharpening`,
      detail: `Chained ×${run.peakFlow} Flow with ${run.grazes} grazes — your online Ghost absorbed this aggressive weave style.`,
      focusTag: "Ghost Evolved",
      learnedHabit,
    };
  }

  const blindSpot = topBlindSpot(brainAfter);
  if (blindSpot && brainAfter.runsAnalyzed >= 3) {
    return {
      headline: `Pattern watch: ${blindSpot.label}`,
      detail: blindSpot.tip,
      focusTag: "Blind Spot",
      learnedHabit,
    };
  }

  return {
    headline: `Ghost calibrated as ${arch.name}`,
    detail: `Your online Ghost updated from ${run.turns} moves and now hunts with ${arch.ghostStyle.toLowerCase()}.`,
    focusTag: `Ghost Lv.${ghostLevelForBrain(brainAfter).level}`,
    learnedHabit,
  };
}
