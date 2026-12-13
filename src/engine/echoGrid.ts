export const DEFAULT_GRID_SIZE = 6 as const;
export const ECHO_INTERVAL = 9;
export const PRISM_CADENCE = 5;
export const MAX_FLOW = 8;
export const MAX_SHIELDS = 3;
export const INITIAL_SHIELDS = 2;
export const INITIAL_REWINDS = 3;
export const RESONANCE_GOAL = 3;

export type GridSize = 5 | 6 | 7;
export type Mode = "flow" | "daily" | "zen" | "lab";
export type Direction = "U" | "D" | "L" | "R";
export type Action = Direction | "P";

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
  delay: number;
  historyIndex: number;
  position: Point;
  previous: Point | null;
  next: Point | null;
  bornTurn: number;
  mirrored: boolean;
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
      flow: number;
      inPar: boolean;
    }
  | { type: "echo_clear"; at: Point; echoId: number; reason: "prism" | "shield"; bonus: number }
  | { type: "echo_spawn"; at: Point; echoId: number }
  | { type: "echo_fade"; at: Point; echoId: number }
  | { type: "shield_gain"; shields: number }
  | { type: "harmony_surge"; at: Point; points: number }
  | { type: "shield_break"; at: Point; echoId: number; shieldsLeft: number }
  | { type: "zen_phase"; at: Point; echoId: number }
  | { type: "death"; at: Point; echoId: number; swap: boolean };

export type GameState = {
  seed: string;
  mode: Mode;
  mutators: Mutators;
  turn: number;
  player: Point;
  history: Point[];
  moves: string;
  signals: Signal[];
  nextSignal: Point | null;
  signalStreamIndex: number;
  nextSignalId: number;
  echoes: Echo[];
  nextEchoId: number;
  score: number;
  signalsCollected: number;
  flow: number;
  peakFlow: number;
  resonance: number;
  pendingPrism: boolean;
  shields: number;
  maxShields: number;
  rewindsLeft: number;
  rewindsUsed: number;
  grazes: number;
  echoesCleared: number;
  status: "playing" | "dead";
  fatalEchoId: number | null;
  fatalSwap: boolean;
  lastEvents: StepEvent[];
};

export type DangerInfo = {
  blocked: boolean;
  lethal: boolean;
  shieldHit: boolean;
  swap: boolean;
  echoId: number | null;
  target: Point | null;
};

export type UpcomingSpawn = {
  turnsUntil: number;
  tile: Point | null;
  delay: number;
};

const DELTAS: Record<Direction, Point> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

export const ALL_ACTIONS: readonly Action[] = ["U", "D", "L", "R", "P"];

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

function projectedEchoTiles(
  echoes: Echo[],
  history: Point[],
  gridSize: GridSize,
  stepsAhead: number,
): Point[] {
  const tiles: Point[] = [];
  for (const echo of echoes) {
    const raw = history[echo.historyIndex + stepsAhead];
    if (raw) {
      tiles.push(echo.mirrored ? mirrorPoint(raw, gridSize) : raw);
    }
  }
  return tiles;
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
  gridSize: GridSize,
  wrapGrid: boolean,
  minDist: number,
  maxDist: number,
): boolean {
  const dist = distance(point, player, gridSize, wrapGrid);
  if (dist < minDist || dist > maxDist) return false;
  if (occupiedSignals.some((tile) => sameTile(tile, point))) return false;
  if (blockedTiles.some((tile) => sameTile(tile, point))) return false;
  return true;
}

