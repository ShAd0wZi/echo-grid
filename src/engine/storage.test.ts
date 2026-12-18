import { beforeEach, describe, expect, it } from "vitest";
import { createGame, RULES_VERSION, step } from "./echoGrid";
import { createDefaultBrain } from "./playerModel";
import {
  applyOnlineProfileToProgress,
  buildPlaytestTelemetryExport,
  clearPlaytestTelemetry,
  incrementPlaytestReplayClicks,
  loadPlaytestTelemetry,
  loadProgress,
  recordPlaytestRun,
  saveProgress,
  summarizePlaytestTelemetry,
} from "./storage";

describe("Storage Versioning (Rules v3 Reset) & Playtest Telemetry", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("resets incompatible v1/v2 scores/replays when upgrading to RULES_VERSION = 3 while preserving profile & brain", () => {
    const legacyBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 9,
      archetype: "dancer" as const,
    };

    localStorage.setItem(
      "echo-grid:v2:progress",
      JSON.stringify({
        clientId: "legacy-client-1",
        rulesVersion: 2,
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

    const withV2 = applyOnlineProfileToProgress(progress, {
      ...baseOnline,
      bestRulesVersion: 2,
    });
    expect(withV2.bests.flow).toBe(0);

    const withV3 = applyOnlineProfileToProgress(withV2, {
      ...baseOnline,
      bestAdaptiveScore: 1300,
      bestRulesVersion: RULES_VERSION,
    });
    expect(withV3.bests.flow).toBe(1300);
    expect(withV3.bests.flowByDifficulty.medium).toBe(1300);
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

    // Stale v2 telemetry store is cleanly isolated on load under RULES_VERSION = 3
    localStorage.setItem(
      "echo-grid:v2:playtest-telemetry",
      JSON.stringify({ rulesVersion: 2, replayClicks: 5, runs: [{ score: 999, turns: 50 }] }),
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
});
