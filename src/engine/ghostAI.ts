import {
  canonicalIndex,
  isEdgeTile,
  predictNextActions,
  relativeGemDirection,
  type GridPoint,
  type LiveRunLearner,
  type MoveAction,
  type MoveDir,
  type PlayerBrain,
  type PredictContextEcho,
} from "./playerModel.ts";

export type HunterRole = "stalker" | "predictor" | "interceptor" | "herder";
export type HunterIntent = "trail" | "cut" | "predict" | "guard" | "flank" | "surge";

export type BackgroundPressure = {
  /** 0..1 continuous background intelligence & intensity factor */
  intensity: number;
  /** -1 (faster/harder), 0 (baseline), +1 (breather/easier) silent cadence shift */
  cadenceShift: number;
  /** 0..1 how strongly ghosts predict habits vs shadow trails */
  predictionWeight: number;
};

export type SquadProfile = {
  roleWeights: Record<HunterRole, number>;
  surgeCadence: number; // 2 = aggressive (every 3rd turn), 3 = standard (every 4th)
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
  return ((h >>> 0) % 1000) / 100000;
}

/**
 * Silently computes background difficulty & ghost intelligence scaling for ANY
 * level (Easy, Medium, Hard, Daily, Rival) based on:
 * - Starting level baseline
 * - The player's long-term skill profile (so experienced players get sharper challenges)
 * - Live in-run Flow momentum, predictability, and recovery breathing room after shield hits
 */
export function computeBackgroundPressure(params: {
  difficulty: "easy" | "medium" | "hard";
  turn: number;
  flow: number;
  signalsCollected: number;
  recentShieldBreak: boolean;
  learner: LiveRunLearner;
  playerBrain: PlayerBrain;
  rivalGhostLevel?: number;
}): BackgroundPressure {
  const baseFloor =
    params.difficulty === "easy" ? 0.14 : params.difficulty === "hard" ? 0.56 : 0.32;
  const skillBoost =
    params.playerBrain.runsAnalyzed > 0
      ? Math.min(
          0.22,
          (params.playerBrain.avgPeakFlow - 1) * 0.03 + params.playerBrain.traits.adaptation * 0.12,
        )
      : 0;
  const turnRamp = Math.min(0.36, (params.turn / 40) * 0.36);
  const flowBoost = Math.min(0.2, ((params.flow - 1) / 6) * 0.2);
  const habitClarity = Math.min(0.16, params.learner.predictability * 0.18);
  const rivalBoost = params.rivalGhostLevel ? Math.min(0.2, params.rivalGhostLevel * 0.011) : 0;
  const recoveryEase = params.recentShieldBreak ? 0.18 : 0;

  const intensity = Math.max(
    0.08,
    Math.min(
      1,
      baseFloor + skillBoost + turnRamp + flowBoost + habitClarity + rivalBoost - recoveryEase,
    ),
  );

  // Dynamic cadence modulation: tighten when cruising in high flow, breathe when recovering
  let cadenceShift = 0;
  if (
    params.recentShieldBreak ||
    (params.turn > 18 &&
      params.flow === 1 &&
      params.learner.parTotal >= 3 &&
      params.learner.parHits / params.learner.parTotal < 0.35)
  ) {
    cadenceShift = 1;
  } else if (params.flow >= 5 || (intensity >= 0.78 && params.signalsCollected >= 4)) {
    cadenceShift = -1;
  }

  const predictionWeight = Math.max(
    0.15,
    Math.min(1, intensity * 0.9 + (params.difficulty === "hard" ? 0.15 : 0)),
  );

  return { intensity, cadenceShift, predictionWeight };
}

/**
 * Translates a player's (or Rival friend's) Playstyle Brain into distinct
 * Ghost Squad tactical DNA so every opponent feels unique to play against.
 */
