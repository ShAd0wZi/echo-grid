import { describe, expect, it } from "vitest";
import { CHAPTERS, getChapterById, getNextChapterId } from "./chapters";
import {
  createGame,
  DEFAULT_MUTATORS,
  distance,
  getDangerMap,
  step,
  type Action,
} from "./echoGrid";
import { verifyRun } from "./replay";

function playChapterWithGreedyBot(chapterId: (typeof CHAPTERS)[number]["id"], maxTurns = 120) {
  let state = createGame(getChapterById(chapterId).seed, "chapter", DEFAULT_MUTATORS, undefined, {
    chapterId,
  });
  const rolesSeen = new Set<string>(state.echoes.map((e) => e.kind));
  let sawMonoliths = state.monoliths.length > 0;
  let sawRead = state.readAttempts > 0;

  for (let t = 0; t < maxTurns && state.status === "playing"; t++) {
    const dangers = getDangerMap(state);
    const target = state.signals[0]?.position;
    const actions: Action[] = ["U", "D", "L", "R", "P"];
    const safe = actions.filter((a) => !dangers[a].blocked && !dangers[a].lethal);
    const nonShieldUnsafe = safe.filter((a) => !dangers[a].shieldHit);
    const candidates = nonShieldUnsafe.length > 0 ? nonShieldUnsafe : safe;
    if (candidates.length === 0) break;

    let best = candidates[0]!;
    if (target) {
      let bestScore = Infinity;
      for (const act of candidates) {
        const dest = dangers[act].target;
        if (!dest) continue;
        const d = distance(dest, target, state.mutators.gridSize, state.mutators.wrapGrid);
        const penalty = act === "P" ? 0.65 : 0;
        if (d + penalty < bestScore) {
          bestScore = d + penalty;
          best = act;
        }
      }
    }

    state = step(state, best);
    for (const echo of state.echoes) {
      rolesSeen.add(echo.kind);
    }
    if (state.monoliths.length > 0 || state.pendingMonolith !== null) {
      sawMonoliths = true;
    }
    if (state.readAttempts > 0) {
      sawRead = true;
    }
  }

  return { state, rolesSeen, sawMonoliths, sawRead };
}

describe("Progression Chapters (1 Ghost Each -> Combined Boss)", () => {
  it("defines 4 single-ghost introductory chapters followed by Chapter 5 Boss", () => {
    expect(CHAPTERS.map((c) => c.id)).toEqual(["ch1", "ch2", "ch3", "ch4", "ch5"]);
    expect(CHAPTERS[0]?.allowedRoles).toEqual(["stalker"]);
    expect(CHAPTERS[1]?.allowedRoles).toEqual(["interceptor"]);
    expect(CHAPTERS[2]?.allowedRoles).toEqual(["herder"]);
    expect(CHAPTERS[3]?.allowedRoles).toEqual(["predictor"]);
    expect(CHAPTERS[3]?.enableRead).toBe(true);
    expect(CHAPTERS[4]?.ghostFocus).toBe("boss");
    expect(CHAPTERS[4]?.allowedRoles).toEqual(["predictor", "interceptor", "herder", "stalker"]);
    expect(CHAPTERS[4]?.enableRead).toBe(true);
    expect(CHAPTERS[4]?.enableMonoliths).toBe(true);

    expect(getNextChapterId("ch1")).toBe("ch2");
    expect(getNextChapterId("ch4")).toBe("ch5");
    expect(getNextChapterId("ch5")).toBeNull();
  });

  it("isolates each single ghost archetype in Chapters 1-4 and combines all systems in Chapter 5 Boss", () => {
    const c1 = playChapterWithGreedyBot("ch1");
    expect(c1.state.mode).toBe("chapter");
    expect(c1.state.chapterId).toBe("ch1");
    expect(c1.state.status).toBe("won");
    expect(c1.state.signalsCollected).toBe(CHAPTERS[0]!.targetSignals);
    expect(
      c1.state.lastEvents.some((e) => e.type === "chapter_clear" && e.chapterId === "ch1"),
    ).toBe(true);
    expect([...c1.rolesSeen]).toEqual(["stalker"]);
    expect(c1.sawRead).toBe(false);
    expect(c1.sawMonoliths).toBe(false);

    const verifiedC1 = verifyRun(
      c1.state.seed,
      c1.state.moves,
      "chapter",
      DEFAULT_MUTATORS,
      c1.state.difficulty,
      { chapterId: "ch1" },
    );
    expect(verifiedC1.valid).toBe(true);
    expect(verifiedC1.finished).toBe(true);
    expect(verifiedC1.state).toEqual(c1.state);

    const c2 = playChapterWithGreedyBot("ch2");
    expect([...c2.rolesSeen]).toEqual(["interceptor"]);
    expect(c2.state.status).toBe("won");
    expect(c2.sawRead).toBe(false);

    const c3 = playChapterWithGreedyBot("ch3");
    expect([...c3.rolesSeen]).toEqual(["herder"]);
    expect(c3.state.status).toBe("won");
    expect(c3.sawRead).toBe(false);

    const c4 = playChapterWithGreedyBot("ch4");
    expect([...c4.rolesSeen]).toEqual(["predictor"]);
    expect(c4.state.hunterActive).toBe(true);
    expect(c4.sawRead).toBe(true);

    // Chapter 5 Boss brings multiple roles, The Read, and Monoliths together deterministically
    let boss = createGame(CHAPTERS[4]!.seed, "chapter", DEFAULT_MUTATORS, undefined, {
      chapterId: "ch5",
    });
    const bossRoles = new Set<string>(boss.echoes.map((e) => e.kind));
    let bossMonoliths = boss.monoliths.length > 0;
    const moves: Action[] = ["U", "R", "D", "L", "P", "U", "U", "R", "D", "L"];
    for (let t = 0; t < 30 && boss.status === "playing"; t++) {
      const dangers = getDangerMap(boss);
      const act =
        (["U", "R", "D", "L", "P"] as Action[]).find(
          (a) => !dangers[a].blocked && !dangers[a].lethal,
        ) ?? moves[t % moves.length]!;
      boss = step(boss, act);
      for (const echo of boss.echoes) bossRoles.add(echo.kind);
      if (boss.monoliths.length > 0 || boss.pendingMonolith !== null) bossMonoliths = true;
    }
    expect(boss.hunterActive).toBe(true);
    expect(boss.readAttempts).toBeGreaterThanOrEqual(1);
    expect(bossRoles.size).toBeGreaterThanOrEqual(2);
    expect(bossMonoliths).toBe(true);
  });
});
