export const GRID_SIZE = 6;
export const ECHO_INTERVAL = 10;
export type Point = { x: number; y: number };
export type Direction = 'U' | 'D' | 'L' | 'R';
export type GameState = {
  seed: string; turn: number; player: Point; history: Point[]; moves: string;
  target: Point; score: number; status: 'idle' | 'playing' | 'dead';
};
export type Ghost = { position: Point; next: Point | undefined; previous: Point | undefined; delay: number };
export const sameTile = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return hash >>> 0;
}
export function mulberry32(seed: number): () => number {
  return () => {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function getGhosts(state: Pick<GameState, 'turn' | 'history'>): Ghost[] {
  const ghosts: Ghost[] = [];
  for (let delay = ECHO_INTERVAL; delay <= state.turn; delay += ECHO_INTERVAL) {
    const index = state.turn - delay;
    const position = state.history[index];
    if (position) ghosts.push({ position, previous: state.history[index - 1], next: state.history[index + 1], delay });
  }
  return ghosts;
}
export function targetCandidates(state: Pick<GameState, 'turn' | 'history' | 'player'>): Point[] {
  const occupied = [...getGhosts(state).map(g => g.position), ...getGhosts({ ...state, turn: state.turn + 1 }).map(g => g.position)];
  const candidates: Point[] = [];
  for (let y = 0; y < GRID_SIZE; y++) for (let x = 0; x < GRID_SIZE; x++) {
    const point = { x, y };
    if (distance(point, state.player) >= 2 && !occupied.some(p => sameTile(p, point))) candidates.push(point);
  }
  return candidates;
}
export function spawnTarget(state: Pick<GameState, 'turn' | 'history' | 'player' | 'seed' | 'score'>): Point | null {
  const choices = targetCandidates(state);
  return choices[Math.floor(mulberry32(hashSeed(`${state.seed}:${state.score}`))() * choices.length)] ?? null;
}
export function createGame(seed: string): GameState {
  const player = { x: 2, y: 3 };
  const state: GameState = { seed, turn: 0, player, history: [player], moves: '', target: { x: 5, y: 0 }, score: 0, status: 'playing' };
  state.target = spawnTarget(state) ?? state.target;
  return state;
}
const DELTAS: Record<Direction, Point> = { U: { x: 0, y: -1 }, D: { x: 0, y: 1 }, L: { x: -1, y: 0 }, R: { x: 1, y: 0 } };
export function step(state: GameState, direction: Direction): GameState {
  if (state.status !== 'playing') return state;
  const delta = DELTAS[direction];
  const player = { x: state.player.x + delta.x, y: state.player.y + delta.y };
  if (player.x < 0 || player.x >= GRID_SIZE || player.y < 0 || player.y >= GRID_SIZE) return state;
  const next: GameState = { ...state, player, turn: state.turn + 1, history: [...state.history, player], moves: state.moves + direction };
  const collision = getGhosts(next).some(ghost => sameTile(player, ghost.position) || (ghost.previous && sameTile(state.player, ghost.position) && sameTile(player, ghost.previous)));
  if (collision) return { ...next, status: 'dead' };
  if (sameTile(player, state.target)) {
    next.score += 1;
    // A crowded board may have no legal spawn. Retain the collected tile until
    // a legal target opens; never spawn a target on an unsafe fallback tile.
    next.target = spawnTarget(next) ?? player;
  } else if (sameTile(state.target, state.player)) {
    next.target = spawnTarget(next) ?? state.target;
  }
  return next;
}
export function swipeDirection(dx: number, dy: number): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U');
}
export function dailySeed(date = new Date()): string { return date.toISOString().slice(0, 10); }
export function bestScore(previous: number, score: number): number { return Math.max(previous, score); }
