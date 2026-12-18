import { describe, expect, it } from "vitest";
import {
  bestScore,
  createGame,
  currentMaxEchoes,
  dailyNumber,
  dailySeed,
  DEFAULT_ECHO_FALLBACK_MOVES,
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
  formatDailyShareCard,
  packMoves,
  unpackMoves,
  verifyRun,
} from "./replay";

function playActions(state: GameState, actions: Action[]): GameState {
  return actions.reduce((acc, act) => step(acc, act), state);
}

describe("Echo Grid v3 — Unified Background Learning & The Read Across All Levels", () => {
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

  it("protects players with Phase Shields and dissolves colliding hunter ghosts on Easy/Medium", () => {
    let state = createGame("shield-save", "flow", undefined, "easy");
    expect(state.shields).toBe(2);

    // Stay pulsing until a hunter physically collides and triggers shield_break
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
    // 1. Pinned v3 sequence exercises grazes charging nearMissPot and gem pickup banking it
    let state = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    const moves = "UUURDDRRDPULDLUULLDDDDUUUDLUUURDDDDDRUURRUURDDDDU".split("") as Action[];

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
      const hasRead = state.lastEvents.some((e) => e.type === "read_resolved");
      const hasShieldBreak = state.lastEvents.some((e) => e.type === "shield_break");

      if (hasGraze && !hasSignal && !hasSecret && !hasRead) {
        expect(state.score).toBe(prev.score);
        expect(state.nearMissPot).toBeGreaterThan(prev.nearMissPot);
        expect(state.maxPot).toBeGreaterThanOrEqual(state.nearMissPot);
        sawGrazeOnlyIncreasePot = true;
      }

      if (hasSignal && prev.nearMissPot > 0 && !hasShieldBreak && !hasRead) {
        const sigEvt = state.lastEvents.find((e) => e.type === "signal");
        const potEvt = state.lastEvents.find((e) => e.type === "pot_banked");
        const turnGrazePoints = state.lastEvents
          .filter(
            (e): e is Extract<typeof e, { type: "graze" | "harmony_surge" }> =>
              e.type === "graze" || e.type === "harmony_surge",
          )
          .reduce((sum, e) => sum + e.points, 0);
        const expectedBanked = prev.nearMissPot + turnGrazePoints;
        expect(state.nearMissPot).toBe(0);
        expect(state.lastPotBanked).toBe(expectedBanked);
        expect(state.totalPotBanked).toBe(prev.totalPotBanked + expectedBanked);
        expect(sigEvt?.type === "signal" ? sigEvt.potBanked : -1).toBe(expectedBanked);
        expect(potEvt?.type === "pot_banked" ? potEvt.amount : -1).toBe(expectedBanked);
        sawBankOnSignal = true;
      }
    }

    // 2. Test shield break wiping a non-zero pot on Easy
    let easyState = createGame("shield-pot-r3", "flow", undefined, "easy");
    for (const act of "UDLRPUDLRPUDLRU".split("") as Action[]) {
      const prev = easyState;
      easyState = step(easyState, act);
      const hasShieldBreak = easyState.lastEvents.some((e) => e.type === "shield_break");
      if (hasShieldBreak && prev.nearMissPot > 0) {
        const shieldEvt = easyState.lastEvents.find((e) => e.type === "shield_break");
        const lostEvt = easyState.lastEvents.find((e) => e.type === "pot_lost");
        expect(easyState.nearMissPot).toBe(0);
        expect(easyState.lastPotLost).toBe(prev.nearMissPot);
        expect(easyState.totalPotLost).toBe(prev.totalPotLost + prev.nearMissPot);
        expect(shieldEvt?.type === "shield_break" ? shieldEvt.potLost : -1).toBe(prev.nearMissPot);
        expect(lostEvt?.type === "pot_lost" ? lostEvt.amount : -1).toBe(prev.nearMissPot);
        sawShieldWipePot = true;
      }
    }

    // 3. Test death wiping a non-zero pot with hard-death-pot
    let deathState = createGame("hard-death-pot", "flow", undefined, "hard");
    const deathLoop = "DPLURDPLURDPDRU".split("") as Action[];
    for (const act of deathLoop) {
      if (deathState.status !== "playing") break;
      const prev = deathState;
      deathState = step(deathState, act);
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

  it("runs The Read lifecycle (1-turn warning -> secret active commit -> post-move reveal) without leaking in getDangerMap()", () => {
    let state = createGame("read-lifecycle-seed", "flow", undefined, "medium");
    expect(state.rulesVersion).toBe(RULES_VERSION);
    expect(state.readState).toBe("idle");
    expect(state.pendingReadGuess).toBeNull();

    // Advance until Predictor spawns and Read enters "warning", then "active"
    let sawWarning = false;
    let sawActive = false;
    let sawResolved = false;

    const safeScript: Action[] = ["U", "R", "D", "L"];
    for (let t = 0; t < 24 && state.status === "playing"; t++) {
      const dangers = getDangerMap(state);
      const legalSafe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      const fallback = legalSafe[0] ?? "P";
      const pick = legalSafe.includes(safeScript[t % safeScript.length]!)
        ? safeScript[t % safeScript.length]!
        : fallback;

      if (state.readState === "active") {
        // Secret guess MUST exist before player acts
        expect(state.pendingReadGuess).not.toBeNull();
        const predicted = state.pendingReadGuess!;

        // CRITICAL: getDangerMap() must NOT expose pendingReadGuess (must be invariant across guesses)
        const dangerActual = getDangerMap(state);
        const dangerNull = getDangerMap({ ...state, pendingReadGuess: null });
        const altAction: Action = predicted.action === "U" ? "D" : "U";
        const dangerAlt = getDangerMap({
          ...state,
          pendingReadGuess: { ...predicted, action: altAction },
        });
        expect(dangerActual).toEqual(dangerNull);
        expect(dangerActual).toEqual(dangerAlt);
        sawActive = true;
      }

      state = step(state, pick);

      if (state.readState === "warning") {
        expect(state.pendingReadGuess).toBeNull();
        expect(state.lastEvents.some((e) => e.type === "read_warning")).toBe(true);
        sawWarning = true;
      } else if (state.readState === "resolved") {
        expect(state.pendingReadGuess).toBeNull();
        expect(state.lastReadReveal).not.toBeNull();
        expect(state.lastReadReveal?.turn).toBe(state.turn);
        expect(state.lastEvents.some((e) => e.type === "read_resolved")).toBe(true);
        sawResolved = true;
        break;
      }
    }

    expect(sawWarning).toBe(true);
    expect(sawActive).toBe(true);
    expect(sawResolved).toBe(true);
    expect(state.readAttempts).toBe(1);
  });

  it("charges 1 shield or empties nearMissPot on a right Read guess, and pays bonus on a wrong Read guess", () => {
    // Prepare an active Read state safely
    let base = createGame("read-penalty-seed", "flow", undefined, "easy");
    for (let t = 0; t < 15 && base.status === "playing" && base.readState !== "active"; t++) {
      const dangers = getDangerMap(base);
      const safe = (["U", "D", "L", "R", "P"] as Action[]).filter(
        (a) => !dangers[a].blocked && !dangers[a].lethal && !dangers[a].shieldHit,
      );
      base = step(base, safe[0] ?? "P");
    }
    expect(base.readState).toBe("active");
    expect(base.pendingReadGuess).not.toBeNull();

    // Ensure the player won't physically collide on our chosen Read tests
    const dangers = getDangerMap(base);
    const nonPhysical = (["U", "D", "L", "R", "P"] as Action[]).filter(
      (a) => !dangers[a].blocked && !dangers[a].lethal && !dangers[a].shieldHit,
    );
    expect(nonPhysical.length).toBeGreaterThanOrEqual(2);

    const hitAct = nonPhysical[0]!;
    const missAct = nonPhysical[1]!;

    // 1. Right guess WITH shield: costs 1 shield, preserves nearMissPot!
    const shieldedActive: GameState = {
      ...base,
      shields: 2,
      nearMissPot: 75,
      pendingReadGuess: {
        action: hitAct,
        tile: dangers[hitAct].target!,
        confidence: 0.8,
        reason: "test",
      },
    };
    const afterShieldHit = step(shieldedActive, hitAct);
    expect(afterShieldHit.shields).toBe(1);
    expect(afterShieldHit.nearMissPot).toBe(75);
    expect(afterShieldHit.lastReadReveal?.hit).toBe(true);
    expect(afterShieldHit.lastReadReveal?.shieldLost).toBe(1);
    expect(afterShieldHit.lastReadReveal?.potLost).toBe(0);
    expect(afterShieldHit.readHits).toBe(base.readHits + 1);
    expect(afterShieldHit.readAttempts).toBe(base.readAttempts + 1);

    // 2. Right guess WITHOUT shield and WITH nearMissPot: empties nearMissPot!
    const unshieldedPotActive: GameState = {
      ...base,
      shields: 0,
      nearMissPot: 90,
      pendingReadGuess: {
        action: hitAct,
        tile: dangers[hitAct].target!,
        confidence: 0.8,
        reason: "test",
      },
    };
    const afterPotHit = step(unshieldedPotActive, hitAct);
    expect(afterPotHit.shields).toBe(0);
    expect(afterPotHit.nearMissPot).toBe(0);
    expect(afterPotHit.totalPotLost).toBe(base.totalPotLost + 90);
    expect(afterPotHit.lastReadReveal?.hit).toBe(true);
    expect(afterPotHit.lastReadReveal?.potLost).toBe(90);
    expect(afterPotHit.lastEvents.some((e) => e.type === "pot_lost" && e.amount === 90)).toBe(true);

    // 3. Wrong guess (player outsmarted Read) after banking a gem: pays score bonus & increments streak
    const outsmartActive: GameState = {
      ...base,
      signalsCollected: 2,
      flow: 3,
      score: 200,
      pendingReadGuess: {
        action: hitAct,
        tile: dangers[hitAct].target!,
        confidence: 0.8,
        reason: "test",
      },
    };
    const afterOutsmart = step(outsmartActive, missAct);
    expect(afterOutsmart.lastReadReveal?.hit).toBe(false);
    expect(afterOutsmart.lastReadReveal?.bonusPoints).toBeGreaterThan(0);
    expect(afterOutsmart.score).toBe(200 + (afterOutsmart.lastReadReveal?.bonusPoints ?? 0));
    expect(afterOutsmart.readOutsmartStreak).toBe(base.readOutsmartStreak + 1);
    expect(afterOutsmart.readHits).toBe(base.readHits);
    expect(afterOutsmart.readAttempts).toBe(base.readAttempts + 1);

    // 4. Zen mode stays peaceful with zero Reads
    let zen = createGame("zen-no-read", "zen");
    for (let t = 0; t < 20; t++) {
      zen = step(zen, "P");
    }
    expect(zen.readState).toBe("idle");
    expect(zen.readAttempts).toBe(0);
  });

  it("runs Race Your Echo mode deterministically with trail hazards, collisions, fallback path, and replay round-trip", () => {
    // 1. No prior run -> uses deterministic seeded fallback trajectory
    const fallbackEcho = createGame("echo-fallback-seed", "echo");
    expect(fallbackEcho.echoPhantom).not.toBeNull();
    expect(fallbackEcho.echoPhantom?.isFallback).toBe(true);
    expect(fallbackEcho.echoPhantom?.sourceMoves).toBe(DEFAULT_ECHO_FALLBACK_MOVES);

    // 2. Custom last-run trajectory steps deterministically and leaves trail hazard tiles
    const lastRunMoves = "UURRDD";
    const echoRun = createGame("echo-custom-seed", "echo", DEFAULT_MUTATORS, "medium", {
      echoMoves: lastRunMoves,
    });
    expect(echoRun.echoPhantom?.isFallback).toBe(false);
    expect(echoRun.echoPhantom?.position).toEqual({ x: 2, y: 3 });

    // Move left while echo phantom moves Up -> (2, 2), leaving trail hazard at (2, 3)
    const afterOne = step(echoRun, "L");
    expect(afterOne.echoPhantom?.position).toEqual({ x: 2, y: 2 });
    expect(afterOne.echoPhantom?.trailHazards.some((t) => t.x === 2 && t.y === 3)).toBe(true);

    // Stepping back onto the glowing trail hazard breaks shield / triggers hazard hit
    const shieldsBefore = afterOne.shields;
    const hitTrail = step(afterOne, "R");
    expect(hitTrail.shields).toBeLessThan(shieldsBefore);

    // Verify replay code round-trip preserves echoPhantom trajectory & final score identically
    const fullRun = playActions(
      createGame("echo-replay-seed", "echo", DEFAULT_MUTATORS, "medium", {
        echoMoves: "RRRDDD",
      }),
      ["L", "L", "U", "U", "R", "R"],
    );
    const code = encodeReplayCode({
      rulesVersion: RULES_VERSION,
      mode: "echo",
      difficulty: fullRun.difficulty,
      seed: fullRun.seed,
      moves: fullRun.moves,
      mutators: fullRun.mutators,
      echoMoves: fullRun.echoPhantom!.sourceMoves,
    });
    const decoded = decodeReplayCode(code);
    expect(decoded?.mode).toBe("echo");
    expect(decoded?.echoMoves).toBe("RRRDDD");

    const timeline = buildReplayTimeline(
      decoded!.seed,
      decoded!.moves,
      "echo",
      decoded!.mutators,
      decoded!.difficulty,
      decoded?.echoMoves ? { echoMoves: decoded.echoMoves } : undefined,
    );
    expect(timeline.at(-1)).toEqual(fullRun);
  });

  it("formats compact shareable Daily chat result cards for both counted and practice attempts", () => {
    const countedCard = formatDailyShareCard({
      date: "2026-12-18",
      score: 1240,
      gemsBanked: 7,
      potBanked: 215,
      readHits: 3,
      readAttempts: 8,
      turns: 44,
      peakFlow: 5,
      grazes: 11,
      streak: 4,
      rank: 3,
      percentile: 91,
      practice: false,
    });
    expect(countedCard).toContain("Echo Grid Daily 2026-12-18");
    expect(countedCard).toContain("Score 1,240");
    expect(countedCard).toContain("Gems 7");
    expect(countedCard).toContain("Pot +215");
    expect(countedCard).toContain("Read 3/8");
    expect(countedCard).toContain("#3");
    expect(countedCard).toContain("Top 9%");
    expect(countedCard).toContain("4d streak");
    expect(countedCard).not.toContain("Practice");

    const practiceCard = formatDailyShareCard({
      date: "2026-12-18",
      score: 480,
      gemsBanked: 3,
      potBanked: 40,
      readHits: 2,
      readAttempts: 4,
      turns: 20,
      peakFlow: 2,
      practice: true,
    });
    expect(practiceCard).toContain("· Practice");
  });
});
