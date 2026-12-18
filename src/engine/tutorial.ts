import {
  ALL_ACTIONS,
  createGame,
  DEFAULT_MUTATORS,
  distance,
  resolveDestination,
  sameTile,
  type Action,
  type DangerInfo,
  type Echo,
  type GameState,
  type Monolith,
  type Point,
  type Signal,
  type StepEvent,
} from "./echoGrid";

export type TutorialStepId = "danger" | "pulse" | "graze_bank";

export type TutorialDefinition = {
  id: TutorialStepId;
  stepNumber: 1 | 2 | 3;
  title: string;
  prompt: string;
  hintOnMistake: string;
};

export const TUTORIAL_STEPS: readonly TutorialDefinition[] = [
  {
    id: "danger",
    stepNumber: 1,
    title: "Red Danger Tiles",
    prompt: "Avoid red hatched ! danger tiles — step safely to the green gem.",
    hintOnMistake: "Red hatched ! tiles are lethal — step around them to reach the gem.",
  },
  {
    id: "pulse",
    stepNumber: 2,
    title: "Wait with Pulse",
    prompt: "Use Wait / Pulse (Space, P, or tap yourself) to let danger pass, then grab the gem.",
    hintOnMistake: "Wait in place first (Space / P / Wait) so the ghost passes the gem.",
  },
  {
    id: "graze_bank",
    stepNumber: 3,
    title: "Gems & Near Misses",
    prompt: "Step 1 tile beside the ghost to charge POT, then grab the gem to bank it!",
    hintOnMistake: "Pass 1 tile beside the ghost without colliding to charge POT first.",
  },
] as const;

type PatrolConfig = {
  echo: Echo;
  path: readonly Point[];
};

export type TutorialSession = {
  stepIndex: 0 | 1 | 2;
  definition: TutorialDefinition;
  game: GameState;
  patrolPaths: Record<number, readonly Point[]>;
  patrolCursors: Record<number, number>;
  pulseUsed: boolean;
  grazedInStep: boolean;
  potBankedInStep: boolean;
  completedSteps: TutorialStepId[];
  finished: boolean;
  feedback: string | null;
  lastEvents: StepEvent[];
};

function makePatrolEcho(id: number, path: readonly Point[]): PatrolConfig {
  const pos = path[0] ?? { x: 0, y: 0 };
  const next = path[1] ?? pos;
  return {
    path,
    echo: {
      id,
      kind: "stalker",
      delay: 1,
      historyIndex: 0,
      stepDir: 1,
      swiftCharge: 0,
      position: pos,
      previous: null,
      next,
      next2: null,
      bornTurn: 0,
      mirrored: false,
      intent: "trail",
      trail: [],
    },
  };
}

