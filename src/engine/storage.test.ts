import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createGame, RULES_VERSION, step } from "./echoGrid";
import { createDefaultBrain } from "./playerModel";
import {
  applyOnlineProfileToProgress,
  buildPlaytestTelemetryExport,
  clearPlaytestTelemetry,
  generateSyncCode,
  getCosmeticCatalog,
  hasCompletedDailyToday,
  incrementPlaytestReplayClicks,
  isAdvancedUnlocked,
  isLegacySyncCode,
  isValidSyncCodeFormat,
  loadPlaytestTelemetry,
  loadPreferences,
  loadProgress,
  normalizeSyncCode,
  recordPlaytestRun,
  recordRunProgress,
  sanitizeUnlockedTheme,
  savePreferences,
  saveProgress,
  summarizePlaytestTelemetry,
} from "./storage";

describe("Storage Versioning (Rules v4 Reset), Phase 4 Unlocks, Daily Lock & Telemetry", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("resets incompatible v1/v2/v3 scores/replays when upgrading to RULES_VERSION = 4 while preserving profile & brain", () => {
    const legacyBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 9,
      archetype: "dancer" as const,
    };

    localStorage.setItem(
      "echo-grid:v2:progress",
      JSON.stringify({
        clientId: "legacy-client-1",
        rulesVersion: 3,
        profile: {
          playerId: "player-uuid-1",
          clientId: "legacy-client-1",
          authToken: "secret-token-abc",
          syncCode: "ECHO-LEGACY",
          handle: "LegacyAce",
          avatarGlyph: "crown",
          avatarHue: 82,
          bio: "v1 veteran",
          created: true,
          guestSkipped: false,
          onlineSynced: true,
          ghostWins: 4,
          ghostLosses: 2,
          rivalWins: 3,
        },
        brain: legacyBrain,
        bests: {
          flow: 4018,
          flowByDifficulty: { easy: 4018, medium: 1852, hard: 980 },
          dailyByDate: { "2026-12-14": 1287 },
          lab: 2100,
        },
        bestSignals: {
          flow: 21,
          dailyByDate: { "2026-12-14": 10 },
        },
        bestRunReplay: {
          flow: { seed: "flow-medium-old", moves: "URDL", score: 1852, difficulty: "medium" },
          dailyByDate: { "2026-12-14": { seed: "2026-12-14", moves: "URDL", score: 1287 } },
        },
        dailyStreak: {
          current: 3,
          best: 5,
          lastPlayedDate: "2026-12-14",
          history: ["2026-12-13", "2026-12-14"],
        },
        unlockedThemes: ["obsidian", "paper", "matcha", "matrix"],
        discoveredSecrets: ["konami"],
        stats: {
          runsPlayed: 12,
          totalSignals: 99,
          totalEchoesCleared: 14,
          bestFlowEver: 7,
          onboardingCompleted: true,
        },
        pendingDailySubmissions: [
          { seed: "2026-12-14", moves: "UUDD", handle: "LegacyAce", score: 1287 },
        ],
      }),
    );

    const migrated = loadProgress();
    expect(migrated.rulesVersion).toBe(RULES_VERSION);

    // Incompatible v1 scores, replays, and pending submissions are reset cleanly
    expect(migrated.bests).toEqual({
      flow: 0,
      flowByDifficulty: { easy: 0, medium: 0, hard: 0 },
      dailyByDate: {},
      lab: 0,
    });
    expect(migrated.bestSignals).toEqual({ flow: 0, dailyByDate: {} });
    expect(migrated.bestRunReplay).toEqual({ flow: null, dailyByDate: {} });
    expect(migrated.pendingDailySubmissions).toEqual([]);
    expect(migrated.stats.bestFlowEver).toBe(1);

    // Identity, brain, unlocks, streak, and onboarding state are preserved
    expect(migrated.profile.handle).toBe("LegacyAce");
    expect(migrated.profile.playerId).toBe("player-uuid-1");
    expect(migrated.brain.runsAnalyzed).toBe(9);
    expect(migrated.brain.archetype).toBe("dancer");
    expect(migrated.dailyStreak.current).toBe(3);
    expect(migrated.unlockedThemes).toContain("matrix");
    expect(migrated.discoveredSecrets).toContain("konami");
    expect(migrated.stats.onboardingCompleted).toBe(true);
    expect(migrated.stats.tutorialCompleted).toBe(true);

    // Subsequent loads keep v2 scores intact
    migrated.bests.flow = 777;
    migrated.bests.flowByDifficulty.medium = 777;
    saveProgress(migrated);
    const reloaded = loadProgress();
    expect(reloaded.bests.flow).toBe(777);
  });

  it("ignores legacy v1 online scores during applyOnlineProfileToProgress", () => {
    const progress = loadProgress();
    expect(progress.stats.tutorialCompleted).toBe(false);
    const baseOnline = {
      id: "player-1",
      handle: "Tester",
      avatarGlyph: "diamond" as const,
      avatarHue: 184,
      bio: "",
      archetype: "architect" as const,
      ghostLevel: 4,
      brain: createDefaultBrain(),
      runsCount: 5,
      bestAdaptiveScore: 1852,
      bestDailyScore: 1287,
      ghostWins: 1,
      ghostLosses: 0,
      rivalWins: 0,
      createdAt: "2026-12-14T00:00:00Z",
      updatedAt: "2026-12-14T00:00:00Z",
    };

    const withOldV3 = applyOnlineProfileToProgress(progress, {
      ...baseOnline,
      bestRulesVersion: 3,
    });
    expect(withOldV3.bests.flow).toBe(0);

    const withCurrent = applyOnlineProfileToProgress(withOldV3, {
      ...baseOnline,
      bestAdaptiveScore: 1300,
      bestRulesVersion: RULES_VERSION,
    });
    expect(withCurrent.bests.flow).toBe(1300);
    expect(withCurrent.bests.flowByDifficulty.medium).toBe(1300);
  });

  it("enforces 1 counted Daily attempt per UTC date and isolates 2nd practice attempts", () => {
    const p0 = loadProgress();
    const seed = "2026-12-18";
    expect(hasCompletedDailyToday(p0, seed)).toBe(false);

    const firstAttempt = {
      ...step(createGame(seed, "daily"), "U"),
      status: "dead" as const,
      score: 340,
      signalsCollected: 4,
      totalPotBanked: 80,
      turn: 18,
      peakFlow: 3,
      grazes: 9,
      readHits: 2,
      readAttempts: 3,
    };
    const r1 = recordRunProgress(p0, firstAttempt, true);
    expect(r1.dailyCounted).toBe(true);
    expect(r1.isNewBest).toBe(true);
    expect(hasCompletedDailyToday(r1.progress, seed)).toBe(true);
    expect(r1.progress.bests.dailyByDate[seed]).toBe(340);
    expect(r1.progress.unlockedColors).toContain(132);

    const tel1 = recordPlaytestRun(firstAttempt, { dailyCounted: r1.dailyCounted });
    expect(tel1.runs[0]?.dailyCounted).toBe(true);

    // 2nd completed Daily run on same day with higher score is strictly practice (not counted!)
    const practiceAttempt = {
      ...step(createGame(seed, "daily"), "R"),
      status: "dead" as const,
      score: 9999,
      signalsCollected: 12,
      turn: 42,
    };
    const r2 = recordRunProgress(r1.progress, practiceAttempt, true);
    expect(r2.dailyCounted).toBe(false);
    expect(r2.isNewBest).toBe(false);
    expect(loadProgress().bests.dailyByDate[seed]).toBe(340);
    expect(loadProgress().dailyAttemptsByDate[seed]?.score).toBe(340);

    const tel2 = recordPlaytestRun(practiceAttempt, { dailyCounted: r2.dailyCounted });
    expect(tel2.runs[1]?.dailyCounted).toBe(false);
  });

  it("isolates Daily mid-run steps and mid-run Reset from mutating bests, replay, or dailyStreak before finish", () => {
    const p0 = loadProgress();
    const seed = "2026-12-19";

    // Intermediate mid-run Daily steps (finished === false, even with high score & turn >= 5) must NOT mutate Daily records
    const midRun = {
      ...step(createGame(seed, "daily"), "U"),
      status: "playing" as const,
      score: 200,
      signalsCollected: 3,
      turn: 15,
      peakFlow: 3,
    };
    const afterMid = recordRunProgress(p0, midRun, false);
    expect(afterMid.isNewBest).toBe(false);
    expect(hasCompletedDailyToday(afterMid.progress, seed)).toBe(false);
    expect(afterMid.progress.bests.dailyByDate[seed]).toBeUndefined();
    expect(afterMid.progress.bestSignals.dailyByDate[seed]).toBeUndefined();
    expect(afterMid.progress.bestRunReplay.dailyByDate[seed]).toBeUndefined();
    expect(afterMid.progress.dailyAttemptsByDate[seed]).toBeUndefined();
    expect(afterMid.progress.dailyStreak).toEqual({
      current: 0,
      best: 0,
      lastPlayedDate: null,
      history: [],
    });

    // Simulate mid-run Reset followed by a finished attempt with lower score (40 pts)
    const finishedAttempt = {
      ...step(createGame(seed, "daily"), "R"),
      status: "dead" as const,
      score: 40,
      signalsCollected: 1,
      turn: 6,
      peakFlow: 2,
    };
    const afterFinish = recordRunProgress(afterMid.progress, finishedAttempt, true);
    expect(afterFinish.dailyCounted).toBe(true);
    expect(afterFinish.isNewBest).toBe(true);
    expect(afterFinish.progress.bests.dailyByDate[seed]).toBe(40);
    expect(afterFinish.progress.bestSignals.dailyByDate[seed]).toBe(1);
    expect(afterFinish.progress.bestRunReplay.dailyByDate[seed]?.score).toBe(40);
    expect(afterFinish.progress.dailyAttemptsByDate[seed]?.score).toBe(40);
    expect(afterFinish.progress.dailyStreak.current).toBe(1);
    expect(afterFinish.progress.dailyStreak.history).toEqual([seed]);
    expect(afterFinish.progress.dailyStreak.lastPlayedDate).toBe(seed);

    // Practice Daily mid-run steps and finishes afterwards remain isolated
    const practiceMid = {
      ...midRun,
      score: 9999,
      signalsCollected: 20,
      turn: 30,
    };
    const afterPracticeMid = recordRunProgress(afterFinish.progress, practiceMid, false);
    expect(afterPracticeMid.progress.bests.dailyByDate[seed]).toBe(40);
    expect(afterPracticeMid.progress.bestSignals.dailyByDate[seed]).toBe(1);
    expect(afterPracticeMid.progress.dailyStreak.current).toBe(1);
  });

  it("blocks persisted v4 locked themes, sigils, and colors from auto-unlocking or bypassing lock gating", () => {
    const base = loadProgress();
    saveProgress({
      ...base,
      rulesVersion: RULES_VERSION,
      unlockedThemes: ["obsidian", "paper"],
      unlockedSigils: ["diamond", "orbit"],
      unlockedColors: [184, 346],
      profile: {
        ...base.profile,
        created: true,
        handle: "TamperTest",
        avatarGlyph: "crown",
        avatarHue: 28,
      },
    });
    savePreferences({
      ...loadPreferences(),
      theme: "aurora",
    });

    const reloaded = loadProgress();
    expect(reloaded.unlockedSigils).toEqual(["diamond", "orbit"]);
    expect(reloaded.unlockedColors).toEqual([184, 346]);
    expect(reloaded.profile.avatarGlyph).toBe("diamond");
    expect(reloaded.profile.avatarHue).toBe(184);

    // Invalid theme IDs in preferences clamp to obsidian; locked themes clamp via sanitizeUnlockedTheme
    const prefs = loadPreferences();
    expect(sanitizeUnlockedTheme(prefs.theme, reloaded.unlockedThemes)).toBe("obsidian");
    expect(sanitizeUnlockedTheme("aurora", ["obsidian", "paper", "aurora"])).toBe("aurora");

    localStorage.setItem("echo-grid:v2:prefs", JSON.stringify({ theme: "nonexistent-theme" }));
    expect(loadPreferences().theme).toBe("obsidian");
  });

  it("persists goal-based theme, sigil, and color unlocks plus chapter/advanced progression across reloads", () => {
    const start = loadProgress();
    const prefs = loadPreferences();
    expect(prefs.showAdvanced).toBe(false);
    expect(isAdvancedUnlocked(start, prefs)).toBe(false);

    // High single-gem pot (100+) unlocks Hex sigil & Amber color + persists across loadProgress()
    const potRun = {
      ...step(createGame("pot-goal-1", "flow", undefined, "medium"), "U"),
      status: "dead" as const,
      score: 350,
      turn: 12,
      maxPotBanked: 120,
      lastPotBanked: 120,
      signalsCollected: 5,
      peakFlow: 3,
      echoesCleared: 1,
    };
    const afterPot = recordRunProgress(start, potRun, true);
    expect(afterPot.newlyUnlockedSigils).toContain("hex");
    expect(afterPot.newlyUnlockedColors).toContain(28);
    expect(afterPot.newlyUnlocked).toEqual(expect.arrayContaining(["matcha", "dusk", "porcelain"]));

    // Clearing Chapter 1 unlocks Prism sigil & Chapter 2
    const ch1Win = {
      ...step(
        createGame("chapter-1-stalker", "chapter", undefined, "easy", { chapterId: "ch1" }),
        "U",
      ),
      status: "won" as const,
      turn: 14,
      score: 260,
      signalsCollected: 4,
    };
    const afterCh1 = recordRunProgress(afterPot.progress, ch1Win, true);
    expect(afterCh1.progress.chapters.completed).toContain("ch1");
    expect(afterCh1.progress.chapters.unlocked).toContain("ch2");
    expect(afterCh1.newlyUnlockedSigils).toContain("prism");
    expect(afterCh1.progress.stats.runsPlayed).toBe(2);
    expect(isAdvancedUnlocked(afterCh1.progress, prefs)).toBe(false);
    expect(isAdvancedUnlocked(afterCh1.progress, { ...prefs, showAdvanced: true })).toBe(true);

    // 3rd run or Boss clear unlocks Advanced & Aurora/Crown
    const bossWin = {
      ...step(
        createGame("chapter-5-boss", "chapter", undefined, "hard", { chapterId: "ch5" }),
        "U",
      ),
      status: "won" as const,
      turn: 28,
      score: 680,
      signalsCollected: 6,
    };
    const afterBoss = recordRunProgress(afterCh1.progress, bossWin, true);
    expect(afterBoss.newlyUnlocked).toContain("aurora");
    expect(afterBoss.newlyUnlockedSigils).toContain("crown");
    expect(isAdvancedUnlocked(afterBoss.progress, prefs)).toBe(true);

    const reloaded = loadProgress();
    expect(reloaded.unlockedThemes).toContain("aurora");
    expect(reloaded.unlockedSigils).toEqual(expect.arrayContaining(["hex", "prism", "crown"]));
    expect(reloaded.unlockedColors).toContain(28);
    expect(reloaded.chapters.completed).toEqual(expect.arrayContaining(["ch1", "ch5"]));
    const catalog = getCosmeticCatalog(reloaded);
    expect(catalog.themes.find((t) => t.id === "aurora")?.unlocked).toBe(true);
    expect(catalog.sigils.find((s) => s.id === "wave")?.unlocked).toBe(false);
  });

  it("records, summarizes, tracks replay clicks, exports JSON, and clears playtest telemetry", () => {
    expect(loadPlaytestTelemetry()).toEqual({
      rulesVersion: RULES_VERSION,
      replayClicks: 0,
      runs: [],
    });

    const s1 = step(createGame("tel-1", "flow", undefined, "medium"), "U");
    const completedRun = {
      ...s1,
      status: "dead" as const,
      score: 420,
      turn: 34,
      signalsCollected: 4,
      totalPotBanked: 95,
      totalPotLost: 30,
      maxPot: 55,
      grazes: 12,
      readHits: 3,
      readAttempts: 8,
    };

    recordPlaytestRun(completedRun);
    incrementPlaytestReplayClicks();
    const updated = incrementPlaytestReplayClicks();

    expect(updated.replayClicks).toBe(2);
    expect(updated.runs).toHaveLength(1);
    const rec = updated.runs[0]!;
    expect(rec.rulesVersion).toBe(RULES_VERSION);
    expect(rec.mode).toBe("flow");
    expect(rec.difficulty).toBe("medium");
    expect(rec.seed).toBe("tel-1");
    expect(rec.score).toBe(420);
    expect(rec.turns).toBe(34);
    expect(rec.gemsBanked).toBe(4);
    expect(rec.potBanked).toBe(95);
    expect(rec.potLost).toBe(30);
    expect(rec.maxPot).toBe(55);
    expect(rec.grazes).toBe(12);
    expect(rec.readHits).toBe(3);
    expect(rec.readAttempts).toBe(8);
    expect(rec.readAccuracy).toBe(37.5);
    expect(typeof rec.timestamp).toBe("string");

    const summary = summarizePlaytestTelemetry(updated);
    expect(summary.totalRuns).toBe(1);
    expect(summary.replayClicks).toBe(2);
    expect(summary.medianScore).toBe(420);
    expect(summary.medianGemsBanked).toBe(4);
    expect(summary.totalPotBanked).toBe(95);
    expect(summary.totalPotLost).toBe(30);
    expect(summary.maxPotObserved).toBe(55);
    expect(summary.readAccuracyPct).toBe(37.5);

    const exported = JSON.parse(buildPlaytestTelemetryExport(updated)) as {
      summary: typeof summary;
      replayClicks: number;
      runs: Array<{ seed: string; readHits: number; readAttempts: number }>;
    };
    expect(exported.replayClicks).toBe(2);
    expect(exported.summary.totalPotBanked).toBe(95);
    expect(exported.runs[0]?.seed).toBe("tel-1");
    expect(exported.runs[0]?.readHits).toBe(3);
    expect(exported.runs[0]?.readAttempts).toBe(8);

    // Stale v3 telemetry store is cleanly isolated on load under RULES_VERSION = 4
    localStorage.setItem(
      "echo-grid:v2:playtest-telemetry",
      JSON.stringify({ rulesVersion: 3, replayClicks: 5, runs: [{ score: 999, turns: 50 }] }),
    );
    expect(loadPlaytestTelemetry()).toEqual({
      rulesVersion: RULES_VERSION,
      replayClicks: 0,
      runs: [],
    });

    const cleared = clearPlaytestTelemetry();
    expect(cleared).toEqual({ rulesVersion: RULES_VERSION, replayClicks: 0, runs: [] });
    expect(loadPlaytestTelemetry().runs).toEqual([]);
  });

  it("generates cryptographically random 16-char sync codes (zero Math.random) and normalizes legacy/modern codes", () => {
    const storageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/engine/storage.ts"),
      "utf8",
    );
    expect(storageSrc).not.toMatch(/\bMath\.random\b/);
    expect(storageSrc).toContain("cryptoApi.getRandomValues");

    const samples = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const code = generateSyncCode();
      expect(code).toMatch(
        /^ECHO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/,
      );
      expect(isLegacySyncCode(code)).toBe(false);
      expect(isValidSyncCodeFormat(code)).toBe(true);
      samples.add(code);
    }
    expect(samples.size).toBe(20);

    expect(normalizeSyncCode("echo abcd efgh jklm npqr")).toBe("ECHO-ABCD-EFGH-JKLM-NPQR");
    expect(normalizeSyncCode("echo7k9m2p")).toBe("ECHO-7K9M2P");
    expect(isLegacySyncCode("ECHO-7K9M2P")).toBe(true);
    expect(isValidSyncCodeFormat("ECHO-7K9M2P")).toBe(true);
    expect(isValidSyncCodeFormat("ECHO-12")).toBe(false);
  });
});
