import {
  canonicalIndex,
  isCenterTile,
  isEdgeTile,
  type GridPoint,
  type LiveRunLearner,
  type PlayerBrain,
} from "./playerModel.ts";
import type { SquadProfile } from "./ghostAI.ts";

function manhattan(a: GridPoint, b: GridPoint, gridSize: number, wrapGrid: boolean): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (!wrapGrid) return dx + dy;
  return Math.min(dx, gridSize - dx) + Math.min(dy, gridSize - dy);
}

/**
 * Scores already-validated fair signal candidates so the board gently breaks
 * player autopilot loops while offering dynamic tension/recovery rhythms.
 */
export function selectAdaptiveSignalCandidate(params: {
  candidates: readonly GridPoint[];
  player: GridPoint;
  gridSize: number;
  wrapGrid: boolean;
  effectiveBrain: PlayerBrain;
  squadProfile: SquadProfile;
  recentShieldBreak: boolean;
  flow: number;
}): GridPoint | null {
  if (params.candidates.length === 0) return null;

  let best = params.candidates[0]!;
  let bestScore = -Infinity;

  for (let idx = 0; idx < params.candidates.length; idx++) {
    const pt = params.candidates[idx]!;
    const heat = params.effectiveBrain.heatmap[canonicalIndex(pt, params.gridSize)] ?? 0.25;
    const dist = manhattan(pt, params.player, params.gridSize, params.wrapGrid);

    // Preserve subtle deterministic seeded variety from the stream order
    let score = (params.candidates.length - idx) * 0.015;

    // Anti-autopilot pull: tempt the player into fresher, less-visited geometry
    score += (1 - heat) * 1.4;

    // Pull perimeter huggers across center, and center campers toward outer corners
    if (params.effectiveBrain.traits.centerBias < 0.42 && isCenterTile(pt, params.gridSize)) {
      score += 0.9;
    } else if (params.effectiveBrain.traits.centerBias > 0.62 && isEdgeTile(pt, params.gridSize)) {
      score += 0.65;
    }

    // Dynamic pacing: after a shield break, offer a clean mid-distance recovery line
    if (params.recentShieldBreak) {
      score += dist <= 4 ? 0.95 : -0.4;
    } else if (params.flow >= 5) {
      // In Overdrive, reward slightly longer dramatic cross-board choreography
      score += dist >= 4 ? 0.65 : 0;
    }

    // Aggressive rival squads slightly prefer stretching lanes
    if (params.squadProfile.cadenceOffset < 0 && dist >= 4) {
      score += 0.35;
    }

    if (score > bestScore) {
      bestScore = score;
      best = pt;
    }
  }

  return best;
}

/**
 * Scores already-validated connected monolith candidates to place shifting
 * pillars directly on the player's most-trafficked autopilot highway tiles.
 */
export function selectAdaptiveMonolithCandidate(params: {
  candidates: readonly GridPoint[];
  gridSize: number;
  effectiveBrain: PlayerBrain;
  learner: LiveRunLearner;
  squadProfile: SquadProfile;
}): GridPoint | null {
  if (params.candidates.length === 0) return null;

  const maxLive = Math.max(1, ...params.learner.heatmap);
  let best = params.candidates[0]!;
  let bestScore = -Infinity;

  for (let idx = 0; idx < params.candidates.length; idx++) {
    const pt = params.candidates[idx]!;
    const cIdx = canonicalIndex(pt, params.gridSize);
    const longTermHeat = params.effectiveBrain.heatmap[cIdx] ?? 0.25;
    const liveHeat = (params.learner.heatmap[cIdx] ?? 0) / maxLive;

    // Target hot lanes while keeping deterministic tie-breaking
    let score = liveHeat * 2.1 + longTermHeat * 1.45 + (params.candidates.length - idx) * 0.01;

    // Tactical / Perimeter-countering squads love cutting off center pivots or wall lanes
    if (params.squadProfile.monolithAggression >= 0.6 && !isEdgeTile(pt, params.gridSize)) {
      score += 0.45;
    }

    if (score > bestScore) {
      bestScore = score;
      best = pt;
    }
  }

  return best;
}
