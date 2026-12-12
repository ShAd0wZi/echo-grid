import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, AudioLines, CalendarDays, ChevronRight, CircleHelp, Crosshair, Ghost as GhostIcon, House, Maximize2, RotateCcw, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { bestScore, createGame, dailySeed, ECHO_INTERVAL, getGhosts, sameTile, step, swipeDirection, type Direction, type GameState, type Point } from '../engine/echoGrid';
import { playSound, unlockAudio, vibrate } from '../engine/sound';
import { registerOfflineApp } from '../engine/pwa';

type Mode = 'endless' | 'daily';
const KEY_MAP: Record<string, Direction> = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', a: 'L', s: 'D', d: 'R', W: 'U', A: 'L', S: 'D', D: 'R' };
const DEMO_PLAYER = { x: 2, y: 3 };
const DEMO_GHOSTS = [{ x: 1, y: 1 }, { x: 4, y: 4 }, { x: 3, y: 0 }];
const place = (point: Point): CSSProperties => ({ transform: `translate(${point.x * 100}%, ${point.y * 100}%)` });
function readBest(key: string): number {
  try { const score = Number(localStorage.getItem(key)); return Number.isFinite(score) && score > 0 ? score : 0; } catch { return 0; }
}
function Ring({ turn }: { turn: number }) {
  const remaining = ECHO_INTERVAL - turn % ECHO_INTERVAL;
  return <div className="echo-ring" aria-label={`${remaining} turns until next echo`}><svg viewBox="0 0 40 40" aria-hidden="true"><circle className="ring-track" cx="20" cy="20" r="16" /><circle className="ring-progress" cx="20" cy="20" r="16" strokeDasharray="100.53" strokeDashoffset={100.53 * (1 - remaining / 10)} /></svg><span>{remaining}</span></div>;
}
function Board({ game, bump, flash }: { game: GameState | null; bump: number; flash: number }) {
  const player = game?.player ?? DEMO_PLAYER;
  const ghosts = game ? getGhosts(game) : [];
  const target = game?.target ?? { x: 4, y: 1 };
  const trail = game ? game.history.slice(Math.max(0, game.history.length - 4), -1) : [{ x: 0, y: 3 }, { x: 1, y: 3 }, { x: 2, y: 2 }];
  return <div className={`board-frame ${game?.status === 'dead' ? 'death-shake' : ''}`}>
    <div className="board-topline"><span><i className="status-dot" />{game ? 'SIMULATION LIVE' : 'GRID SYSTEM / READY'}</span><span>6 × 6</span></div>
    <div className={`game-board ${flash ? 'echo-flash' : ''}`} key={`flash-${flash}`} role="img" aria-label={game ? `Game board. Player column ${player.x + 1}, row ${player.y + 1}. Target column ${target.x + 1}, row ${target.y + 1}. ${ghosts.length} active echoes.` : 'Board preview: a cyan player, green signal, and magenta echoes on a six by six grid.'}>
      <div className="tiles">{Array.from({ length: 36 }, (_, index) => <div className={`tile ${game?.status === 'dead' && sameTile({ x: index % 6, y: Math.floor(index / 6) }, player) ? 'killed-tile' : ''}`} key={index}><span /></div>)}</div>
      {trail.map((point, i) => <div className="entity trail-entity" style={{ ...place(point), opacity: (i + 1) * 0.15 }} key={`trail-${i}`}><span /></div>)}
      {ghosts.map(ghost => ghost.next && <div className="entity ghost-next" style={place(ghost.next)} key={`next-${ghost.delay}`}><span /></div>)}
      {!game && <><div className="entity ghost-next" style={place({ x: 2, y: 1 })}><span /></div><div className="entity ghost-next" style={place({ x: 4, y: 3 })}><span /></div></>}
      {(!game || !sameTile(target, player)) && <div className="entity target-entity" style={place(target)}><span className="target-halo" /><span className="target-core" /></div>}
      {(game ? ghosts.map(g => ({ point: g.position, delay: g.delay })) : DEMO_GHOSTS.map((point, i) => ({ point, delay: (i + 1) * 10 }))).map(g => <div className="entity ghost-entity" style={{ ...place(g.point), opacity: Math.max(0.25, 1 - (g.delay / 10 - 1) * 0.2) }} key={g.delay}><span><i /><i /></span></div>)}
      <div className={`entity player-entity ${game?.status === 'dead' ? 'player-dead' : ''}`} style={place(player)}><span className={bump ? 'player-bump' : ''} key={bump}><i /></span></div>
      <span className="board-corner corner-tl" /><span className="board-corner corner-tr" /><span className="board-corner corner-bl" /><span className="board-corner corner-br" />
    </div>
    <div className="board-bottomline"><span>{game ? `SEQUENCE ${String(game.turn).padStart(3, '0')}` : 'AWAITING FIRST INPUT'}</span><span>{game ? `${ghosts.length} ECHO${ghosts.length === 1 ? '' : 'ES'} ACTIVE` : 'YOUR NEXT MOVE IS YOURS.'}</span></div>
  </div>;
}
export function EchoGrid() {
  const [game, setGame] = useState<GameState | null>(null);
  const [mode, setMode] = useState<Mode>('endless');
  const [day, setDay] = useState('');
  const [bests, setBests] = useState({ endless: 0, daily: 0 });
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const [help, setHelp] = useState(false);
  const [bump, setBump] = useState(0);
  const [flash, setFlash] = useState(0);
  const gameRef = useRef<GameState | null>(null);
  const touch = useRef<Point | null>(null);
  const runNumber = useRef(0);
  const gameOver = game?.status === 'dead';
  const active = game?.status === 'playing';
  useEffect(() => {
    const date = dailySeed(); setDay(date);
    setBests({ endless: readBest('echo-grid:best:endless'), daily: readBest(`echo-grid:best:daily:${date}`) });
    try { setMuted(localStorage.getItem('echo-grid:muted') === 'true'); } catch { /* Optional device storage. */ }
    setReady(true); void registerOfflineApp();
  }, []);
  const sync = useCallback((state: GameState | null) => { gameRef.current = state; setGame(state); }, []);
  const start = useCallback(() => {
    unlockAudio(); runNumber.current += 1;
    const seed = mode === 'daily' ? dailySeed() : `${Date.now()}:${runNumber.current}`;
    if (mode === 'daily' && seed !== day) { setDay(seed); setBests(previous => ({ ...previous, daily: readBest(`echo-grid:best:daily:${seed}`) })); }
    const state = createGame(seed); sync(state); setFlash(0); setBump(0); return state;
  }, [mode, day, sync]);
  const move = useCallback((direction: Direction) => {
    if (help) return;
    unlockAudio();
    const current = gameRef.current;
    if (current?.status === 'dead') { start(); return; }
    const state = current ?? start();
    const next = step(state, direction);
    if (next === state) { setBump(count => count + 1); playSound('bump', muted); return; }
    sync(next);
    if (next.status === 'dead') {
      playSound('death', muted); vibrate([45, 20, 70]);
      const key = mode === 'daily' ? `echo-grid:best:daily:${next.seed}` : 'echo-grid:best:endless';
      const best = bestScore(readBest(key), next.score);
      setBests(previous => ({ ...previous, [mode]: Math.max(previous[mode], best) }));
      try { localStorage.setItem(key, String(best)); } catch { /* Keep session best when storage is unavailable. */ }
    } else if (next.turn % 10 === 0) {
      setFlash(count => count + 1); playSound('echo', muted); vibrate([15, 15, 15]);
      if (next.score > state.score) playSound('target', muted);
    } else if (next.score > state.score) { playSound('target', muted); vibrate(20); }
    else playSound('move', muted);
  }, [help, start, sync, muted, mode]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setHelp(false); return; }
      if (event.repeat || help || (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) return;
      const direction = KEY_MAP[event.key];
      if (direction) { event.preventDefault(); move(direction); }
      else if ((event.key === ' ' || event.key === 'Enter') && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); if (!gameRef.current || gameRef.current.status === 'dead') start(); }
    };
    window.addEventListener('keydown', listener); return () => window.removeEventListener('keydown', listener);
  }, [move, help, start]);
  const toggleMute = () => { unlockAudio(); setMuted(value => { try { localStorage.setItem('echo-grid:muted', String(!value)); } catch { /* Optional. */ } return !value; }); };
  const ghosts = game ? getGhosts(game) : [];
  return <div className="echo-app" onTouchStart={event => { unlockAudio(); const first = event.touches[0]; if (first) touch.current = { x: first.clientX, y: first.clientY }; }} onTouchCancel={() => { touch.current = null; }} onTouchEnd={event => {
    const end = event.changedTouches[0]; const origin = touch.current; touch.current = null;
    if (!origin || !end || help) return;
    const direction = swipeDirection(end.clientX - origin.x, end.clientY - origin.y);
    if (direction) { event.preventDefault(); move(direction); }
  }} onClick={() => { if (gameRef.current?.status === 'dead' && !help) start(); }}>
    <header className="site-header"><a className="brand" href="#" aria-label="Echo Grid home" onClick={event => { event.preventDefault(); event.stopPropagation(); sync(null); }}><span className="brand-symbol"><i /><i /><i /></span><span>ECHO GRID<span className="brand-version">ARCADE / 001</span></span></a><div className="header-actions"><span className="system-status"><i className="status-dot" /> ALL SYSTEMS GO</span><button className="icon-button" aria-label={muted ? 'Unmute sound' : 'Mute sound'} title={muted ? 'Unmute sound' : 'Mute sound'} onClick={event => { event.stopPropagation(); toggleMute(); }}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button><button className="icon-button" aria-label="How to play" title="How to play" onClick={event => { event.stopPropagation(); setHelp(true); }}><CircleHelp size={19} /></button></div></header>
    <main className="arcade-main">
      <div className={`intro ${game ? 'intro-compact' : ''}`}><div className="eyebrow"><span /> A GAME OF YOU VS. YOU <span /></div><h1><span>ECHO</span> <span className="outline-word">GRID<span className="logo-spark">+</span></span></h1><p>Your past is coming for you.<span> Stay one move ahead.</span></p></div>
      <div className="arcade-layout">
        <aside className="left-panel">
          <div className="panel-label"><span>01 /</span> THE RULES</div><h2>Outrun<br />yourself.</h2><p className="panel-description">Every move leaves an echo.<br />Eventually, it moves back.</p>
          <div className="rule-list"><div><span className="rule-icon cyan"><Crosshair size={18} /></span><p><strong>Collect signals</strong><span>Find the green diamond.<br />Every signal adds a point.</span></p></div><div><span className="rule-icon magenta"><GhostIcon size={18} /></span><p><strong>Avoid your echoes</strong><span>A new ghost every 10 turns.<br />Each retraces your moves.</span></p></div><div><span className="rule-icon dim"><Zap size={18} /></span><p><strong>Think. Then move.</strong><span>No timer. No rush.<br />Just don't cross yourself.</span></p></div></div>
          <div className="controls-note"><span className="panel-label">YOUR CONTROLS</span><div className="key-row"><kbd>W</kbd><span>or</span><kbd><ArrowUp size={13} /></kbd></div><div className="key-row"><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span> / </span><kbd><ArrowLeft size={13} /></kbd><kbd><ArrowDown size={13} /></kbd><kbd><ArrowRight size={13} /></kbd></div><p>On mobile? Swipe anywhere.</p></div>
          <div className="small-note"><span className="note-line" />THE ONLY ENEMY IS YOUR PAST.</div>
        </aside>
        <section className="game-column" aria-label="Echo Grid arcade">
          {!game ? <div className="mode-switch" role="group" aria-label="Game mode"><button className={mode === 'endless' ? 'selected' : ''} aria-pressed={mode === 'endless'} onClick={() => setMode('endless')}><Zap size={15} />Endless<span>∞</span></button><button className={mode === 'daily' ? 'selected' : ''} aria-pressed={mode === 'daily'} onClick={() => setMode('daily')}><CalendarDays size={15} />Daily challenge<span className="daily-dot" /></button></div> : <div className="game-stats"><div><span>SCORE</span><strong data-testid="game-score">{String(game.score).padStart(2, '0')}</strong></div><div><span>TURN</span><strong data-testid="game-turn">{String(game.turn).padStart(3, '0')}</strong></div><div className="next-echo"><div><span>NEXT ECHO</span><small>{ghosts.length} active</small></div><Ring turn={game.turn} /></div></div>}
          <div className="board-container"><Board game={game} bump={bump} flash={flash} />
            {gameOver && game && <div className="death-overlay" role="dialog" aria-modal="true" aria-label="Run ended"><div className="death-content"><span className="death-eyebrow">SIGNAL LOST / ECHO COLLISION</span><h2>You've been<br /><span>echoed.</span></h2><div className="death-score">{String(game.score).padStart(2, '0')}<span>SIGNALS COLLECTED</span></div><div className="death-summary"><div><strong>{game.turn}</strong><span>TURNS SURVIVED</span></div><div><strong>{ghosts.length}</strong><span>ACTIVE ECHOES</span></div><div><strong>{bests[mode]}</strong><span>BEST SCORE</span></div></div><button className="primary-button restart-button" onClick={event => { event.stopPropagation(); start(); }}><RotateCcw size={17} /> Run it back<ArrowUpRight size={19} /></button><p>Tap anywhere to restart</p><button className="text-button" onClick={event => { event.stopPropagation(); sync(null); }}>Back to title</button></div></div>}
          </div>
          <div className="legend"><span><i className="legend-player" /> YOU</span><span><i className="legend-target" /> SIGNAL</span><span><i className="legend-ghost" /> ECHO</span><span><i className="legend-next" /> NEXT MOVE</span></div>
          {!game ? <><button className="primary-button start-button" disabled={!ready} onClick={() => start()}><span><Zap size={19} /> Swipe to start</span><ArrowUpRight size={21} /></button><p className="start-caption">{mode === 'endless' ? 'A new grid. An endless possibility.' : 'One seed. The same challenge for everyone.'}<span>or press any arrow key</span></p></> : <div className="play-controls"><button className="icon-button home-button" aria-label="Back to title" onClick={event => { event.stopPropagation(); sync(null); }}><House size={17} /></button><div className="direction-controls">{([{ direction: 'L', Icon: ArrowLeft, label: 'Move left' }, { direction: 'U', Icon: ArrowUp, label: 'Move up' }, { direction: 'D', Icon: ArrowDown, label: 'Move down' }, { direction: 'R', Icon: ArrowRight, label: 'Move right' }] as const).map(({ direction, Icon, label }) => <button key={direction} aria-label={label} onClick={event => { event.stopPropagation(); move(direction); }}><Icon size={19} /></button>)}</div><span className="play-hint">SWIPE ANYWHERE</span></div>}
        </section>
        <aside className="right-panel"><div className="panel-label"><span>02 /</span> YOUR PERSONAL BEST</div><div className="record-card"><div><Zap size={15} /><span>ENDLESS</span><Trophy size={15} /></div><strong data-testid="endless-best">{String(bests.endless).padStart(2, '0')}<small>signals</small></strong><span className="record-bottom">{bests.endless ? 'Your next run could beat it.' : 'Your story starts at zero.'}</span></div><div className="daily-card"><div className="daily-card-heading"><CalendarDays size={16} /><span>THE DAILY GRID</span><i className="daily-dot" /></div><span className="date-label">{day ? new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' }).toUpperCase() : 'TODAY’S CHALLENGE'}</span><p>Same grid. Same echoes.<br />A fresh challenge every day.</p><div className="daily-best"><span>TODAY'S BEST</span><strong data-testid="daily-best">{String(bests.daily).padStart(2, '0')}</strong></div><button disabled={active || gameOver} onClick={() => setMode('daily')}>{mode === 'daily' ? 'Daily challenge selected' : 'Take the daily challenge'}<ChevronRight size={15} /></button><span className="daily-reset">RESETS AT 00:00 UTC</span></div><div className="mini-feature"><AudioLines size={19} /><p><strong>Better with sound.</strong><span>Every move has a frequency.</span></p></div><div className="mini-feature"><Maximize2 size={18} /><p><strong>Small grid. Big consequences.</strong><span>36 tiles. One way forward.</span></p></div></aside>
      </div>
    </main>
    <footer className="site-footer"><span><i className="status-dot" /> BUILT TO PLAY. NOT TO DISTRACT.</span><span>NO ADS<span className="footer-slash">/</span>NO ACCOUNTS<span className="footer-slash">/</span>JUST ONE MORE RUN<ArrowUpRight size={13} /></span></footer>
    {help && <div className="help-backdrop" onClick={event => event.stopPropagation()}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title"><button autoFocus className="icon-button close-help" aria-label="Close instructions" onClick={() => setHelp(false)}><X size={20} /></button><span className="eyebrow">THE FIELD MANUAL</span><h2 id="help-title">Meet your echoes.</h2><p>Swipe anywhere, use the arrow keys or WASD, or tap the arrows below the board. Each valid move advances one turn. Walls don't cost a turn.</p><p>Collect green signals for points. Every 10 turns, another magenta echo appears and replays your exact path, delayed by 10, 20, 30… turns.</p><p>Landing on an echo <strong>or swapping places with it</strong> ends your run. The faint magenta marker shows where each echo goes next.</p><p>Daily uses today's UTC date as its seed. Your bests stay on this device, with today's best tracked separately. Install the published game for offline play.</p><button className="primary-button" onClick={() => setHelp(false)}>Got it. Stay one move ahead.<ArrowRight size={19} /></button></section></div>}
  </div>;
}