function buildStepState(
  stepIndex: 0 | 1 | 2,
  completedSteps: TutorialStepId[],
  feedback: string | null = null,
  lastEvents: StepEvent[] = [],
): TutorialSession {
  const def = TUTORIAL_STEPS[stepIndex]!;
  const base = createGame(`tutorial-${def.id}`, "flow", DEFAULT_MUTATORS, "easy");

  let player: Point;
  let signals: Signal[];
  let monoliths: Monolith[];
  let patrols: PatrolConfig[];

  if (stepIndex === 0) {
    player = { x: 2, y: 3 };
    signals = [{ id: 1, position: { x: 1, y: 2 }, kind: "standard", parTurns: 5, turnsSpent: 0 }];
    monoliths = [];
    patrols = [
      makePatrolEcho(1, [
        { x: 2, y: 1 },
        { x: 2, y: 2 },
      ]),
      makePatrolEcho(2, [
        { x: 4, y: 3 },
        { x: 3, y: 3 },
      ]),
    ];
  } else if (stepIndex === 1) {
    player = { x: 2, y: 3 };
    signals = [{ id: 1, position: { x: 3, y: 3 }, kind: "standard", parTurns: 5, turnsSpent: 0 }];
    monoliths = [
      { id: 1, position: { x: 2, y: 2 }, turnsLeft: 99 },
      { id: 2, position: { x: 2, y: 4 }, turnsLeft: 99 },
      { id: 3, position: { x: 1, y: 3 }, turnsLeft: 99 },
    ];
    patrols = [
      makePatrolEcho(1, [
        { x: 3, y: 2 },
        { x: 3, y: 3 },
        { x: 3, y: 4 },
        { x: 4, y: 4 },
        { x: 4, y: 3 },
        { x: 4, y: 2 },
      ]),
    ];
  } else {
    player = { x: 1, y: 3 };
    signals = [{ id: 1, position: { x: 3, y: 3 }, kind: "standard", parTurns: 6, turnsSpent: 0 }];
    monoliths = [];
    patrols = [
      makePatrolEcho(1, [
        { x: 2, y: 1 },
        { x: 2, y: 2 },
      ]),
    ];
  }

  const patrolPaths: Record<number, readonly Point[]> = {};
  const patrolCursors: Record<number, number> = {};
  const echoes: Echo[] = patrols.map((p) => {
    patrolPaths[p.echo.id] = p.path;
    patrolCursors[p.echo.id] = 0;
    return p.echo;
  });

  const game: GameState = {
    ...base,
    hunterActive: false,
    player,
    history: [player],
    moves: "",
    signals,
    nextSignal: null,
    echoes,
    nextEchoId: patrols.length + 1,
    nextEchoSpawnTurn: 99,
    monoliths,
    pendingMonolith: null,
    shields: 0,
    maxShields: 1,
    rewindsLeft: 0,
    rewindsUsed: 0,
    resonance: 0,
    resonanceGoal: 3,
    score: 0,
    nearMissPot: 0,
    totalPotBanked: 0,
    totalPotLost: 0,
    maxPot: 0,
    lastPotBanked: 0,
    lastPotLost: 0,
    signalsCollected: 0,
    flow: 1,
    peakFlow: 1,
    grazes: 0,
    grazeStreak: 0,
    readState: "idle",
    readCooldown: 99,
    pendingReadGuess: null,
    lastReadReveal: null,
    status: "playing",
    lastEvents,
  };

  return {
    stepIndex,
    definition: def,
    game,
    patrolPaths,
    patrolCursors,
    pulseUsed: false,
    grazedInStep: false,
    potBankedInStep: false,
    completedSteps,
    finished: false,
    feedback,
    lastEvents,
  };
}

export function createTutorialSession(startStep: 0 | 1 | 2 = 0): TutorialSession {
  return buildStepState(startStep, []);
}

function advancePatrols(session: TutorialSession): {
  echoes: Echo[];
  cursors: Record<number, number>;
} {
  const cursors: Record<number, number> = { ...session.patrolCursors };
  const echoes: Echo[] = session.game.echoes.map((echo) => {
    const path = session.patrolPaths[echo.id];
    if (!path || path.length === 0) return echo;
    const prevCursor = cursors[echo.id] ?? 0;
    const nextCursor = (prevCursor + 1) % path.length;
    const previewCursor = (nextCursor + 1) % path.length;
    cursors[echo.id] = nextCursor;
    const nextPos = path[nextCursor] ?? echo.position;
    const previewPos = path[previewCursor] ?? nextPos;
    const trail = [...(echo.trail ?? []), echo.position].slice(-3);
    return {
      ...echo,
      previous: echo.position,
      position: nextPos,
      next: previewPos,
      next2: null,
      trail,
    };
  });
  return { echoes, cursors };
}

function findCollision(
  prevPlayer: Point,
  nextPlayer: Point,
  echoes: Echo[],
): { echo: Echo; swap: boolean } | null {
  for (const echo of echoes) {
    const direct = sameTile(nextPlayer, echo.position);
    const swap =
      !direct &&
      echo.previous !== null &&
      sameTile(prevPlayer, echo.position) &&
      sameTile(nextPlayer, echo.previous);
    if (direct || swap) {
      return { echo, swap };
    }
  }
  return null;
}

