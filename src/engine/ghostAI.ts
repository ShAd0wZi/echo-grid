import {
  canonicalIndex,
  isEdgeTile,
  predictNextActions,
  type GridPoint,
  type LiveRunLearner,
  type MoveAction,
  type MoveDir,
  type PlayerBrain,
} from "./playerModel";

export type HunterRole = "stalker" | "predictor" | "interceptor" | "herder";
export type HunterIntent = "trail" | "cut" | "predict" | "guard" | "flank" | "surge";

export type AdaptationStage = "Observing" | "Reading" | "Hunting" | "Locked In";

export type AdaptationStatus = {
  pct: number; // 0..100
  stage: AdaptationStage;
};

export type SquadProfile = {
  roleWeights: Record<HunterRole, number>;
  surgeCadence: number; // 2 = very aggressive (surges every 3rd turn), 3 = standard (every 4th)
  cadenceOffset: number; // -1..+1 turn shift to echo interval
  monolithAggression: number; // 0..1
  flankTightness: number; // 0..1
};

export type HunterEchoInput = {
  id: number;
  role: HunterRole;
  position: GridPoint;
  previous: GridPoint | null;
  swiftCharge: number;
  bornTurn: number;
};

export type PlannedHunterStep = {
  next: GridPoint;
  next2: GridPoint | null;
  intent: HunterIntent;
  targetTile: GridPoint;
};

const CARDINAL_DIRS: readonly MoveDir[] = ["U", "D", "L", "R"];
const DIR_DELTAS: Record<MoveDir, GridPoint> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

function samePt(a: GridPoint, b: GridPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

function manhattan(a: GridPoint, b: GridPoint, gridSize: number, wrapGrid: boolean): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (!wrapGrid) return dx + dy;
  return Math.min(dx, gridSize - dx) + Math.min(dy, gridSize - dy);
}