export function computeSquadProfile(
  effectivePlayerBrain: PlayerBrain,
  rivalBrain?: PlayerBrain | null,
): SquadProfile {
  const styleSource = rivalBrain ?? effectivePlayerBrain;
  const t = styleSource.traits;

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

export function selectNextHunterRole(params: {
  spawnCount: number;
  existingRoles: readonly HunterRole[];
  squadProfile: SquadProfile;
  signalsCollected: number;
  difficulty: "easy" | "medium" | "hard";
  isRivalMode: boolean;
}): HunterRole {
  // Always ensure a Predictor is on the board early (or restored if cleared by a Prism)
  if (!params.existingRoles.includes("predictor")) {
    return "predictor";
  }

  if (params.spawnCount === 2) {
    if (!params.isRivalMode && params.difficulty === "easy") return "stalker";
    return params.squadProfile.roleWeights.interceptor >= params.squadProfile.roleWeights.stalker
      ? "interceptor"
      : "stalker";
  }

  const counts: Record<HunterRole, number> = {
    stalker: 0,
    predictor: 0,
    interceptor: 0,
    herder: 0,
  };
  for (const r of params.existingRoles) {
    counts[r] += 1;
  }

  const roles: HunterRole[] = ["interceptor", "herder", "stalker", "predictor"];
  let bestRole: HunterRole = "interceptor";
  let bestScore = -Infinity;

  for (const role of roles) {
    const earlyPenalty =
      !params.isRivalMode &&
      params.difficulty === "easy" &&
      params.signalsCollected < 3 &&
      role === "herder"
        ? 0.3
        : 0;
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
  pressure: BackgroundPressure;
  phase: number;
  difficulty: "easy" | "medium" | "hard";
  isRivalMode: boolean;
}): Map<number, PlannedHunterStep> {
  const result = new Map<number, PlannedHunterStep>();
  if (params.echoes.length === 0) return result;

  const monolithSet = new Set(params.monoliths.map((m) => `${m.position.x},${m.position.y}`));
  const intensity = params.pressure.intensity;

  const legalPlayerActions: MoveAction[] = ["P"];
  for (const d of CARDINAL_DIRS) {
    const nb = stepDirPoint(params.player, d, params.gridSize, params.wrapGrid);
    if (nb && !monolithSet.has(`${nb.x},${nb.y}`)) legalPlayerActions.push(d);
  }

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
  const openExits = openNeighborCount(params.player, params.gridSize, params.wrapGrid, monolithSet);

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
    learner: params.learner,
    monoliths: params.monoliths,
    openExits,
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

  // Rank player's cardinal escape exits so the squad coordinates to seal distinct exits
  const curPlayerSigDist = primarySignal
    ? manhattan(params.player, primarySignal, params.gridSize, params.wrapGrid)
    : 0;
  const escapeExits: Array<{ dir: MoveDir; point: GridPoint; key: string; value: number }> = [];
  for (const d of CARDINAL_DIRS) {
    const nb = stepDirPoint(params.player, d, params.gridSize, params.wrapGrid);
    if (!nb || monolithSet.has(`${nb.x},${nb.y}`)) continue;
    const key = `${nb.x},${nb.y}`;
    const openNbs = openNeighborCount(nb, params.gridSize, params.wrapGrid, monolithSet);
    const sigCloser =
      primarySignal &&
      manhattan(nb, primarySignal, params.gridSize, params.wrapGrid) < curPlayerSigDist
        ? 0.35
        : 0;
    const val = (actionProbs[d] ?? 0.2) * 2.2 + openNbs * 0.24 + sigCloser;
    escapeExits.push({ dir: d, point: nb, key, value: val });
  }
  escapeExits.sort((a, b) => b.value - a.value);

  const centroid = {
    x: params.echoes.reduce((s, e) => s + e.position.x, 0) / params.echoes.length,
    y: params.echoes.reduce((s, e) => s + e.position.y, 0) / params.echoes.length,
  };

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
  const claimedExits = new Set<string>();
  const claimedPoints: GridPoint[] = [];

  const pickBestUnclaimedExit = (preferOppositeCentroid = false): GridPoint | null => {
    const unclaimed = escapeExits.filter((ex) => !claimedExits.has(ex.key));
    const pool = unclaimed.length > 0 ? unclaimed : escapeExits;
    if (pool.length === 0) return null;
    if (!preferOppositeCentroid) return pool[0]!.point;

    const oppX = Math.max(
      0,
      Math.min(params.gridSize - 1, Math.round(params.player.x * 2 - centroid.x)),
    );
    const oppY = Math.max(
      0,
      Math.min(params.gridSize - 1, Math.round(params.player.y * 2 - centroid.y)),
    );
    const oppPt = { x: oppX, y: oppY };
    let best = pool[0]!.point;
    let bestScore = -Infinity;
    for (const ex of pool) {
      const distOpp = manhattan(ex.point, oppPt, params.gridSize, params.wrapGrid);
      const s = ex.value - distOpp * 0.45;
      if (s > bestScore) {
        bestScore = s;
        best = ex.point;
      }
    }
    return best;
  };

  for (const echo of ordered) {
    const candidates = getValidHunterMoves(
      echo.position,
      params.gridSize,
      params.wrapGrid,
      monolithSet,
    );

    let goalTile: GridPoint = params.player;
    let intent: HunterIntent = "trail";
    let assignedExit: GridPoint | null = null;

    if (echo.role === "predictor") {
      const p1Key = `${predictedTile1.x},${predictedTile1.y}`;
      goalTile = claimedTargets.has(p1Key) ? predictedTile2 : predictedTile1;
      if (!samePt(goalTile, params.player)) {
        assignedExit = goalTile;
        claimedExits.add(`${goalTile.x},${goalTile.y}`);
      }
      intent = "predict";
    } else if (echo.role === "interceptor") {
      if (primarySignal) {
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
        if (playerDistToSig <= 2) {
          const exitToClose = pickBestUnclaimedExit(false) ?? predictedTile1;
          goalTile = exitToClose;
          assignedExit = exitToClose;
          claimedExits.add(`${exitToClose.x},${exitToClose.y}`);
        } else {
          goalTile = bestGuard;
          const exitBetween = escapeExits.find(
            (ex) =>
              !claimedExits.has(ex.key) &&
              manhattan(ex.point, primarySignal, params.gridSize, params.wrapGrid) <
                curPlayerSigDist,
          );
          if (exitBetween) {
            assignedExit = exitBetween.point;
            claimedExits.add(exitBetween.key);
          }
        }
      } else {
        const exitToClose = pickBestUnclaimedExit(false) ?? predictedTile1;
        goalTile = exitToClose;
        assignedExit = exitToClose;
        claimedExits.add(`${exitToClose.x},${exitToClose.y}`);
      }
      intent = "guard";
    } else if (echo.role === "herder") {
      const oppExit = pickBestUnclaimedExit(true);
      if (oppExit) {
        goalTile = oppExit;
        assignedExit = oppExit;
        claimedExits.add(`${oppExit.x},${oppExit.y}`);
      } else {
        const oppX = Math.max(
          0,
          Math.min(params.gridSize - 1, Math.round(params.player.x * 2 - centroid.x)),
        );
        const oppY = Math.max(
          0,
          Math.min(params.gridSize - 1, Math.round(params.player.y * 2 - centroid.y)),
        );
        goalTile = { x: oppX, y: oppY };
      }
      intent = "flank";
    } else {
      // Stalker: close remaining uncovered escape exit when squad has >= 3 hunters or Phase 2+
      const openUnclaimedExit =
        ordered.length >= 3 || params.phase >= 2
          ? (escapeExits.find((ex) => !claimedExits.has(ex.key))?.point ?? null)
          : null;
      if (openUnclaimedExit) {
        goalTile = openUnclaimedExit;
        assignedExit = openUnclaimedExit;
        claimedExits.add(`${openUnclaimedExit.x},${openUnclaimedExit.y}`);
        intent = "cut";
      } else if (intensity >= 0.34 && Math.abs(params.effectiveBrain.orbitBias) >= 0.16) {
        goalTile = orbitTarget;
        intent = "cut";
      } else {
        const trailIdx = Math.max(0, params.history.length - 3);
        goalTile = intensity >= 0.45 ? params.player : (params.history[trailIdx] ?? params.player);
        intent = intensity >= 0.45 ? "cut" : "trail";
      }
    }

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

        let score = -distGoal * (1.45 + params.pressure.predictionWeight * 0.85);
        score += -distPlayer * (0.25 + params.squadProfile.flankTightness * 0.28);

        if (assignedExit && samePt(cand, assignedExit)) {
          score += 0.55 + intensity * 0.85;
        }

        if (echo.role === "predictor" || echo.role === "stalker") {
          const heat = params.effectiveBrain.heatmap[canonicalIndex(cand, params.gridSize)] ?? 0.25;
          score += heat * (0.7 + intensity * 0.7);
        }

        if (echo.role === "herder") {
          const exits = openNeighborCount(cand, params.gridSize, params.wrapGrid, monolithSet);
          if (isEdgeTile(params.player, params.gridSize) && !isEdgeTile(cand, params.gridSize)) {
            score += 0.85;
          }
          score += exits * 0.12;
        }

        if (claimedTargets.has(key)) {
          score -= 9.5;
        } else {
          for (const sib of claimedPoints) {
            const sibDist = manhattan(cand, sib, params.gridSize, params.wrapGrid);
            if (sibDist === 1) score -= 1.05;
          }
        }

        if (prevPos && samePt(cand, prevPos) && distPlayer > 1) {
          score -= 0.75;
        }

        // Gentle opening grace on Easy/Medium so turns 1..10 feel crisp and inviting
        if (
          params.turn < 10 &&
          params.difficulty !== "hard" &&
          !params.isRivalMode &&
          distPlayer === 0
        ) {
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

    const surgeAllowed =
      params.phase >= 2 || params.difficulty === "hard" || params.isRivalMode || intensity >= 0.65;
    const canSurge =
      echo.role === "interceptor" &&
      echo.swiftCharge >= params.squadProfile.surgeCadence &&
      surgeAllowed;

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
  learner?: LiveRunLearner;
  echoes?: readonly PredictContextEcho[];
  monoliths?: readonly { position: GridPoint }[];
}): MoveAction | null {
  if (params.legalActions.length === 0) return null;
  const monolithSet = new Set(
    (params.monoliths ?? []).map((m) => `${m.position.x},${m.position.y}`),
  );
  const openExits = openNeighborCount(params.player, params.gridSize, params.wrapGrid, monolithSet);
  const probs = predictNextActions({
    ...params,
    openExits,
  });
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

export function computeReadPrediction(params: {
  player: GridPoint;
  gridSize: number;
  wrapGrid: boolean;
  signalPos: GridPoint | null;
  nearestEchoPos: GridPoint | null;
  nearestEchoDist: number;
  legalActions: readonly MoveAction[];
  brain: PlayerBrain;
  learner: LiveRunLearner;
  echoes: readonly PredictContextEcho[];
  monoliths: readonly { position: GridPoint }[];
}): { action: MoveAction; tile: GridPoint; confidence: number; reason: string } | null {
  if (params.legalActions.length === 0) return null;
  const monolithSet = new Set(params.monoliths.map((m) => `${m.position.x},${m.position.y}`));
  const openExits = openNeighborCount(params.player, params.gridSize, params.wrapGrid, monolithSet);
  const probs = predictNextActions({
    player: params.player,
    gridSize: params.gridSize,
    wrapGrid: params.wrapGrid,
    prevAction: params.learner.prevAction,
    prevDir: params.learner.prevDir,
    signalPos: params.signalPos,
    nearestEchoPos: params.nearestEchoPos,
    nearestEchoDist: params.nearestEchoDist,
    legalActions: params.legalActions,
    brain: params.brain,
    learner: params.learner,
    echoes: params.echoes,
    monoliths: params.monoliths,
    openExits,
  });

  let bestAct: MoveAction = params.legalActions[0]!;
  let bestProb = -1;
  for (const act of params.legalActions) {
    const p = probs[act] ?? 0;
    if (p > bestProb) {
      bestProb = p;
      bestAct = act;
    }
  }

  const tile =
    bestAct === "P"
      ? params.player
      : (stepDirPoint(params.player, bestAct, params.gridSize, params.wrapGrid) ?? params.player);
  const gemDir = relativeGemDirection(
    params.player,
    params.signalPos,
    params.gridSize,
    params.wrapGrid,
  );
  const recent = params.learner.recentActions.join("") || "start";
  const reason = `seq:${recent}|gem:${gemDir}|dist:${Math.min(9, params.nearestEchoDist)}`;

  return {
    action: bestAct,
    tile,
    confidence: Math.round(Math.max(0, Math.min(1, bestProb)) * 1000) / 1000,
    reason,
  };
}