function pickFromStream(
  seed: string,
  streamIndex: number,
  player: Point,
  echoes: Echo[],
  history: Point[],
  occupiedSignals: Point[],
  upcomingTile: Point | null,
  mutators: Mutators,
): Point | null {
  const order = seededGridOrder(seed, streamIndex, mutators.gridSize);
  const [minFair, maxFair] = fairDistanceBand(mutators.gridSize);
  const blockedStrict: Point[] = [
    ...echoes.map((e) => e.position),
    ...projectedEchoTiles(echoes, history, mutators.gridSize, 1),
    ...projectedEchoTiles(echoes, history, mutators.gridSize, 2),
  ];
  if (upcomingTile) blockedStrict.push(upcomingTile);

  // Pass 1: Fair distance band + safe at current, +1, and earliest arrival (+2)
  for (const candidate of order) {
    if (
      isTileSafeForSignal(
        candidate,
        player,
        occupiedSignals,
        blockedStrict,
        mutators.gridSize,
        mutators.wrapGrid,
        minFair,
        maxFair,
      )
    ) {
      return candidate;
    }
  }

  // Pass 2: Any distance >= 2, safe at earliest arrival (+2)
  const blockedArrival = projectedEchoTiles(echoes, history, mutators.gridSize, 2);
  for (const candidate of order) {
    if (
      isTileSafeForSignal(
        candidate,
        player,
        occupiedSignals,
        blockedArrival,
        mutators.gridSize,
        mutators.wrapGrid,
        2,
        mutators.gridSize * 2,
      )
    ) {
      return candidate;
    }
  }

  // Pass 3: Any unoccupied tile not on the player or an existing signal
  for (const candidate of order) {
    if (
      !sameTile(candidate, player) &&
      !occupiedSignals.some((tile) => sameTile(tile, candidate))
    ) {
      return candidate;
    }
  }

  return null;
}

function parForTarget(from: Point, to: Point, gridSize: GridSize, wrapGrid: boolean): number {
  return Math.max(3, distance(from, to, gridSize, wrapGrid) + 2);
}

