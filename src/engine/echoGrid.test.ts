import { describe, expect, it } from 'vitest';
import { bestScore, createGame, dailySeed, distance, getGhosts, mulberry32, sameTile, spawnTarget, step, swipeDirection, targetCandidates, type GameState, type Point } from './echoGrid';
function stateAt(history: Point[]): GameState {
  const base = createGame('test');
  return { ...base, history, turn: history.length - 1, player: history.at(-1) ?? base.player, target: { x: 5, y: 5 } };
}
describe('Echo Grid rules', () => {
  it('reproduces the same seeded random sequence and initial target', () => {
    const first = mulberry32(123); const second = mulberry32(123);
    expect(Array.from({ length: 20 }, first)).toEqual(Array.from({ length: 20 }, second));
    expect(createGame('2026-12-12')).toEqual(createGame('2026-12-12'));
  });
  it('ignores walls without advancing turns, history, targets or echoes', () => {
    const state = stateAt([{ x: 0, y: 0 }]);
    expect(step(state, 'L')).toBe(state); expect(step(state, 'U')).toBe(state);
  });
  it('records successful turns in compact replay moves and history', () => {
    const state = step(createGame('replay'), 'U');
    expect(state.turn).toBe(1); expect(state.moves).toBe('U');
    expect(state.history).toEqual([{ x: 2, y: 3 }, { x: 2, y: 2 }]);
  });
  it('creates ghosts every ten turns with exact history delays', () => {
    const history = Array.from({ length: 31 }, (_, i) => ({ x: i % 6, y: Math.floor(i / 6) % 6 }));
    expect(getGhosts({ history, turn: 9 })).toHaveLength(0);
    expect(getGhosts({ history, turn: 10 }).map(g => g.position)).toEqual([history[0]]);
    expect(getGhosts({ history, turn: 30 }).map(g => g.position)).toEqual([history[20], history[10], history[0]]);
    expect(getGhosts({ history, turn: 30 })[0]?.next).toEqual(history[21]);
  });
  it('dies when landing on a ghost after both move', () => {
    const history = [{ x: 1, y: 0 }, ...Array.from({ length: 8 }, () => ({ x: 2, y: 2 })), { x: 0, y: 0 }];
    expect(step(stateAt(history), 'R').status).toBe('dead');
  });
  it('dies in a head-on swap even when final tiles are different', () => {
    const history = [{ x: 1, y: 0 }, { x: 0, y: 0 }, ...Array.from({ length: 8 }, () => ({ x: 2, y: 2 })), { x: 0, y: 0 }];
    const next = step(stateAt(history), 'R');
    expect(next.status).toBe('dead');
    expect(sameTile(next.player, getGhosts(next)[0]?.position ?? { x: -1, y: -1 })).toBe(false);
  });
  it('does not report a swap with a ghost that has only just appeared', () => {
    const history = [{ x: 1, y: 0 }, ...Array.from({ length: 8 }, () => ({ x: 2, y: 2 })), { x: 1, y: 0 }];
    expect(step(stateAt(history), 'R').status).toBe('playing');
  });
  it('awards one point for a signal and chooses a deterministic safe target', () => {
    const state = { ...createGame('signal'), target: { x: 3, y: 3 } };
    const next = step(state, 'R');
    expect(next.score).toBe(1); expect(distance(next.player, next.target)).toBeGreaterThanOrEqual(2);
    expect(step(state, 'R').target).toEqual(next.target);
  });
  it('excludes player-near tiles and both current and next ghost tiles from targets', () => {
    const history = [{ x: 0, y: 0 }, { x: 1, y: 0 }, ...Array.from({ length: 9 }, () => ({ x: 5, y: 5 }))];
    const state = stateAt(history);
    const candidates = targetCandidates(state);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every(p => distance(p, state.player) >= 2)).toBe(true);
    expect(candidates.some(p => sameTile(p, { x: 0, y: 0 }) || sameTile(p, { x: 1, y: 0 }))).toBe(false);
    expect(candidates).toContainEqual(spawnTarget(state));
  });
  it('reserves the first echo spawn tile on turn nine', () => {
    const history = [{ x: 0, y: 0 }, ...Array.from({ length: 9 }, () => ({ x: 5, y: 5 }))];
    expect(targetCandidates(stateAt(history))).not.toContainEqual({ x: 0, y: 0 });
  });
  it('never advances a dead run', () => {
    const state: GameState = { ...createGame('dead'), status: 'dead' };
    expect(step(state, 'U')).toBe(state);
  });
  it('ignores sub-25px swipes and uses the dominant axis', () => {
    expect(swipeDirection(24, -24)).toBe(null); expect(swipeDirection(25, 2)).toBe('R');
    expect(swipeDirection(-30, 10)).toBe('L'); expect(swipeDirection(5, -40)).toBe('U'); expect(swipeDirection(5, 40)).toBe('D');
  });
  it('uses UTC dates for the shared daily seed', () => {
    expect(dailySeed(new Date('2026-12-12T23:59:59Z'))).toBe('2026-12-12');
    expect(dailySeed(new Date('2026-12-13T00:00:00Z'))).toBe('2026-12-13');
  });
  it('never lowers a personal best', () => { expect(bestScore(8, 3)).toBe(8); expect(bestScore(8, 9)).toBe(9); });
});