function stepDirPoint(
  from: GridPoint,
  dir: MoveDir,
  gridSize: number,
  wrapGrid: boolean,
): GridPoint | null {
  const d = DIR_DELTAS[dir];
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

function deterministicTieBreak(seed: string, key: string): number {
  let h = 2166136261;
  const combined = `${seed}:${key}`;
  for (let i = 0; i < combined.length; i++) {
    h = Math.imul(h ^ combined.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 1000) / 100000; // tiny 0..0.00999 deterministic break
}

export function computeAdaptationStatus(params: {
  turn: number;
  flow: number;
  learner: LiveRunLearner;
  playerBrain: PlayerBrain;
  rivalGhostLevel?: number;
}): AdaptationStatus {
  const turnFactor = Math.min(1, params.turn / 36);
  const habitFactor = Math.min(1, params.learner.predictability * 1.15);
  const flowFactor = Math.min(1, (params.flow - 1) / 6);
  const priorBoost = Math.min(0.18, params.playerBrain.runsAnalyzed * 0.025);
  const rivalBoost = params.rivalGhostLevel ? Math.min(0.22, params.rivalGhostLevel * 0.012) : 0;

  const raw = turnFactor * 0.56 + habitFactor * 0.24 + flowFactor * 0.14 + priorBoost + rivalBoost;
  const pct = Math.max(0, Math.min(100, Math.round(raw * 100)));

  const stage: AdaptationStage =
    pct < 28 ? "Observing" : pct < 55 ? "Reading" : pct < 80 ? "Hunting" : "Locked In";
  return { pct, stage };
}

/**
 * Translates a player's (or Rival friend's) Playstyle Brain into distinct
 * Ghost Squad tactical DNA so every friend feels genuinely unique to face.
 */
export function computeSquadProfile(
  effectivePlayerBrain: PlayerBrain,
  rivalBrain?: PlayerBrain | null,
): SquadProfile {
  const styleSource = rivalBrain ?? effectivePlayerBrain;
  const t = styleSource.traits;

  // Base role weights modulated by personality traits
  const stalker = 0.22 + t.risk * 0.28 + (1 - t.centerBias) * 0.18;
  const predictor = 0.26 + t.unpredictability * 0.2 + t.adaptation * 0.24;
  const interceptor = 0.24 + t.aggression * 0.36;
  const herder = 0.2 + t.patience * 0.32 + (1 - t.centerBias) * 0.22;

  const sum = stalker + predictor + interceptor + herder || 1;
  const surgeCadence = t.aggression >= 0.64 ? 2 : 3;
  const cadenceOffset = t.aggression >= 0.72 ? -1 : t.patience >= 0.62 ? 1 : 0;
  const monolithAggression = Math.max(
    0.2,
    Math.min(1, 0.35 + t.patience * 0.4 + (1 - t.centerBias) * 0.25),
  );
  const flankTightness = Math.max(0.25, Math.min(1, 0.35 + t.risk * 0.45 + t.adaptation * 0.2));

  return {
    roleWeights: {
      stalker: stalker / sum,
      predictor: predictor / sum,
      interceptor: interceptor / sum,
      herder: herder / sum,
    },
    surgeCadence,
    cadenceOffset,
    monolithAggression,
    flankTightness,
  };
}

/**
 * Picks the next Hunter Role to spawn so the squad forms a balanced,
 * non-redundant hunting team tailored to the active SquadProfile.
 */
export function selectNextHunterRole(params: {
  spawnCount: number;
  existingRoles: readonly HunterRole[];
  squadProfile: SquadProfile;
  signalsCollected: number;
  isRivalMode: boolean;
}): HunterRole {
  // Always ensure early clarity: first ghost is Stalker (or Rival's dominant signature role)
  if (params.spawnCount <= 1) {
    if (!params.isRivalMode) return "stalker";
    const sorted = (
      Object.entries(params.squadProfile.roleWeights) as Array<[HunterRole, number]>
    ).sort((a, b) => b[1] - a[1]);
    return sorted[0]?.[0] ?? "predictor";
  }

  if (params.spawnCount === 2) {
    return params.existingRoles.includes("predictor") ? "interceptor" : "predictor";
  }

  // Score each role by desired weight minus current saturation so squads diversify
  const counts: Record<HunterRole, number> = {
    stalker: 0,
    predictor: 0,
    interceptor: 0,
    herder: 0,
  };
  for (const r of params.existingRoles) {
    counts[r] += 1;
  }

  const roles: HunterRole[] = ["predictor", "interceptor", "herder", "stalker"];
  let bestRole: HunterRole = "predictor";
  let bestScore = -Infinity;

  for (const role of roles) {
    // Keep Herder slightly later on very early solo runs
    const earlyPenalty =
      !params.isRivalMode && params.signalsCollected < 2 && role === "herder" ? 0.25 : 0;
    const score = params.squadProfile.roleWeights[role] / (counts[role] + 1) - earlyPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestRole = role;
    }
  }
  return bestRole;
}

function projectOrbitIntercept(
  player: GridPoint,
  prevDir: MoveDir | null,
  orbitBias: number,
  gridSize: number,
  wrapGrid: boolean,
): GridPoint {
  if (!prevDir) return player;
  // Determine next turn direction along player's dominant orbit
  const cwMap: Record<MoveDir, MoveDir> = { R: "D", D: "L", L: "U", U: "R" };
  const ccwMap: Record<MoveDir, MoveDir> = { R: "U", U: "L", L: "D", D: "R" };

  const step1Dir = prevDir;
  const step2Dir =
    orbitBias > 0.18 ? cwMap[prevDir] : orbitBias < -0.18 ? ccwMap[prevDir] : prevDir;

  const p1 = stepDirPoint(player, step1Dir, gridSize, wrapGrid) ?? player;
  const p2 = stepDirPoint(p1, step2Dir, gridSize, wrapGrid) ?? p1;
  return p2;
}

function openNeighborCount(
  point: GridPoint,
  gridSize: number,
  wrapGrid: boolean,
  monolithSet: Set<string>,
): number {
  let open = 0;
  for (const d of CARDINAL_DIRS) {
    const nb = stepDirPoint(point, d, gridSize, wrapGrid);
    if (nb && !monolithSet.has(`${nb.x},${nb.y}`)) open += 1;
  }
  return open;
}

function getValidHunterMoves(
  from: GridPoint,
  gridSize: number,
  wrapGrid: boolean,
  monolithSet: Set<string>,
): GridPoint[] {
  const moves: GridPoint[] = [];
  for (const d of CARDINAL_DIRS) {
    const nb = stepDirPoint(from, d, gridSize, wrapGrid);
    if (nb && !monolithSet.has(`${nb.x},${nb.y}`)) {
      moves.push(nb);
    }
  }
  return moves.length > 0 ? moves : [from];
}

/**
 * Coordinates the entire Living Hunter Ghost Squad at the end of a turn,
 * committing each ghost's telegraphed `next` (and `next2` on charged surges)
 * deterministically so ghosts flank & intercept without clumping.
 */
export function planHunterSquadMoves(params: {
  seed: string;
  turn: number;
  gridSize: number;
  wrapGrid: boolean;
  player: GridPoint;
  history: readonly GridPoint[];
  signals: readonly { position: GridPoint }[];
  nextSignal: GridPoint | null;
  monoliths: readonly { position: GridPoint }[];
  echoes: readonly HunterEchoInput[];
  learner: LiveRunLearner;
  effectiveBrain: PlayerBrain;
  squadProfile: SquadProfile;
  adaptationPct: number;
  phase: number;
  isRivalMode: boolean;
}): Map<number, PlannedHunterStep> {
  const result = new Map<number, PlannedHunterStep>();
  if (params.echoes.length === 0) return result;

  const monolithSet = new Set(params.monoliths.map((m) => `${m.position.x},${m.position.y}`));
  const adaptation = params.adaptationPct / 100;

  // Legal player actions next turn (for habit prediction)
  const legalPlayerActions: MoveAction[] = ["P"];
  for (const d of CARDINAL_DIRS) {
    const nb = stepDirPoint(params.player, d, params.gridSize, params.wrapGrid);
    if (nb && !monolithSet.has(`${nb.x},${nb.y}`)) legalPlayerActions.push(d);
  }

  // Nearest ghost to player (context for threat-dodge reflex prediction)
  let nearestEchoPos: GridPoint | null = null;
  let nearestEchoDist = Infinity;
  for (const e of params.echoes) {
    const dist = manhattan(params.player, e.position, params.gridSize, params.wrapGrid);
    if (dist < nearestEchoDist) {
      nearestEchoDist = dist;
      nearestEchoPos = e.position;
    }
  }

  const primarySignal = params.signals[0]?.position ?? params.nextSignal ?? null;

  // Predict player's next-action distribution from learned brain + live run habits
  const actionProbs = predictNextActions({
    player: params.player,
    gridSize: params.gridSize,
    wrapGrid: params.wrapGrid,
    prevAction: params.learner.prevAction,
    prevDir: params.learner.prevDir,
    signalPos: primarySignal,
    nearestEchoPos,
    nearestEchoDist,
    legalActions: legalPlayerActions,
    brain: params.effectiveBrain,
  });

  const rankedActions = (Object.entries(actionProbs) as Array<[MoveAction, number]>).sort(
    (a, b) => b[1] - a[1],
  );

  const actionToPoint = (act: MoveAction | undefined): GridPoint => {
    if (!act || act === "P") return params.player;
    return stepDirPoint(params.player, act, params.gridSize, params.wrapGrid) ?? params.player;
  };

  const predictedTile1 = actionToPoint(rankedActions[0]?.[0]);
  const predictedTile2 = actionToPoint(rankedActions[1]?.[0]);
  const orbitTarget = projectOrbitIntercept(
    params.player,
    params.learner.prevDir,
    params.effectiveBrain.orbitBias,
    params.gridSize,
    params.wrapGrid,
  );

  // Squad centroid for flank opposition calculations
  const centroid = {
    x: params.echoes.reduce((s, e) => s + e.position.x, 0) / params.echoes.length,
    y: params.echoes.reduce((s, e) => s + e.position.y, 0) / params.echoes.length,
  };

  // Plan in priority order so highest-intel roles claim primary intercept lanes first
  const roleOrder: Record<HunterRole, number> = {
    predictor: 0,
    interceptor: 1,
    herder: 2,
    stalker: 3,
  };
  const ordered = [...params.echoes].sort(
    (a, b) => roleOrder[a.role] - roleOrder[b.role] || a.id - b.id,
  );

  const claimedTargets = new Set<string>();
  const claimedPoints: GridPoint[] = [];

  for (const echo of ordered) {
    const candidates = getValidHunterMoves(
      echo.position,
      params.gridSize,
      params.wrapGrid,
      monolithSet,
    );

    // Determine role-specific tactical goal
    let goalTile: GridPoint = params.player;
    let intent: HunterIntent = "trail";

    if (echo.role === "predictor") {
      const p1Key = `${predictedTile1.x},${predictedTile1.y}`;
      goalTile = claimedTargets.has(p1Key) ? predictedTile2 : predictedTile1;
      intent = "predict";
    } else if (echo.role === "interceptor") {
      if (primarySignal) {
        // Compute tile guarding the signal on the player's approach side
        const sigNeighbors = getValidHunterMoves(
          primarySignal,
          params.gridSize,
          params.wrapGrid,
          monolithSet,
        );
        let bestGuard = primarySignal;
        let bestGuardScore = -Infinity;
        for (const nb of sigNeighbors) {
          const distToPlayer = manhattan(nb, params.player, params.gridSize, params.wrapGrid);
          const heat = params.effectiveBrain.heatmap[canonicalIndex(nb, params.gridSize)] ?? 0.25;
          const score = -distToPlayer * 0.9 + heat * 1.4;
          if (score > bestGuardScore) {
            bestGuardScore = score;
            bestGuard = nb;
          }
        }
        const playerDistToSig = manhattan(
          params.player,
          primarySignal,
          params.gridSize,
          params.wrapGrid,
        );
        goalTile = playerDistToSig <= 2 ? predictedTile1 : bestGuard;
      } else {
        goalTile = predictedTile1;
      }
      intent = "guard";
    } else if (echo.role === "herder") {
      // Approach from opposite side of squad centroid to pinch the player toward low-exit tiles
      const oppX = Math.max(
        0,
        Math.min(params.gridSize - 1, Math.round(params.player.x * 2 - centroid.x)),
      );
      const oppY = Math.max(
        0,
        Math.min(params.gridSize - 1, Math.round(params.player.y * 2 - centroid.y)),
      );
      goalTile = { x: oppX, y: oppY };
      intent = "flank";
    } else {
      // Stalker: transitions from shadowing recent history to cutting across player's orbit
      if (adaptation >= 0.34 && Math.abs(params.effectiveBrain.orbitBias) >= 0.16) {
        goalTile = orbitTarget;
        intent = "cut";
      } else {
        const trailIdx = Math.max(0, params.history.length - 3);
        goalTile = adaptation >= 0.45 ? params.player : (params.history[trailIdx] ?? params.player);
        intent = adaptation >= 0.45 ? "cut" : "trail";
      }
    }

    // Score each 1-step candidate tile
    const chooseBestStep = (
      from: GridPoint,
      options: GridPoint[],
      prevPos: GridPoint | null,
      salt: string,
    ): GridPoint => {
      let best = options[0] ?? from;
      let bestScore = -Infinity;

      for (const cand of options) {
        const key = `${cand.x},${cand.y}`;
        const distGoal = manhattan(cand, goalTile, params.gridSize, params.wrapGrid);
        const distPlayer = manhattan(cand, params.player, params.gridSize, params.wrapGrid);

        let score = -distGoal * (1.55 + adaptation * 0.75);

        // Mild pressure toward player so ghosts always feel menacing
        score += -distPlayer * (0.28 + params.squadProfile.flankTightness * 0.25);

        // Predictor & Stalker prize landing on hot heatmap tiles the player favors
        if (echo.role === "predictor" || echo.role === "stalker") {
          const heat = params.effectiveBrain.heatmap[canonicalIndex(cand, params.gridSize)] ?? 0.25;
          score += heat * (0.75 + adaptation * 0.65);
        }

        // Herder prefers cutting off center escapes if player is near edge
        if (echo.role === "herder") {
          const exits = openNeighborCount(cand, params.gridSize, params.wrapGrid, monolithSet);
          if (isEdgeTile(params.player, params.gridSize) && !isEdgeTile(cand, params.gridSize)) {
            score += 0.85;
          }
          score += exits * 0.12;
        }

        // Strongly prevent clumping onto the same tile or hugging sibling ghosts
        if (claimedTargets.has(key)) {
          score -= 9.5;
        } else {
          for (const sib of claimedPoints) {
            const sibDist = manhattan(cand, sib, params.gridSize, params.wrapGrid);
            if (sibDist === 1) score -= 1.15;
          }
        }

        // Avoid pointless back-and-forth oscillation unless it's a direct trap
        if (prevPos && samePt(cand, prevPos) && distPlayer > 1) {
          score -= 0.75;
        }

        // Early-game readability grace: avoid instantly boxing a brand-new player before turn 10
        if (params.turn < 10 && !params.isRivalMode && distPlayer === 0) {
          score -= 0.45;
        }

        score += deterministicTieBreak(params.seed, `${params.turn}:${echo.id}:${salt}:${key}`);

        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      return best;
    };

    const next = chooseBestStep(echo.position, candidates, echo.previous, "s1");
    let next2: GridPoint | null = null;

    // Charged Interceptor surge! Telegraphs a full 2-step intercept vector in Phase 2+ or Rival mode
    const canSurge =
      echo.role === "interceptor" &&
      echo.swiftCharge >= params.squadProfile.surgeCadence &&
      (params.phase >= 2 || params.isRivalMode);

    if (canSurge) {
      const step2Options = getValidHunterMoves(
        next,
        params.gridSize,
        params.wrapGrid,
        monolithSet,
      ).filter((pt) => !samePt(pt, echo.position));
      if (step2Options.length > 0) {
        next2 = chooseBestStep(next, step2Options, echo.position, "s2");
        intent = "surge";
      }
    }

    const finalLanding = next2 ?? next;
    claimedTargets.add(`${finalLanding.x},${finalLanding.y}`);
    claimedPoints.push(finalLanding);

    result.set(echo.id, {
      next,
      next2,
      intent,
      targetTile: goalTile,
    });
  }

  return result;
}

/**
 * Deterministically chooses a fair, exciting spawn tile for a new Hunter Ghost:
 * prefers the player's past trail at distance >= 3, falling back to an edge tile
 * opposite the player so no ghost ever cheap-spawns directly under your feet.
 */
export function pickHunterSpawnTile(params: {
  seed: string;
  turn: number;
  delay: number;
  gridSize: number;
  wrapGrid: boolean;
  player: GridPoint;
  history: readonly GridPoint[];
  echoPositions: readonly GridPoint[];
  monoliths: readonly GridPoint[];
  signals: readonly GridPoint[];
  mirrored: boolean;
}): GridPoint {
  const blocked = new Set<string>([
    `${params.player.x},${params.player.y}`,
    ...params.monoliths.map((p) => `${p.x},${p.y}`),
    ...params.echoPositions.map((p) => `${p.x},${p.y}`),
    ...params.signals.map((p) => `${p.x},${p.y}`),
  ]);

  const transform = (pt: GridPoint): GridPoint =>
    params.mirrored ? { x: params.gridSize - 1 - pt.x, y: params.gridSize - 1 - pt.y } : pt;

  // 1. Try canonical history[turn - delay] if at fair distance >= 3
  const baseIdx = Math.max(0, Math.min(params.history.length - 1, params.turn - params.delay));
  const rawPrimary = params.history[baseIdx];
  if (rawPrimary) {
    const primary = transform(rawPrimary);
    const key = `${primary.x},${primary.y}`;
    if (
      !blocked.has(key) &&
      manhattan(primary, params.player, params.gridSize, params.wrapGrid) >= 3
    ) {
      return primary;
    }
  }

  // 2. Scan recent history for the cleanest tile at distance >= 3
  for (let offset = 1; offset <= 12; offset++) {
    const idx = Math.max(0, baseIdx - offset);
    const raw = params.history[idx];
    if (!raw) continue;
    const cand = transform(raw);
    const key = `${cand.x},${cand.y}`;
    if (
      !blocked.has(key) &&
      manhattan(cand, params.player, params.gridSize, params.wrapGrid) >= 3
    ) {
      return cand;
    }
  }

  // 3. Fallback: pick an unblocked perimeter tile furthest from the player
  let best: GridPoint = { x: 0, y: 0 };
  let bestScore = -Infinity;
  for (let y = 0; y < params.gridSize; y++) {
    for (let x = 0; x < params.gridSize; x++) {
      const pt = { x, y };
      const key = `${x},${y}`;
      if (blocked.has(key)) continue;
      const dist = manhattan(pt, params.player, params.gridSize, params.wrapGrid);
      const edgeBonus = isEdgeTile(pt, params.gridSize) ? 0.6 : 0;
      const score =
        dist + edgeBonus + deterministicTieBreak(params.seed, `spawn:${params.turn}:${key}`);
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
  }
  return best;
}

export function getTopPredictedAction(params: {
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
}): MoveAction | null {
  if (params.legalActions.length === 0) return null;
  const probs = predictNextActions(params);
  let bestAct: MoveAction | null = null;
  let bestProb = -1;
  for (const act of params.legalActions) {
    const p = probs[act] ?? 0;
    if (p > bestProb) {
      bestProb = p;
      bestAct = act;
    }
  }
  return bestAct;
}
