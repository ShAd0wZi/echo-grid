import { describe, expect, it } from "vitest";
import {
  bestScore,
  createGame,
  currentMaxEchoes,
  dailyNumber,
  dailySeed,
  DEFAULT_MUTATORS,
  DIFFICULTY_CONFIGS,
  distance,
  getDangerMap,
  isHunterEchoKind,
  mulberry32,
  RULES_VERSION,
  sameTile,
  step,
  swipeDirection,
  upcomingEchoSpawn,
  type Action,
  type GameState,
} from "./echoGrid";
import {
  buildReplayTimeline,
  buildShareCard,
  decodeReplayCode,
  encodeReplayCode,
  packMoves,
  unpackMoves,
  verifyRun,
} from "./replay";

function playActions(state: GameState, actions: Action[]): GameState {
  return actions.reduce((acc, act) => step(acc, act), state);
}

describe("Echo Grid v2 — Unified Background Learning Across All Levels", () => {
  it("produces deterministic initial states and shared daily streams", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    expect(Array.from({ length: 16 }, first)).toEqual(Array.from({ length: 16 }, second));

    const a = createGame("2026-12-13", "daily");
    const b = createGame("2026-12-13", "daily");
    expect(a).toEqual(b);
    expect(a.difficulty).toBe("medium");
    expect(a.hunterActive).toBe(true);
    expect(a.signals).toHaveLength(1);
    expect(a.nextSignal).not.toBeNull();
    expect(a.signals[0] && sameTile(a.signals[0].position, a.player)).toBe(false);
  });

  it("enables silent background learning in Easy, Medium, and Hard with progressive tier baselines", () => {
    const easy = createGame("tier-test", "flow", undefined, "easy");
    const medium = createGame("tier-test", "flow", undefined, "medium");
    const hard = createGame("tier-test", "flow", undefined, "hard");

    expect(easy.hunterActive).toBe(true);
    expect(medium.hunterActive).toBe(true);
    expect(hard.hunterActive).toBe(true);

    expect(easy.shields).toBe(2);
    expect(easy.rewindsLeft).toBe(3);
    expect(easy.nextEchoSpawnTurn).toBe(9);

    expect(medium.shields).toBe(1);
    expect(medium.rewindsLeft).toBe(1);
    expect(medium.nextEchoSpawnTurn).toBe(8);

    expect(hard.shields).toBe(0);
    expect(hard.maxShields).toBe(1);
    expect(hard.rewindsLeft).toBe(0);
    expect(hard.nextEchoSpawnTurn).toBe(7);
  });

  it("ignores out-of-bounds wall moves without advancing turns when wrapGrid is off", () => {
    const start = createGame("walls", "flow", undefined, "easy");
    const atEdge = playActions(start, ["L", "L"]);
    expect(atEdge.player.x).toBe(0);
    expect(step(atEdge, "L")).toBe(atEdge);
  });

  it("wraps around grid edges seamlessly when wrapGrid mutator is active", () => {
    const start = createGame("torus", "lab", { wrapGrid: true }, "medium");
    const wrapped = playActions(start, ["L", "L", "L"]);
    expect(wrapped.player.x).toBe(5);
    expect(distance({ x: 0, y: 0 }, { x: 5, y: 0 }, 6, true)).toBe(1);
  });

  it("supports Pulse (wait 1 turn) to break chessboard parity and advance ghosts", () => {
    const start = createGame("pulse-parity", "flow", undefined, "medium");
    const pulsed = step(start, "P");
    expect(pulsed.turn).toBe(1);
    expect(pulsed.player).toEqual(start.player);
    expect(pulsed.moves).toBe("P");
    expect(pulsed.lastEvents.some((e) => e.type === "pulse")).toBe(true);
  });

  it("spawns fair learning ghosts at safe distance >= 3 and telegraphs lethal moves in getDangerMap", () => {
    let state = createGame("hunter-spawn", "flow", undefined, "easy");
    state = playActions(state, ["R", "P", "P", "P", "P", "P", "P", "P", "P"]);
    expect(state.turn).toBe(DIFFICULTY_CONFIGS.easy.baseEchoInterval);
    expect(state.echoes).toHaveLength(1);
    expect(isHunterEchoKind(state.echoes[0]!.kind)).toBe(true);
    expect(distance(state.echoes[0]!.position, state.player, 6, false)).toBeGreaterThanOrEqual(3);
    expect(state.echoes[0]!.next).not.toBeNull();
  });

  it("accurately telegraphs the upcoming ghost spawn tile before birth", () => {
    let state = createGame("telegraph", "flow", undefined, "easy");
    state = playActions(state, ["U", "R", "D", "R", "U", "L", "D"]);
    const upcoming = upcomingEchoSpawn(state);
    expect(upcoming.turnsUntil).toBe(2);
    expect(upcoming.tile).not.toBeNull();
    expect(isHunterEchoKind(upcoming.kind)).toBe(true);
  });

  it("protects players with Phase Shields and dissolves colliding hunter ghosts on Medium", () => {
    let state = createGame("shield-save", "flow", undefined, "medium");
    expect(state.shields).toBe(1);

    // Stay pulsing until a hunter reaches us and triggers shield_break
    let brokeShield = false;
    for (let t = 0; t < 25 && state.status === "playing"; t++) {
      state = step(state, "P");
      if (state.lastEvents.some((e) => e.type === "shield_break")) {
        brokeShield = true;
        break;
      }
    }
    expect(brokeShield).toBe(true);
    expect(state.status).toBe("playing");
    expect(state.shields).toBe(0);
  });

  it("kills cleanly on Hard mode when colliding with 0 starting shields", () => {
    let state = createGame("hard-lethal", "flow", undefined, "hard");
    expect(state.shields).toBe(0);
    for (let t = 0; t < 25 && state.status === "playing"; t++) {
      state = step(state, "P");
    }
    expect(state.status).toBe("dead");
    expect(state.deathCause).not.toBeNull();
  });

  it("never dies in Zen mode and gently phases through echoes", () => {
    let state = createGame("zen-flow", "zen");
    expect(state.hunterActive).toBe(false);
    state = playActions(
      state,
      Array.from({ length: 18 }, () => "P" as Action),
    );
    expect(state.status).toBe("playing");
    expect(state.lastEvents.some((e) => e.type === "zen_phase")).toBe(true);
  });

  it("triggers the Zen Stillness (5 Pulses) and Konami (UUDDLRLR) Easter eggs", () => {
    const still = playActions(createGame("egg-still", "flow", undefined, "easy"), [
      "P",
      "P",
      "P",
      "P",
      "P",
    ]);
    expect(still.secretsTriggered).toContain("stillness");
    expect(still.lastEvents.some((e) => e.type === "secret" && e.id === "stillness")).toBe(true);
    expect(still.score).toBeGreaterThanOrEqual(50);

    const konami = playActions(createGame("egg-konami", "flow", undefined, "easy"), [
      "U",
      "U",
      "D",
      "D",
      "L",
      "R",
      "L",
      "R",
    ]);
    expect(konami.secretsTriggered).toContain("konami");
    expect(konami.lastEvents.some((e) => e.type === "secret" && e.id === "konami")).toBe(true);
    expect(konami.score).toBeGreaterThanOrEqual(100);
  });

  it("triggers the Four Corners Tour Easter egg when visiting all 4 board corners", () => {
    let state = createGame("egg-corners", "zen");
    const tour: Action[] = [
      "L",
      "L",
      "U",
      "U",
      "U",
      "R",
      "R",
      "R",
      "R",
      "R",
      "D",
      "D",
      "D",
      "D",
      "D",
      "L",
      "L",
      "L",
      "L",
      "L",
    ];
    state = playActions(state, tour);
    expect(state.visitedCorners).toBe(15);
    expect(state.secretsTriggered).toContain("compass");
  });

  it("escalates to Phase 2+ on Hard with coordinated Hunter Ghosts and Shifting Monoliths", () => {
    let state = createGame("hard-twists", "flow", undefined, "hard");
    let sawMonolithOrPending = false;
    let sawHunterGhost = false;

    for (let t = 0; t < 60 && state.status === "playing"; t++) {
      const dangers = getDangerMap(state);
      const target = state.signals[0]?.position;
      const safe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      if (safe.length === 0) break;
      let pick = safe[0]!;
      if (target) {
        let bestD = Infinity;
        for (const a of safe) {
          const dest = dangers[a].target;
          if (!dest) continue;
          const d = distance(dest, target, 6, false) + (a === "P" ? 0.5 : 0);
          if (d < bestD) {
            bestD = d;
            pick = a;
          }
        }
      }
      state = step(state, pick);
      if (state.monoliths.length > 0 || state.pendingMonolith !== null) {
        sawMonolithOrPending = true;
      }
      if (state.echoes.some((e) => isHunterEchoKind(e.kind))) {
        sawHunterGhost = true;
      }
    }

    expect(state.signalsCollected).toBeGreaterThanOrEqual(2);
    expect(state.phase).toBeGreaterThanOrEqual(2);
    expect(sawMonolithOrPending || sawHunterGhost).toBe(true);
  });

  it("bounds active echoes cleanly so the grid never explodes into unbounded soup", () => {
    let state = createGame("cap-test", "zen");
    const loop: Action[] = ["U", "U", "R", "R", "D", "D", "D", "L", "L", "U"];
    for (let i = 0; i < 80; i++) {
      state = step(state, loop[i % loop.length]!);
    }
    expect(state.echoes.length).toBeLessThanOrEqual(
      currentMaxEchoes(state.difficulty, 6, state.signalsCollected, state.mode),
    );
  });

  it("supports Twin Signals and Mirror Echo mutators cleanly in Lab mode", () => {
    const state = createGame(
      "lab-mix",
      "lab",
      {
        gridSize: 7,
        twinSignals: true,
        mirrorEcho: true,
      },
      "easy",
    );
    expect(state.signals).toHaveLength(2);
    const after9 = playActions(state, ["U", "R", "D", "L", "U", "R", "D", "R", "R"]);
    expect(after9.echoes).toHaveLength(1);
    expect(after9.echoes[0]?.mirrored).toBe(true);
    expect(isHunterEchoKind(after9.echoes[0]!.kind)).toBe(true);
  });

  it("packs/unpacks moves and difficulty cleanly and verifies replays identically", () => {
    const sampleMoves = "UDLRPUDLRPRRLLUUDDPPPUDLR";
    expect(unpackMoves(packMoves(sampleMoves))).toBe(sampleMoves);

    let live = createGame("hard-replay-seed", "flow", undefined, "hard");
    const script: Action[] = ["U", "R", "D", "L", "U", "R"];
    for (const act of script) {
      const next = step(live, act);
      if (next !== live) live = next;
    }

    const code = encodeReplayCode({
      rulesVersion: live.rulesVersion,
      mode: live.mode,
      difficulty: live.difficulty,
      seed: live.seed,
      moves: live.moves,
      mutators: live.mutators,
      handle: "Nova",
    });
    expect(code.startsWith(`v3.r${RULES_VERSION}.`)).toBe(true);
    const decoded = decodeReplayCode(code);
    expect(decoded?.rulesVersion).toBe(RULES_VERSION);
    expect(decoded?.difficulty).toBe("hard");
    expect(decoded?.handle).toBe("Nova");

    const verified = verifyRun(
      decoded!.seed,
      decoded!.moves,
      decoded!.mode,
      decoded!.mutators,
      decoded!.difficulty,
      { rulesVersion: decoded!.rulesVersion },
    );
    expect(verified.valid).toBe(true);
    expect(verified.rulesVersion).toBe(RULES_VERSION);
    expect(verified.score).toBe(live.score);

    const timeline = buildReplayTimeline(
      live.seed,
      live.moves,
      live.mode,
      live.mutators,
      live.difficulty,
    );
    expect(timeline).toHaveLength(live.turn + 1);

    const card = buildShareCard(live, { streak: 4 });
    expect(card).toContain("Hard");
    expect(card).toContain("4d streak");
  });

  it("rejects tampered moves and handles swipe thresholds & daily seeds", () => {
    expect(verifyRun("2026-12-13", "UDX", "daily", DEFAULT_MUTATORS).valid).toBe(false);
    expect(verifyRun("2026-12-13", "LLLLL", "daily", DEFAULT_MUTATORS).valid).toBe(false);

    expect(swipeDirection(23, -23)).toBeNull();
    expect(swipeDirection(24, 3)).toBe("R");
    expect(dailySeed(new Date("2026-12-12T23:59:59Z"))).toBe("2026-12-12");
    expect(dailyNumber("2026-12-13")).toBe(13);
    expect(bestScore(140, 210)).toBe(210);
  });

  it("routes near-miss grazes and harmony surges into nearMissPot without inflating score directly", () => {
    // 1. Pinned Daily sequence exercises grazes charging nearMissPot and gem pickup banking it
    let state = createGame("2026-12-14", "daily");
    const moves = "UURRUDLLLLRDDDRRRRLUULUURRDDLLDLULLURDDRDRRDLLURURDDLURRUUUDDD".split(
      "",
    ) as Action[];

    let sawGrazeOnlyIncreasePot = false;
    let sawBankOnSignal = false;
    let sawShieldWipePot = false;
    let sawDeathWipePot = false;

    for (const act of moves) {
      const prev = state;
      state = step(state, act);
      const hasGraze = state.lastEvents.some((e) => e.type === "graze");
      const hasSignal = state.lastEvents.some((e) => e.type === "signal");
      const hasSecret = state.lastEvents.some((e) => e.type === "secret");
      const hasShieldBreak = state.lastEvents.some((e) => e.type === "shield_break");

      if (hasGraze && !hasSignal && !hasSecret) {
        expect(state.score).toBe(prev.score);
        expect(state.nearMissPot).toBeGreaterThan(prev.nearMissPot);
        expect(state.maxPot).toBeGreaterThanOrEqual(state.nearMissPot);
        sawGrazeOnlyIncreasePot = true;
      }

      if (hasSignal && prev.nearMissPot > 0 && !hasShieldBreak) {
        const sigEvt = state.lastEvents.find((e) => e.type === "signal");
        const potEvt = state.lastEvents.find((e) => e.type === "pot_banked");
        expect(state.nearMissPot).toBe(0);
        expect(state.lastPotBanked).toBe(prev.nearMissPot);
        expect(state.totalPotBanked).toBe(prev.totalPotBanked + prev.nearMissPot);
        expect(sigEvt?.type === "signal" ? sigEvt.potBanked : -1).toBe(prev.nearMissPot);
        expect(potEvt?.type === "pot_banked" ? potEvt.amount : -1).toBe(prev.nearMissPot);
        sawBankOnSignal = true;
      }
    }

    // 2. Test shield break wiping a non-zero pot with golden-flow-hard-r1
    let hardState = createGame("golden-flow-hard-r1", "flow", undefined, "hard");
    const hardMoves = "UULULRRRDPLLLPRDPDRULDRRRURULDDDDRLUPPDLLLUULUUURDRDDDLPDRRU".split(
      "",
    ) as Action[];
    for (const act of hardMoves) {
      const prev = hardState;
      hardState = step(hardState, act);
      const hasShieldBreak = hardState.lastEvents.some((e) => e.type === "shield_break");
      if (hasShieldBreak && prev.nearMissPot > 0) {
        const shieldEvt = hardState.lastEvents.find((e) => e.type === "shield_break");
        const lostEvt = hardState.lastEvents.find((e) => e.type === "pot_lost");
        expect(hardState.nearMissPot).toBe(0);
        expect(hardState.lastPotLost).toBe(prev.nearMissPot);
        expect(hardState.totalPotLost).toBe(prev.totalPotLost + prev.nearMissPot);
        expect(shieldEvt?.type === "shield_break" ? shieldEvt.potLost : -1).toBe(prev.nearMissPot);
        expect(lostEvt?.type === "pot_lost" ? lostEvt.amount : -1).toBe(prev.nearMissPot);
        sawShieldWipePot = true;
      }
    }

    // 3. Test death wiping a non-zero pot with hard-death-pot
    let deathState = createGame("hard-death-pot", "flow", undefined, "hard");
    const deathLoop: Action[] = ["U", "R", "D", "L", "P"];
    for (let i = 0; i < 40 && deathState.status === "playing"; i++) {
      const prev = deathState;
      deathState = step(deathState, deathLoop[i % deathLoop.length]!);
      if (deathState.status === "dead" && prev.nearMissPot > 0) {
        const deathEvt = deathState.lastEvents.find((e) => e.type === "death");
        const lostEvt = deathState.lastEvents.find((e) => e.type === "pot_lost");
        expect(deathState.nearMissPot).toBe(0);
        expect(deathState.lastPotLost).toBe(prev.nearMissPot);
        expect(deathState.totalPotLost).toBe(prev.totalPotLost + prev.nearMissPot);
        expect(deathEvt?.type === "death" ? deathEvt.potLost : -1).toBe(prev.nearMissPot);
        expect(lostEvt?.type === "pot_lost" ? lostEvt.amount : -1).toBe(prev.nearMissPot);
        sawDeathWipePot = true;
      }
    }

    expect(sawGrazeOnlyIncreasePot).toBe(true);
    expect(sawBankOnSignal).toBe(true);
    expect(sawShieldWipePot).toBe(true);
    expect(sawDeathWipePot).toBe(true);

    // 4. Verify Zen mode harmony_surge goes into nearMissPot (without inflating score) and zen_phase keeps pot
    let zen = createGame("zen-pot-test", "zen");
    const zenLoop: Action[] = [
      "U",
      "U",
      "R",
      "R",
      "D",
      "D",
      "L",
      "L",
      "P",
      "P",
      "U",
      "R",
      "D",
      "L",
    ];
    let sawSurgeInPot = false;
    let sawZenPhaseKeepPot = false;
    for (let t = 0; t < 60 && zen.status === "playing"; t++) {
      const prev = zen;
      const next = step(zen, zenLoop[t % zenLoop.length]!);
      if (next.lastEvents.some((e) => e.type === "harmony_surge")) {
        expect(next.score).toBe(prev.score);
        expect(next.nearMissPot).toBeGreaterThan(prev.nearMissPot);
        sawSurgeInPot = true;
      }
      if (next.lastEvents.some((e) => e.type === "zen_phase") && prev.nearMissPot > 0) {
        expect(next.nearMissPot).toBe(prev.nearMissPot);
        expect(next.totalPotLost).toBe(prev.totalPotLost);
        sawZenPhaseKeepPot = true;
      }
      zen = next;
    }
    expect(sawSurgeInPot).toBe(true);
    expect(sawZenPhaseKeepPot).toBe(true);
  });
});