function findNextDelaySlot(
  echoes: Echo[],
  nextTurn: number,
  maxEchoes: number,
): { delay: number; fadeEcho: Echo | null } {
  let working = echoes;
  let fadeEcho: Echo | null = null;
  if (working.length >= maxEchoes) {
    // Evict the oldest echo cleanly to prevent unreadable board soup.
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
  for (let delay = ECHO_INTERVAL; delay <= nextTurn; delay += ECHO_INTERVAL) {
    if (!usedDelays.has(delay)) {
      return { delay, fadeEcho };
    }
  }
  return { delay: ECHO_INTERVAL, fadeEcho };
}

export function upcomingEchoSpawn(state: GameState): UpcomingSpawn {
  const remainder = state.turn % ECHO_INTERVAL;
  const turnsUntil = remainder === 0 ? ECHO_INTERVAL : ECHO_INTERVAL - remainder;
  const spawnTurn = state.turn + turnsUntil;
  const maxEchoes = MAX_ECHOES_BY_SIZE[state.mutators.gridSize];
  const { delay } = findNextDelaySlot(state.echoes, spawnTurn, maxEchoes);
  const spawnHistoryIndex = spawnTurn - delay;
  const rawTile = state.history[spawnHistoryIndex];
  const tile = rawTile
    ? state.mutators.mirrorEcho
      ? mirrorPoint(rawTile, state.mutators.gridSize)
      : rawTile
    : null;
  return { turnsUntil, tile, delay };
}

export function createGame(
  seed: string,
  mode: Mode = "flow",
  mutatorOverrides?: Partial<Mutators>,
): GameState {
  const mutators = normalizeMutators(mode, mutatorOverrides);
  const player = startPosition(mutators.gridSize);
  const history = [player];
  const desiredSignals = mutators.twinSignals ? 2 : 1;

  let streamIndex = 0;
  let nextSignalId = 1;
  const signals: Signal[] = [];

  for (let i = 0; i < desiredSignals; i++) {
    const occupied = signals.map((s) => s.position);
    const pos = pickFromStream(seed, streamIndex, player, [], history, occupied, null, mutators);
    streamIndex += 1;
    if (pos) {
      signals.push({
        id: nextSignalId,
        position: pos,
        kind: "standard",
        parTurns: parForTarget(player, pos, mutators.gridSize, mutators.wrapGrid),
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
    null,
    mutators,
  );
  streamIndex += 1;

  const isZen = mode === "zen";
  const shields = mutators.purist ? 0 : isZen ? MAX_SHIELDS : INITIAL_SHIELDS;
  const rewindsLeft = mutators.purist ? 0 : isZen ? 999 : INITIAL_REWINDS;

  return {
    seed,
    mode,
    mutators,
    turn: 0,
    player,
    history,
    moves: "",
    signals,
    nextSignal,
    signalStreamIndex: streamIndex,
    nextSignalId,
    echoes: [],
    nextEchoId: 1,
    score: 0,
    signalsCollected: 0,
    flow: 1,
    peakFlow: 1,
    resonance: 0,
    pendingPrism: false,
    shields,
    maxShields: mutators.purist ? 0 : MAX_SHIELDS,
    rewindsLeft,
    rewindsUsed: 0,
    grazes: 0,
    echoesCleared: 0,
    status: "playing",
    fatalEchoId: null,
    fatalSwap: false,
    lastEvents: [],
  };
}

export function resolveDestination(
  from: Point,
  action: Action,
  gridSize: GridSize,
  wrapGrid: boolean,
): Point | null {
  if (action === "P") return from;
  const delta = DELTAS[action];
  const rawX = from.x + delta.x;
  const rawY = from.y + delta.y;
  if (wrapGrid) {
    return {
      x: (rawX + gridSize) % gridSize,
      y: (rawY + gridSize) % gridSize,
    };
  }
  if (rawX < 0 || rawX >= gridSize || rawY < 0 || rawY >= gridSize) {
    return null;
  }
  return { x: rawX, y: rawY };
}

export function step(state: GameState, action: Action): GameState {
  if (state.status !== "playing") return state;

  const { gridSize, wrapGrid, mirrorEcho, twinSignals, purist } = state.mutators;
  const nextPlayer = resolveDestination(state.player, action, gridSize, wrapGrid);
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

  // 1. Advance existing echoes along recorded history
  let activeEchoes: Echo[] = state.echoes.map((echo) => {
    const nextIdx = echo.historyIndex + 1;
    const rawPos = nextHistory[nextIdx] ?? nextPlayer;
    const pos = echo.mirrored ? mirrorPoint(rawPos, gridSize) : rawPos;
    const rawNext = nextHistory[nextIdx + 1];
    const nextPos = rawNext ? (echo.mirrored ? mirrorPoint(rawNext, gridSize) : rawNext) : null;
    return {
      ...echo,
      historyIndex: nextIdx,
      previous: echo.position,
      position: pos,
      next: nextPos,
    };
  });

  // 2. Spawn a new echo on cadence beats (every ECHO_INTERVAL = 9 turns)
  let nextEchoId = state.nextEchoId;
  if (nextTurn % ECHO_INTERVAL === 0) {
    const maxEchoes = MAX_ECHOES_BY_SIZE[gridSize];
    const { delay, fadeEcho } = findNextDelaySlot(activeEchoes, nextTurn, maxEchoes);
    if (fadeEcho) {
      activeEchoes = activeEchoes.filter((e) => e.id !== fadeEcho.id);
      events.push({ type: "echo_fade", at: fadeEcho.position, echoId: fadeEcho.id });
    }
    const spawnIdx = Math.max(0, nextTurn - delay);
    const rawSpawn = nextHistory[spawnIdx] ?? nextHistory[0] ?? nextPlayer;
    const spawnPos = mirrorEcho ? mirrorPoint(rawSpawn, gridSize) : rawSpawn;
    const rawSpawnNext = nextHistory[spawnIdx + 1];
    const spawnNext = rawSpawnNext
      ? mirrorEcho
        ? mirrorPoint(rawSpawnNext, gridSize)
        : rawSpawnNext
      : null;
    const born: Echo = {
      id: nextEchoId,
      delay,
      historyIndex: spawnIdx,
      position: spawnPos,
      previous: null,
      next: spawnNext,
      bornTurn: nextTurn,
      mirrored: mirrorEcho,
    };
    nextEchoId += 1;
    activeEchoes.push(born);
    events.push({ type: "echo_spawn", at: spawnPos, echoId: born.id });
  }

  // 3. Evaluate collisions (direct landing OR head-on swap)
  const colliding: Array<{ echo: Echo; swap: boolean }> = [];
  for (const echo of activeEchoes) {
    const direct = sameTile(nextPlayer, echo.position);
    const swap =
      !direct &&
      echo.previous !== null &&
      sameTile(state.player, echo.position) &&
      sameTile(nextPlayer, echo.previous);
    if (direct || swap) {
      colliding.push({ echo, swap });
    }
  }

  let score = state.score;
  let signalsCollected = state.signalsCollected;
  let flow = state.flow;
  let peakFlow = state.peakFlow;
  let resonance = state.resonance;
  let pendingPrism = state.pendingPrism;
  let shields = state.shields;
  let grazes = state.grazes;
  let echoesCleared = state.echoesCleared;

  if (colliding.length > 0) {
    const first = colliding[0];
    if (state.mode === "zen") {
      // Zen mode: gently phase through colliding echoes with zero stress
      const hitIds = new Set(colliding.map((c) => c.echo.id));
      activeEchoes = activeEchoes.filter((e) => !hitIds.has(e.id));
      flow = 1;
      for (const hit of colliding) {
        events.push({ type: "zen_phase", at: nextPlayer, echoId: hit.echo.id });
      }
    } else if (shields > 0) {
      // Phase Shield saves the run and clears the colliding echo(es)
      shields -= 1;
      flow = 1;
      const hitIds = new Set(colliding.map((c) => c.echo.id));
      activeEchoes = activeEchoes.filter((e) => !hitIds.has(e.id));
      echoesCleared += colliding.length;
      for (const hit of colliding) {
        events.push({
          type: "shield_break",
          at: nextPlayer,
          echoId: hit.echo.id,
          shieldsLeft: shields,
        });
        events.push({
          type: "echo_clear",
          at: hit.echo.position,
          echoId: hit.echo.id,
          reason: "shield",
          bonus: 0,
        });
      }
    } else if (first) {
      events.push({
        type: "death",
        at: nextPlayer,
        echoId: first.echo.id,
        swap: first.swap,
      });
      return {
        ...state,
        turn: nextTurn,
        player: nextPlayer,
        history: nextHistory,
        moves: nextMoves,
        echoes: activeEchoes,
        nextEchoId,
        status: "dead",
        fatalEchoId: first.echo.id,
        fatalSwap: first.swap,
        lastEvents: events,
      };
    }
  } else {
    // 4. Echo Graze detection (near-miss adjacency or clean slipstream behind an echo)
    let turnGrazes = 0;
    for (const echo of activeEchoes) {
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
        const grazePoints = 5 * flow;
        score += grazePoints;
        resonance += 1;
        events.push({ type: "graze", at: nextPlayer, echoId: echo.id, points: grazePoints });

        if (resonance >= RESONANCE_GOAL) {
          resonance -= RESONANCE_GOAL;
          if (!purist && state.mode !== "zen" && shields < state.maxShields) {
            shields += 1;
            events.push({ type: "shield_gain", shields });
          } else {
            pendingPrism = true;
            const surgePoints = 15 * flow;
            score += surgePoints;
            events.push({ type: "harmony_surge", at: nextPlayer, points: surgePoints });
          }
        }
      }
    }
  }

  // 5. Signals: advance turnsSpent, evaluate pickup, Prism echo-clear, and foresight promotion
  let signalStreamIndex = state.signalStreamIndex;
  let nextSignalId = state.nextSignalId;
  let nextSignal = state.nextSignal;
  const remainingSignals: Signal[] = [];
  let collectedSignal: Signal | null = null;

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
    flow = inPar ? Math.min(MAX_FLOW, flow + 1) : 1;
    peakFlow = Math.max(peakFlow, flow);

    const basePoints = collectedSignal.kind === "prism" ? 25 : 10;
    const pickupPoints = basePoints * flow;
    score += pickupPoints;
    events.push({
      type: "signal",
      at: nextPlayer,
      kind: collectedSignal.kind,
      points: pickupPoints,
      flow,
      inPar,
    });

    // Prism Signal dissolves the oldest active echo in a harmonic shockwave!
    if (collectedSignal.kind === "prism" && activeEchoes.length > 0) {
      const oldest = activeEchoes.reduce<Echo | null>(
        (acc, echo) => (!acc || echo.bornTurn < acc.bornTurn ? echo : acc),
        null,
      );
      if (oldest) {
        activeEchoes = activeEchoes.filter((e) => e.id !== oldest.id);
        echoesCleared += 1;
        const clearBonus = 15 * flow;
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
  }

  const desiredSignals = twinSignals ? 2 : 1;
  const previewStateForUpcoming: GameState = {
    ...state,
    turn: nextTurn,
    player: nextPlayer,
    history: nextHistory,
    echoes: activeEchoes,
  };
  const upcomingTile = upcomingEchoSpawn(previewStateForUpcoming).tile;

  // Refill missing active signal(s) by promoting `nextSignal` when valid
  while (remainingSignals.length < desiredSignals) {
    const occupied = remainingSignals.map((s) => s.position);
    const blockedArrival = projectedEchoTiles(activeEchoes, nextHistory, gridSize, 2);

    let chosenPos: Point | null = null;
    if (
      nextSignal &&
      !sameTile(nextSignal, nextPlayer) &&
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
        upcomingTile,
        state.mutators,
      );
      signalStreamIndex += 1;
    }

    if (!chosenPos) break;

    const totalIssued = signalsCollected + remainingSignals.length + 1;
    const makePrism =
      pendingPrism || (totalIssued > 0 && totalIssued % PRISM_CADENCE === 0 && !purist);
    if (pendingPrism) pendingPrism = false;

    remainingSignals.push({
      id: nextSignalId,
      position: chosenPos,
      kind: makePrism ? "prism" : "standard",
      parTurns: parForTarget(nextPlayer, chosenPos, gridSize, wrapGrid),
      turnsSpent: 0,
    });
    nextSignalId += 1;
  }

  // Ensure the Foresight preview (`nextSignal`) is populated and not colliding with active signals
  if (
    !nextSignal ||
    sameTile(nextSignal, nextPlayer) ||
    remainingSignals.some((s) => sameTile(s.position, nextSignal as Point))
  ) {
    nextSignal = pickFromStream(
      state.seed,
      signalStreamIndex,
      nextPlayer,
      activeEchoes,
      nextHistory,
      remainingSignals.map((s) => s.position),
      upcomingTile,
      state.mutators,
    );
    signalStreamIndex += 1;
  }

  return {
    ...state,
    turn: nextTurn,
    player: nextPlayer,
    history: nextHistory,
    moves: nextMoves,
    signals: remainingSignals,
    nextSignal,
    signalStreamIndex,
    nextSignalId,
    echoes: activeEchoes,
    nextEchoId,
    score,
    signalsCollected,
    flow,
    peakFlow,
    resonance,
    pendingPrism,
    shields,
    grazes,
    echoesCleared,
    status: "playing",
    fatalEchoId: null,
    fatalSwap: false,
    lastEvents: events,
  };
}

export function getDangerMap(state: GameState): Record<Action, DangerInfo> {
  const result = {} as Record<Action, DangerInfo>;
  for (const action of ALL_ACTIONS) {
    const dest = resolveDestination(
      state.player,
      action,
      state.mutators.gridSize,
      state.mutators.wrapGrid,
    );
    if (!dest) {
      result[action] = {
        blocked: true,
        lethal: false,
        shieldHit: false,
        swap: false,
        echoId: null,
        target: null,
      };
      continue;
    }
    const simulated = step(state, action);
    const deathEvt = simulated.lastEvents.find((e) => e.type === "death");
    const shieldEvt = simulated.lastEvents.find((e) => e.type === "shield_break");
    const zenEvt = simulated.lastEvents.find((e) => e.type === "zen_phase");
    result[action] = {
      blocked: false,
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
  const trail: Point[] = [];
  for (let offset = length; offset >= 1; offset--) {
    const idx = echo.historyIndex - offset;
    if (idx >= 0) {
      const raw = state.history[idx];
      if (raw) {
        trail.push(echo.mirrored ? mirrorPoint(raw, state.mutators.gridSize) : raw);
      }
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

const DAILY_EPOCH_MS = Date.UTC(2026, 11, 1); // 2026-12-01 = Daily #1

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