export function getTutorialDangerMap(session: TutorialSession): Record<Action, DangerInfo> {
  const result = {} as Record<Action, DangerInfo>;
  const { game } = session;
  const gridSize = game.mutators.gridSize;
  const wrapGrid = game.mutators.wrapGrid;
  const { echoes: advancedEchoes } = advancePatrols(session);

  for (const action of ALL_ACTIONS) {
    const rawDest = resolveDestination(game.player, action, gridSize, wrapGrid);
    const hitMonolith =
      rawDest !== null && game.monoliths.some((m) => sameTile(m.position, rawDest));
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

    const collision = findCollision(game.player, dest, advancedEchoes);
    result[action] = {
      blocked: false,
      monolith: false,
      lethal: Boolean(collision && game.shields === 0),
      shieldHit: Boolean(collision && game.shields > 0),
      swap: collision?.swap ?? false,
      echoId: collision?.echo.id ?? null,
      target: dest,
    };
  }
  return result;
}

export function stepTutorial(session: TutorialSession, action: Action): TutorialSession {
  if (session.finished || session.game.status !== "playing") return session;
  const { game } = session;
  const gridSize = game.mutators.gridSize;
  const wrapGrid = game.mutators.wrapGrid;

  const nextPlayer = resolveDestination(game.player, action, gridSize, wrapGrid, game.monoliths);
  if (!nextPlayer) return session;

  const nextTurn = game.turn + 1;
  const events: StepEvent[] = [];
  if (action === "P") {
    events.push({ type: "pulse", at: nextPlayer });
  } else {
    events.push({ type: "move", from: game.player, to: nextPlayer, direction: action });
  }

  const { echoes: nextEchoes, cursors: nextCursors } = advancePatrols(session);
  const collision = findCollision(game.player, nextPlayer, nextEchoes);

  if (collision) {
    const mistakeEvents: StepEvent[] = [
      ...events,
      {
        type: "death",
        at: nextPlayer,
        echoId: collision.echo.id,
        swap: collision.swap,
        potLost: game.nearMissPot,
      },
    ];
    return buildStepState(
      session.stepIndex,
      session.completedSteps,
      session.definition.hintOnMistake,
      mistakeEvents,
    );
  }

  const pulseUsed = session.pulseUsed || action === "P";
  let grazedInStep = session.grazedInStep;
  let nearMissPot = game.nearMissPot;
  let totalPotBanked = game.totalPotBanked;
  let maxPot = game.maxPot;
  let lastPotBanked = 0;
  let score = game.score;
  let grazes = game.grazes;
  let resonance = game.resonance;
  let signalsCollected = game.signalsCollected;
  let flow = game.flow;
  let peakFlow = game.peakFlow;

  // Graze detection matching core engine rules
  for (const echo of nextEchoes) {
    const nowAdj = distance(nextPlayer, echo.position, gridSize, wrapGrid) === 1;
    const slipstream =
      echo.previous !== null &&
      sameTile(nextPlayer, echo.previous) &&
      !sameTile(game.player, echo.position);
    const wasAlreadyAdj =
      echo.previous !== null && distance(game.player, echo.previous, gridSize, wrapGrid) === 1;
    if ((nowAdj && !wasAlreadyAdj) || slipstream) {
      grazedInStep = true;
      grazes += 1;
      const grazePoints = 5 * flow;
      nearMissPot += grazePoints;
      maxPot = Math.max(maxPot, nearMissPot);
      resonance = Math.min(game.resonanceGoal, resonance + 1);
      events.push({ type: "graze", at: nextPlayer, echoId: echo.id, points: grazePoints });
      break;
    }
  }

  // Signal pickup & Pot banking
  const remainingSignals: Signal[] = [];
  let collected: Signal | null = null;
  for (const sig of game.signals) {
    if (!collected && sameTile(sig.position, nextPlayer)) {
      collected = { ...sig, turnsSpent: sig.turnsSpent + 1 };
    } else {
      remainingSignals.push({ ...sig, turnsSpent: sig.turnsSpent + 1 });
    }
  }

  let potBankedInStep = session.potBankedInStep;
  let feedback: string | null = null;

  if (collected) {
    signalsCollected += 1;
    const inPar = collected.turnsSpent <= collected.parTurns;
    flow = inPar ? Math.min(8, flow + 1) : 1;
    peakFlow = Math.max(peakFlow, flow);
    const pickupPoints = 10 * flow;
    const potBanked = nearMissPot;
    if (potBanked > 0) {
      lastPotBanked = potBanked;
      totalPotBanked += potBanked;
      nearMissPot = 0;
      potBankedInStep = true;
    }
    score += pickupPoints + potBanked;
    events.push({
      type: "signal",
      at: nextPlayer,
      kind: collected.kind,
      points: pickupPoints,
      potBanked,
      flow,
      inPar,
      overdrive: false,
    });
    if (potBanked > 0) {
      events.push({ type: "pot_banked", at: nextPlayer, amount: potBanked });
    }
  }

  // Check completion for the current tutorial step
  if (session.stepIndex === 0 && signalsCollected >= 1) {
    const completed = session.completedSteps.includes("danger")
      ? session.completedSteps
      : [...session.completedSteps, "danger" as const];
    return buildStepState(1, completed, null, events);
  }

  if (session.stepIndex === 1 && pulseUsed && signalsCollected >= 1) {
    const completed = session.completedSteps.includes("pulse")
      ? session.completedSteps
      : [...session.completedSteps, "pulse" as const];
    return buildStepState(2, completed, null, events);
  }

  if (session.stepIndex === 2) {
    if (potBankedInStep && signalsCollected >= 1) {
      const completed = session.completedSteps.includes("graze_bank")
        ? session.completedSteps
        : [...session.completedSteps, "graze_bank" as const];
      return {
        ...session,
        game: {
          ...game,
          turn: nextTurn,
          player: nextPlayer,
          history: [...game.history, nextPlayer],
          moves: game.moves + action,
          echoes: nextEchoes,
          signals: remainingSignals,
          score,
          nearMissPot,
          totalPotBanked,
          maxPot,
          lastPotBanked,
          signalsCollected,
          flow,
          peakFlow,
          grazes,
          resonance,
          lastEvents: events,
        },
        patrolCursors: nextCursors,
        pulseUsed,
        grazedInStep,
        potBankedInStep: true,
        completedSteps: completed,
        finished: true,
        feedback: null,
        lastEvents: events,
      };
    }

    // If player collected the gem in Level 3 before taking a near miss, re-issue a safe gem cleanly
    if (collected && !potBankedInStep) {
      const respawnPos: Point = sameTile(nextPlayer, { x: 1, y: 3 })
        ? { x: 3, y: 3 }
        : { x: 1, y: 3 };
      remainingSignals.push({
        id: collected.id + 1,
        position: respawnPos,
        kind: "standard",
        parTurns: 6,
        turnsSpent: 0,
      });
      feedback = "Graze 1 tile beside the ghost first to charge POT, then grab the gem!";
    } else if (grazedInStep && nearMissPot > 0) {
      feedback = `POT charged (+${nearMissPot})! Now grab the green gem to bank it into Score.`;
    }
  }

  const nextGame: GameState = {
    ...game,
    turn: nextTurn,
    player: nextPlayer,
    history: [...game.history, nextPlayer],
    moves: game.moves + action,
    echoes: nextEchoes,
    signals: remainingSignals,
    score,
    nearMissPot,
    totalPotBanked,
    maxPot,
    lastPotBanked,
    lastPotLost: 0,
    signalsCollected,
    flow,
    peakFlow,
    grazes,
    resonance,
    lastEvents: events,
  };

  return {
    ...session,
    game: nextGame,
    patrolCursors: nextCursors,
    pulseUsed,
    grazedInStep,
    potBankedInStep,
    feedback,
    lastEvents: events,
  };
}
