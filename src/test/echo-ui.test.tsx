import fs from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardStage } from "../components/BoardStage";
import { EchoGrid } from "../components/EchoGrid";
import { ProfileSetupModal } from "../components/ProfileSetupModal";
import { RunSummarySheet } from "../components/RunSummarySheet";
import {
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  getDangerMap,
  step,
  type Action,
} from "../engine/echoGrid";
import {
  loadActiveRun,
  loadPlaytestTelemetry,
  loadPreferences,
  loadProgress,
  recordRunProgress,
  saveActiveRun,
  savePreferences,
  saveProgress,
} from "../engine/storage";
import * as dailyFns from "../functions/daily";
import * as onlineFns from "../functions/online";

vi.mock("../functions/daily", () => ({
  getDailyLeaderboard: vi.fn().mockResolvedValue({
    seed: "2026-12-13",
    status: "live",
    totalRuns: 1,
    topRuns: [
      {
        id: "2026-12-13:player-maya",
        seed: "2026-12-13",
        playerId: "player-maya",
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        score: 210,
        signals: 9,
        turns: 44,
        peakFlow: 4,
        moves: "URDLPURDL",
        createdAt: "2026-12-13T00:01:00.000Z",
      },
    ],
  }),
  submitDailyRun: vi.fn().mockResolvedValue({
    accepted: true,
    status: "live",
    verifiedScore: 20,
    verifiedSignals: 1,
    verifiedTurns: 4,
    rank: 1,
    totalRuns: 2,
    percentile: 100,
    leaderboard: { seed: "2026-12-13", status: "live", totalRuns: 2, topRuns: [] },
  }),
}));

vi.mock("../functions/online", async () => {
  const { createDefaultBrain } = await import("../engine/playerModel");
  const rivalBrain = {
    ...createDefaultBrain(),
    runsAnalyzed: 7,
    archetype: "dancer" as const,
  };
  return {
    checkHandleAvailable: vi.fn().mockResolvedValue({ available: true, status: "live" }),
    saveOnlineProfile: vi.fn().mockImplementation(async ({ data }) => ({
      ok: true,
      status: "live",
      profile: {
        id: "player-self-1",
        handle: data.handle,
        avatarGlyph: data.avatarGlyph,
        avatarHue: data.avatarHue,
        bio: data.bio,
        archetype: "uncalibrated",
        ghostLevel: 1,
        brain: createDefaultBrain(),
        runsCount: 0,
        bestAdaptiveScore: 0,
        bestDailyScore: 0,
        ghostWins: 0,
        ghostLosses: 0,
        rivalWins: 0,
        createdAt: "2026-12-13T00:00:00.000Z",
        updatedAt: "2026-12-13T00:00:00.000Z",
        isCurrentUser: true,
      },
    })),
    restoreProfileWithCode: vi
      .fn()
      .mockResolvedValue({ ok: false, status: "live", error: "Not found" }),
    syncPlayerBrainOnline: vi.fn().mockResolvedValue({ synced: true, status: "live" }),
    getOnlinePlayers: vi.fn().mockResolvedValue({
      status: "live",
      players: [
        {
          id: "player-maya",
          handle: "Maya",
          avatarGlyph: "prism",
          avatarHue: 346,
          bio: "Try catching my weaves",
          archetype: "dancer",
          ghostLevel: 6,
          brain: rivalBrain,
          runsCount: 7,
          bestAdaptiveScore: 340,
          bestDailyScore: 210,
          ghostWins: 4,
          ghostLosses: 1,
          rivalWins: 2,
          createdAt: "2026-12-13T00:00:00.000Z",
          updatedAt: "2026-12-13T00:00:00.000Z",
        },
      ],
    }),
    getPlayerByHandle: vi.fn().mockResolvedValue({ status: "live", player: null }),
    getPlayerChallenges: vi.fn().mockResolvedValue({ status: "live", challenges: [] }),
    getAdaptiveLeaderboard: vi.fn().mockResolvedValue({ status: "live", runs: [] }),
    submitAdaptiveRun: vi.fn().mockResolvedValue({
      accepted: true,
      status: "live",
      verifiedScore: 40,
      verifiedSignals: 2,
      verifiedTurns: 10,
    }),
    submitRivalChallenge: vi.fn().mockResolvedValue({
      accepted: true,
      status: "live",
      won: true,
      verifiedScore: 350,
      verifiedSignals: 12,
      verifiedTurns: 40,
    }),
  };
});

function renderApp(
  gcTime?: number,
  props?: { initialRivalHandle?: string; initialChallengeMode?: string },
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        ...(gcTime !== undefined ? { gcTime } : {}),
      },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <EchoGrid {...props} />
    </QueryClientProvider>,
  );
}

async function skipTutorialIfActive() {
  const skipBtn = screen.queryByTestId("tutorial-skip-btn");
  if (skipBtn) {
    fireEvent.click(skipBtn);
  }
}

describe("EchoGrid v3 — Phase 3 First Minute, Game Feel, Adaptive Hunter UI & Online Rivals", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("boots straight onto the playable board without blocking ProfileSetupModal and still supports manual Profile creation", async () => {
    renderApp();

    expect(
      screen.queryByRole("dialog", { name: /Create Your Echo Profile/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getByTestId("tutorial-banner")).toHaveTextContent(/Step 1\/3/i);

    fireEvent.click(screen.getByRole("button", { name: /Create player profile/i }));
    expect(screen.getByRole("dialog", { name: /Create Your Echo Profile/i })).toBeInTheDocument();

    const input = screen.getByLabelText(/PLAYER HANDLE/i);
    fireEvent.change(input, { target: { value: "Sasiru" } });

    const submit = await screen.findByRole("button", { name: /Start Playing as @Sasiru/i });
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Create Your Echo Profile/i }),
      ).not.toBeInTheDocument();
    });

    const profileBtn = screen.getByRole("button", { name: /Open @Sasiru's profile/i });
    fireEvent.click(profileBtn);
    expect(screen.getByRole("dialog", { name: /@Sasiru/i })).toBeInTheDocument();

    // Fresh players see DNA/Player Types cleanly gated until Run 3+ or "Show Advanced"
    expect(screen.getByTestId("dna-gated-notice")).toBeInTheDocument();
    expect(screen.queryByText(/LEARNED PLAYSTYLE DNA/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/6×6 HABIT HEATMAP/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Show Advanced Now/i }));
    expect(screen.getByText(/LEARNED PLAYSTYLE DNA/i)).toBeInTheDocument();
    expect(screen.getByText(/6×6 HABIT HEATMAP/i)).toBeInTheDocument();
  }, 15_000);

  it("labels the hunter's active intent beside the board and keeps the signal hint theme-neutral", () => {
    const progress = loadProgress();
    progress.stats.tutorialCompleted = true;
    saveProgress(progress);

    const firstView = renderApp();
    const upcomingIntent = screen.getByRole("group", { name: "Hunter intent" });
    expect(upcomingIntent).toHaveTextContent(/First hunter arrives in \d+ turns/i);
    expect(screen.getByText(/collect the signal/i)).toBeInTheDocument();
    firstView.unmount();

    let activeGame = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const action of "UUURDDRRDPULDLUU".split("") as Action[]) {
      activeGame = step(activeGame, action);
    }
    saveActiveRun(activeGame);

    renderApp();
    expect(screen.getByRole("group", { name: "Hunter intent" })).toHaveTextContent(
      /Following your trail|Cutting off your route|Predicting your next move|Guarding a signal|Flanking your escape|Surging toward you/i,
    );
  }, 15_000);

  it("opens on Medium with no separate Adaptive mode or meter, switches Easy/Medium/Hard, and rewinds cleanly", async () => {
    renderApp();
    await skipTutorialIfActive();

    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Adaptive" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Observing ·/i)).not.toBeInTheDocument();

    // Medium starts with 1 rewind
    fireEvent.keyDown(window, { key: " " });
    const rewindBtn = screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i });
    expect(rewindBtn).not.toBeDisabled();
    fireEvent.click(rewindBtn);
    expect(screen.getByRole("button", { name: /Rewind one turn \(0 left\)/i })).toBeDisabled();

    // Switching to Hard removes rewinds cleanly
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    expect(screen.getByRole("button", { name: "Hard" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Rewind one turn/i })).not.toBeInTheDocument();
  }, 15_000);

  it("hides Secrets, Lab, and Zen from fresh players until unlocked or toggled via Show Advanced, then reveals Konami & 7-tap secrets", async () => {
    renderApp();
    await skipTutorialIfActive();

    // Run 1 focuses strictly on the 4 core modes (Flow, Daily, Chapters, Echo)
    expect(screen.getByRole("button", { name: "Flow" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Daily" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chapters" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Echo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lab" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zen" })).not.toBeInTheDocument();

    // Open Studio before toggling Show Advanced: Lab tab & Hidden Secrets tracker are hidden
    fireEvent.click(screen.getByRole("button", { name: /Studio:/i }));
    expect(screen.queryByRole("tab", { name: /Lab/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Hidden Secrets:/i)).not.toBeInTheDocument();

    // Toggle "Show Advanced (Lab, Secrets & DNA)" ON -> reveals Lab tab and Zen/Lab modes
    fireEvent.click(screen.getByTestId("toggle-show-advanced"));
    expect(screen.getByRole("tab", { name: /Lab/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close studio/i }));

    // Zen & Lab are now visible in the mode bar
    expect(screen.getByRole("button", { name: "Lab" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zen" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Easy" }));

    for (const key of [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
    ]) {
      fireEvent.keyDown(window, { key });
    }

    expect(screen.getByRole("status")).toHaveTextContent(/Phosphor Vector/i);

    const brand = screen.getByRole("button", { name: "Echo Grid" });
    for (let i = 0; i < 7; i++) {
      fireEvent.click(brand);
    }
    expect(screen.getByRole("status")).toHaveTextContent(/Echoes remember everything/i);

    fireEvent.click(screen.getByRole("button", { name: /Studio:/i }));
    expect(screen.getByText(/Hidden Secrets: 2 \/ 5/i)).toBeInTheDocument();
  }, 15_000);

  it("loads real Online Arena rivals and launches a live Rival Ghost Challenge against a friend", async () => {
    renderApp();
    await skipTutorialIfActive();

    fireEvent.click(
      screen.getByRole("button", { name: /Online Arena, Rivals, and Daily Leaderboard/i }),
    );
    expect(screen.getByRole("dialog", { name: /Online Arena/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("@Maya")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Challenge Maya's Ghost/i }));
    expect(screen.getByText(/vs @Maya's Ghost/i)).toBeInTheDocument();
  }, 15_000);

  it("displays the live Near-Miss Pot beside the score, Rules v4 fresh leaderboard notice, and Playtest Telemetry controls", async () => {
    renderApp();
    await skipTutorialIfActive();

    const potBadge = screen.getByTestId("game-pot");
    expect(potBadge).toHaveTextContent("POT0");

    // Open Online Arena -> Global & Daily show fresh Rules v4 notice
    fireEvent.click(
      screen.getByRole("button", { name: /Online Arena, Rivals, and Daily Leaderboard/i }),
    );
    fireEvent.click(screen.getByRole("tab", { name: /Global/i }));
    expect(screen.getByTestId("rules-version-banner")).toHaveTextContent(
      /Rules v4 Fresh Rankings/i,
    );

    fireEvent.click(screen.getByRole("tab", { name: /Daily #/i }));
    expect(screen.getByTestId("daily-rules-version-banner")).toHaveTextContent(
      /Rules v4 Fresh Rankings/i,
    );
    fireEvent.click(screen.getByRole("button", { name: /Close Online Arena/i }));

    // Trigger Reset click -> increments replayClicks in Playtest Telemetry
    fireEvent.click(screen.getByRole("button", { name: /Reset/i }));

    // Open Studio -> Playtest Telemetry panel shows 1 replay click and Copy/Export/Clear actions
    fireEvent.click(screen.getByRole("button", { name: /Studio:/i }));
    const telemetryPanel = screen.getByTestId("playtest-telemetry-panel");
    expect(telemetryPanel).toHaveTextContent(/PLAYTEST TELEMETRY · r4/i);
    expect(telemetryPanel).toHaveTextContent(/0 runs · 1 replay/i);

    const clearBtn = screen.getByRole("button", { name: /Clear telemetry/i });
    expect(clearBtn).not.toBeDisabled();
    fireEvent.click(clearBtn);
    expect(telemetryPanel).toHaveTextContent(/0 runs · 0 replays/i);
    expect(clearBtn).toBeDisabled();
  }, 15_000);

  it("animates HUD pot charging on graze, banking into score on gem, and wiping on hit", async () => {
    const actionKey: Record<Action, string> = {
      U: "ArrowUp",
      D: "ArrowDown",
      L: "ArrowLeft",
      R: "ArrowRight",
      P: " ",
    };

    // 1. Hydrate at turn 16 of golden-flow-medium-r3 -> turn 17 charges pot (+6), turn 18 banks (+6)
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const act of "UUURDDRRDPULDLUU".split("") as Action[]) {
      med = step(med, act);
    }
    saveActiveRun(med);

    const view = renderApp();

    expect(screen.getByTestId("game-score")).toHaveTextContent("171");
    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT0");

    // Turn 17 (L): graze charges pot to 6 without changing score
    fireEvent.keyDown(window, { key: actionKey["L"] });
    expect(screen.getByTestId("game-score")).toHaveTextContent("171");
    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT6");

    // Turn 18 (L): collect signal and bank +6 pot into score (202)
    fireEvent.keyDown(window, { key: actionKey["L"] });
    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT0");
    expect(screen.getByTestId("game-score")).toHaveTextContent("202");
    expect(screen.getByTestId("pot-bank-feedback")).toHaveTextContent("+6 BANKED");

    view.unmount();
    localStorage.clear();

    // 2. Hydrate at turn 14 of shield-pot-r3 (Easy) -> turn 15 shield_break wipes 5 pot
    let easy = createGame("shield-pot-r3", "flow", DEFAULT_MUTATORS, "easy");
    for (const act of "UDLRPUDLRPUDLR".split("") as Action[]) {
      easy = step(easy, act);
    }
    saveActiveRun(easy);
    localStorage.setItem(
      "echo-grid:v2:prefs",
      JSON.stringify({
        theme: "obsidian",
        soundscape: "kalimba",
        difficulty: "easy",
        sfxEnabled: false,
        ambientEnabled: false,
        hapticsEnabled: false,
        showDpad: false,
        handle: "",
      }),
    );

    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Easy" }));

    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT5");
    fireEvent.keyDown(window, { key: actionKey["U"] });
    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT0");
    expect(screen.getByTestId("pot-lost-feedback")).toHaveTextContent("-5 WIPED");
  }, 15_000);

  it("blocks keyboard rewind (Z / Backspace) from resurrecting a dead run or double-recording telemetry", async () => {
    // Hydrate Flow Medium at turn 47 of golden-flow-medium-r3 (0 shields, 1 rewind left); D -> turn 48, U -> fatal turn 49
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const act of "UUURDDRRDPULDLUULLDDDDUUUDLUUURDDDDDRUURRUURDDD".split("") as Action[]) {
      med = step(med, act);
    }
    saveActiveRun(med);

    renderApp();

    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Reset/i })).toBeInTheDocument();

    // Advance one non-fatal turn so undoStack has a snapshot
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).not.toBeDisabled();

    // Fatal turn (turn 49)
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(screen.getByText(/Inspect the final board/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Again/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Summary/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset/i })).not.toBeInTheDocument();
    expect(loadPlaytestTelemetry().runs).toHaveLength(1);
    expect(loadPlaytestTelemetry().runs[0]?.turns).toBe(49);
    expect(loadPlaytestTelemetry().runs[0]?.readHits).toBe(5);
    expect(loadPlaytestTelemetry().runs[0]?.readAttempts).toBe(8);
    expect(loadPlaytestTelemetry().runs[0]?.readAccuracy).toBe(62.5);
    expect(loadProgress().stats.runsPlayed).toBe(1);

    // Immediately post-death (during the 450ms summary transition): Z / Backspace / moves must not resurrect
    fireEvent.keyDown(window, { key: "z" });
    fireEvent.keyDown(window, { key: "Z" });
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.keyDown(window, { key: " " });

    expect(screen.getByText(/Inspect the final board/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Again/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset/i })).not.toBeInTheDocument();
    expect(loadPlaytestTelemetry().runs).toHaveLength(1);
    expect(loadProgress().stats.runsPlayed).toBe(1);

    // Wait for RunSummarySheet to open and verify Learned Habit + Read Tally before closing
    await screen.findByRole("button", { name: /Inspect final board/i });
    expect(screen.getByTestId("learned-habit-insight")).toHaveTextContent(/Learned habit:/i);
    expect(screen.getByTestId("summary-read-tally")).toHaveTextContent("5/8");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: /Inspect final board/i }),
      ).not.toBeInTheDocument();
    });

    // After closing RunSummarySheet: Z / Backspace / moves must still be blocked
    fireEvent.keyDown(window, { key: "z" });
    fireEvent.keyDown(window, { key: "Z" });
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: " " });

    expect(screen.getByText(/Inspect the final board/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Again/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset/i })).not.toBeInTheDocument();
    expect(loadPlaytestTelemetry().runs).toHaveLength(1);
    expect(loadProgress().stats.runsPlayed).toBe(1);

    // Studio telemetry panel confirms 1 run, 0 replays, and real Read Acc
    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
    const panel = screen.getByTestId("playtest-telemetry-panel");
    expect(panel).toHaveTextContent(/1 run · 0 replays/i);
    expect(panel).toHaveTextContent(/62\.5%/i);
  }, 15_000);

  it("shows Read warning, keeps Read guess hidden before move, reveals post-move, and updates live Read tally", async () => {
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const act of "UUURDDR".split("") as Action[]) {
      med = step(med, act);
    }
    saveActiveRun(med);

    renderApp();

    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 0 of 0");
    expect(screen.queryByTestId("read-reveal-marker")).not.toBeInTheDocument();

    // Turn 8 (R): Predictor spawns -> 1-turn Read warning
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("READ NEXT TURN");
    expect(screen.queryByTestId("read-reveal-marker")).not.toBeInTheDocument();

    // Turn 9 (D): Read becomes active (secret guess committed to "D") — MUST NOT leak on board or tile dangers!
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("READ ACTIVE · LOCKED");
    expect(screen.queryByTestId("read-reveal-marker")).not.toBeInTheDocument();
    const moveDownTile = screen.getByRole("button", { name: "Move D" });
    expect(moveDownTile).not.toHaveClass("danger-shield");
    expect(moveDownTile).not.toHaveClass("danger-lethal");

    // Turn 10 (Space/P): Outsmarts Predictor's "D" guess -> reveals guessed tile post-move & pays bonus!
    fireEvent.keyDown(window, { key: " " });
    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 0 of 1");
    expect(screen.getByTestId("read-reveal-marker")).toBeInTheDocument();
    expect(screen.getByTestId("read-status")).toHaveTextContent(/Guessed D · OUTSMARTED! \+53/i);
  }, 15_000);

  it("locks Rewind (button and Z/Backspace) across Read reveal on Medium and Easy so players cannot peek and replay", async () => {
    // 1. Medium (1 rewind): golden-flow-medium-r3 at turn 7 -> R (warning) -> D (active) -> D (resolved)
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const act of "UUURDDR".split("") as Action[]) {
      med = step(med, act);
    }
    saveActiveRun(med);

    const medView = renderApp();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("READ NEXT TURN");

    // On active Read turn (before reveal), pre-reveal rewind to warning is still available
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("READ ACTIVE · LOCKED");
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).not.toBeDisabled();

    // Resolving the Read reveals the guess and immediately locks Rewind
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("Guessed D · READ! -1 Shield");
    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 1 of 1");
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 10");

    const medRewindBtn = screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i });
    expect(medRewindBtn).toBeDisabled();

    fireEvent.click(medRewindBtn);
    fireEvent.keyDown(window, { key: "z" });
    fireEvent.keyDown(window, { key: "Z" });
    fireEvent.keyDown(window, { key: "Backspace" });

    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 10");
    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 1 of 1");
    expect(screen.getByTestId("read-status")).toHaveTextContent("Guessed D · READ! -1 Shield");

    // Moving 1 non-Read turn forward re-enables Rewind ONLY back to the resolved turn (never to active)
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 11");
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).not.toBeDisabled();

    fireEvent.keyDown(window, { key: "z" });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 10");
    expect(screen.getByTestId("read-status")).toHaveTextContent("Guessed D · READ! -1 Shield");
    expect(screen.getByRole("button", { name: /Rewind one turn \(0 left\)/i })).toBeDisabled();

    medView.unmount();
    localStorage.clear();

    // 2. Easy (3 rewinds): cannot rewind across idle -> resolved -> active boundary
    let easy = createGame("golden-flow-easy-r3", "flow", DEFAULT_MUTATORS, "easy");
    for (const act of "UUURRRDUD".split("") as Action[]) {
      easy = step(easy, act);
    }
    saveActiveRun(easy);
    localStorage.setItem(
      "echo-grid:v2:prefs",
      JSON.stringify({
        theme: "obsidian",
        soundscape: "kalimba",
        difficulty: "easy",
        sfxEnabled: false,
        ambientEnabled: false,
        hapticsEnabled: false,
        showDpad: false,
        handle: "",
      }),
    );

    renderApp();

    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(screen.getByTestId("read-status")).toHaveTextContent("READ ACTIVE · LOCKED");
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 10");

    // Turn 11 resolves Read ("D") and clears undoStack
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 11");
    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 1 of 1");
    expect(screen.getByTestId("read-status")).toHaveTextContent("Guessed D · READ! -1 Shield");
    expect(screen.getByRole("button", { name: /Rewind one turn \(3 left\)/i })).toBeDisabled();

    // Turn 12 advances past resolved -> idle
    fireEvent.keyDown(window, { key: " " });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 12");
    expect(screen.getByRole("button", { name: /Rewind one turn \(3 left\)/i })).not.toBeDisabled();

    // First rewind stops at Turn 11 (resolved); second rewind onto Turn 10 (active) is blocked
    fireEvent.keyDown(window, { key: "z" });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 11");
    expect(screen.getByTestId("read-status")).toHaveTextContent("Guessed D · READ! -1 Shield");
    expect(screen.getByRole("button", { name: /Rewind one turn \(2 left\)/i })).toBeDisabled();

    fireEvent.keyDown(window, { key: "z" });
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("game-turn")).toHaveTextContent("Turn 11");
    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 1 of 1");
  }, 15_000);

  it("omits +0 from read-status and floating bursts on simultaneous death and outsmart", async () => {
    let hard = createGame("dead-outsmart-0", "flow", DEFAULT_MUTATORS, "hard");
    for (const act of "UUURRRDUDUDUL".split("") as Action[]) {
      hard = step(hard, act);
    }
    saveActiveRun(hard);
    localStorage.setItem(
      "echo-grid:v2:prefs",
      JSON.stringify({
        theme: "obsidian",
        soundscape: "kalimba",
        difficulty: "hard",
        sfxEnabled: false,
        ambientEnabled: false,
        hapticsEnabled: false,
        showDpad: false,
        handle: "",
      }),
    );

    const { container } = renderApp();

    expect(screen.getByTestId("read-status")).toHaveTextContent("READ ACTIVE · LOCKED");

    // Stepping R outsmarts D while fatally colliding with an echo (bonusPoints === 0)
    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(screen.getByTestId("read-tally")).toHaveTextContent("Read you 1 of 2");
    const statusBadge = screen.getByTestId("read-status");
    expect(statusBadge).toHaveTextContent(/^Guessed D · OUTSMARTED!$/);
    expect(statusBadge).not.toHaveTextContent(/\+0/);

    const floatLabels = Array.from(container.querySelectorAll(".fx-float")).map(
      (el) => el.textContent ?? "",
    );
    expect(floatLabels).toContain("OUTSMARTED");
    expect(floatLabels.some((label) => label.includes("+0"))).toBe(false);
  }, 15_000);

  it("clears all transient timeout and rAF animation handles when unmounted mid-animation", async () => {
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const actMove of "UUURDDRRDPULDLUU".split("") as Action[]) {
      med = step(med, actMove);
    }

    try {
      // Phase 1: Unmount immediately while burst timeouts, potBankAnim, and rAF handles are pending
      saveActiveRun(med);
      const view1 = renderApp(Infinity);

      vi.useFakeTimers();
      const setTimeoutSpy = vi.spyOn(window, "setTimeout");
      const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
      const rafSpy = vi.spyOn(window, "requestAnimationFrame");
      const cancelRafSpy = vi.spyOn(window, "cancelAnimationFrame");

      const baselineTimers = vi.getTimerCount();
      fireEvent.keyDown(window, { key: "ArrowLeft" });
      fireEvent.keyDown(window, { key: "ArrowLeft" });

      const scheduledTimeouts = setTimeoutSpy.mock.results.map((r, i) => ({
        id: r.value,
        delay: setTimeoutSpy.mock.calls[i]?.[1],
      }));
      const scheduledRafs = rafSpy.mock.results.map((r) => r.value);

      expect(scheduledTimeouts.length).toBeGreaterThanOrEqual(3);
      expect(scheduledRafs.length).toBeGreaterThanOrEqual(2);
      expect(vi.getTimerCount()).toBeGreaterThanOrEqual(baselineTimers + 5);

      view1.unmount();

      const clearedTimeouts = new Set(clearTimeoutSpy.mock.calls.map((c) => c[0]));
      const canceledRafs = new Set(cancelRafSpy.mock.calls.map((c) => c[0]));
      for (const t of scheduledTimeouts) {
        if (typeof t.delay === "number" && t.delay >= 200) {
          expect(clearedTimeouts.has(t.id)).toBe(true);
        }
      }
      for (const r of scheduledRafs) {
        expect(canceledRafs.has(r)).toBe(true);
      }

      setTimeoutSpy.mockRestore();
      clearTimeoutSpy.mockRestore();
      rafSpy.mockRestore();
      cancelRafSpy.mockRestore();
      vi.useRealTimers();

      // Phase 2: Let rAF callbacks fire (scheduling 230ms/240ms pop timers), then unmount before 760ms
      localStorage.clear();
      saveActiveRun(med);
      const view2 = renderApp(Infinity);

      vi.useFakeTimers();
      const setTimeoutSpy2 = vi.spyOn(window, "setTimeout");
      const clearTimeoutSpy2 = vi.spyOn(window, "clearTimeout");

      fireEvent.keyDown(window, { key: "ArrowLeft" });
      fireEvent.keyDown(window, { key: "ArrowLeft" });

      act(() => {
        vi.advanceTimersByTime(40);
      });

      const scheduledPhase2 = setTimeoutSpy2.mock.results.map((r, i) => ({
        id: r.value,
        delay: setTimeoutSpy2.mock.calls[i]?.[1],
      }));
      expect(scheduledPhase2.some((t) => t.delay === 230)).toBe(true);
      expect(scheduledPhase2.some((t) => t.delay === 240)).toBe(true);
      expect(scheduledPhase2.some((t) => t.delay === 760)).toBe(true);

      view2.unmount();

      const clearedPhase2 = new Set(clearTimeoutSpy2.mock.calls.map((c) => c[0]));
      for (const t of scheduledPhase2) {
        if (typeof t.delay === "number" && t.delay >= 200) {
          expect(clearedPhase2.has(t.id)).toBe(true);
        }
      }
      vi.advanceTimersByTime(5000);

      setTimeoutSpy2.mockRestore();
      clearTimeoutSpy2.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  }, 15_000);

  it("plays through all 3 interactive tutorial levels (red tiles -> Wait/Pulse -> graze & gem bank) and replays from Guide", async () => {
    const { container } = renderApp();

    // Boots straight onto playable board in Tutorial Step 1 with visible red danger tiles & warning icons
    expect(screen.getByTestId("tutorial-banner")).toHaveTextContent(
      /Step 1\/3 · Red Danger Tiles/i,
    );
    const moveUpTile = screen.getByRole("button", { name: "Move U" });
    expect(moveUpTile).toHaveClass("danger-lethal");
    expect(moveUpTile.querySelector('[data-testid="tile-danger-icon"]')).not.toBeNull();

    // Step 1: Dodge red tiles (L -> U)
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(screen.getByTestId("tutorial-banner")).toHaveTextContent(/Step 2\/3 · Wait with Pulse/i);

    // Step 2: Wait / Pulse via Wait button or P/Space, then move R onto gem
    fireEvent.click(screen.getByTestId("tutorial-wait-btn"));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("tutorial-banner")).toHaveTextContent(
      /Step 3\/3 · Gems & Near Misses/i,
    );

    // Step 3: Graze beside ghost (R) -> triggers hit-stop without dropping buffered next move (R)
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(container.querySelector(".board-shell")).toHaveAttribute("data-hit-stop", "true");
    expect(screen.getByTestId("game-pot")).toHaveTextContent("POT5");

    // Immediately press R while hit-stop is active -> buffered input executes cleanly & finishes tutorial into Run 1
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.queryByTestId("tutorial-banner")).not.toBeInTheDocument();
    expect(loadProgress().stats.tutorialCompleted).toBe(true);

    // Replay Tutorial trigger in Guide Modal re-opens Step 1 cleanly
    fireEvent.click(screen.getByRole("button", { name: /How to play/i }));
    fireEvent.click(screen.getByTestId("replay-tutorial-btn"));
    expect(screen.getByTestId("tutorial-banner")).toHaveTextContent(
      /Step 1\/3 · Red Danger Tiles/i,
    );

    // Skip button jumps directly to Run 1
    fireEvent.click(screen.getByTestId("tutorial-skip-btn"));
    expect(screen.queryByTestId("tutorial-banner")).not.toBeInTheDocument();
  }, 15_000);

  it("displays unmistakable HUD labels (Shields, Charge, Ghosts, Next countdown) and post-run Profile prompt after Run 1", async () => {
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const actMove of "UUURDDRRDPULDLUULLDDDDUUUDLUUURDDDDDRUURRUURDDDD".split(
      "",
    ) as Action[]) {
      med = step(med, actMove);
    }
    saveActiveRun(med);

    renderApp();

    expect(screen.getByTestId("hud-shields-label")).toHaveTextContent("Shields");
    expect(screen.getByTestId("hud-charge-label")).toHaveTextContent("Charge");
    expect(screen.getByTestId("hud-ghost-label")).toHaveTextContent(/Ghosts \d+\/\d+/i);
    expect(screen.getByTestId("hud-ghost-countdown")).toHaveTextContent(/Next in \d+t/i);
    expect(screen.getByRole("img", { name: /\d+ turns until next ghost/i })).toBeInTheDocument();

    // Finish Run 1 -> RunSummarySheet opens with Run 1 stats, learned habit, Watch Replay, Play Again, and optional name prompt
    fireEvent.keyDown(window, { key: "ArrowUp" });
    await screen.findByRole("dialog");

    expect(screen.getByTestId("learned-habit-insight")).toHaveTextContent(/Learned habit:/i);
    expect(screen.getByTestId("post-run-profile-prompt")).toBeInTheDocument();

    // Play Again is NOT blocked by profile naming (becomes enabled after 400ms safety arm)
    const playAgainBtn = screen.getByRole("button", { name: /Play Again/i });
    await waitFor(() => expect(playAgainBtn).not.toBeDisabled());

    // Saving handle inside post-run prompt keeps summary visible and saves profile cleanly
    const handleInput = screen.getByLabelText("Profile name");
    fireEvent.change(handleInput, { target: { value: "Nova" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    await waitFor(
      () => {
        expect(screen.getByTestId("post-run-profile-saved")).toHaveTextContent(
          /Saved profile as @Nova/i,
        );
      },
      { timeout: 3500 },
    );
    expect(loadProgress().profile.handle).toBe("Nova");
  }, 15_000);

  it("suppresses floating secret/phase toast banners when RunSummarySheet opens and docks secret notices inside summary", async () => {
    savePreferences({ ...loadPreferences(), showAdvanced: true });
    let med = createGame("golden-flow-medium-r3", "flow", DEFAULT_MUTATORS, "medium");
    for (const actMove of "UUURDDRRDPULDLUULLDDDDUUUDLUUURDDDDDRUURRUURDDD".split("") as Action[]) {
      med = step(med, actMove);
    }
    saveActiveRun(med);

    const { unmount } = renderApp();

    // Trigger 7-tap brand secret toast right before fatal move (toast is active on screen)
    const brand = screen.getByRole("button", { name: "Echo Grid" });
    for (let i = 0; i < 7; i++) {
      fireEvent.click(brand);
    }
    expect(screen.getByRole("status")).toHaveTextContent(/Echoes remember everything/i);

    // Fatal move ends run -> 450ms later RunSummarySheet opens and floating toast is dismissed/hidden
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "ArrowUp" });
    await screen.findByRole("dialog");

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toBeVisible();
    unmount();

    // Also verify RunSummarySheet docks in-run secret banners cleanly below #summary-title
    const deadWithSecret = {
      ...createGame("secret-summary-check", "flow", DEFAULT_MUTATORS, "medium"),
      status: "dead" as const,
      turn: 12,
      score: 180,
      secretsTriggered: ["konami" as const],
    };
    render(
      <RunSummarySheet
        game={deadWithSecret}
        bestForMode={180}
        isNewBest={true}
        newlyUnlocked={["matrix"]}
        isAdvancedUnlocked={true}
        secretNotices={["★ SECRET HARMONY! Unlocked Phosphor Vector theme!"]}
        onRestart={() => {}}
        onWatchReplay={() => {}}
        onShareCard={async () => true}
        onCopyChallenge={async () => true}
        onOpenOnlineHub={() => {}}
        onOpenProfile={() => {}}
        onClose={() => {}}
      />,
    );
    const titleEl = screen.getByRole("heading", { level: 2, name: /180/ });
    const secretBanner = screen.getByTestId("summary-secret-banner");
    expect(secretBanner).toHaveTextContent(/SECRET HARMONY/i);
    expect(
      Boolean(titleEl.compareDocumentPosition(secretBanner) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  }, 15_000);

  it("launches ?rival= deep-link directly onto Rival duel without blocking ProfileSetupModal and keeps Phase 3 CSS before mobile @media", async () => {
    const { createDefaultBrain } = await import("../engine/playerModel");
    vi.mocked(onlineFns.getPlayerByHandle).mockResolvedValueOnce({
      status: "live",
      player: {
        id: "player-maya",
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "Try catching my weaves",
        archetype: "dancer",
        ghostLevel: 6,
        brain: createDefaultBrain(),
        runsCount: 7,
        bestAdaptiveScore: 340,
        bestDailyScore: 210,
        ghostWins: 4,
        ghostLosses: 1,
        rivalWins: 2,
        createdAt: "2026-12-13T00:00:00.000Z",
        updatedAt: "2026-12-13T00:00:00.000Z",
      },
    });

    renderApp(undefined, { initialRivalHandle: "Maya" });
    expect(
      screen.queryByRole("dialog", { name: /Create Your Echo Profile/i }),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/vs @Maya's Ghost/i)).toBeInTheDocument();
    });

    // CSS ordering & danger hatching guardrails (Phase 3 + Phase 4 before mobile @media)
    const css = fs.readFileSync(path.resolve(process.cwd(), "src/styles.css"), "utf8");
    const phase3Idx = css.indexOf("Phase 3 — First Minute Tutorial");
    const phase4Idx = css.indexOf("Phase 4: Chapters, Race Your Echo");
    const media560Idx = css.lastIndexOf("@media (max-width: 560px)");
    const media400Idx = css.lastIndexOf("@media (max-width: 400px)");
    expect(phase3Idx).toBeGreaterThan(-1);
    expect(phase4Idx).toBeGreaterThan(phase3Idx);
    expect(phase4Idx).toBeLessThan(media560Idx);
    expect(media560Idx).toBeLessThan(media400Idx);
    expect(css).toMatch(/\.tile-cell\.danger-lethal[\s\S]*repeating-linear-gradient/);
    expect(css).toMatch(/\.tile-cell\.danger-shield[\s\S]*repeating-linear-gradient/);
    expect(css).toMatch(/\.sigil-choice\s*\{[^}]*position:\s*relative;/);
  }, 15_000);

  it("enforces 1 counted Daily attempt per day, prevents re-submission, and copies a Shareable Daily Result Card", async () => {
    vi.mocked(dailyFns.submitDailyRun).mockClear();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const p0 = loadProgress();
    p0.profile.created = true;
    p0.profile.handle = "DailyAce";
    p0.stats.tutorialCompleted = true;
    saveProgress(p0);

    // Pre-stage Daily attempt #1 one move before death so finishing happens cleanly in UI
    const today = dailySeed();
    let d1 = createGame(today, "daily");
    const script: Action[] = [];
    for (let t = 0; t < 120 && d1.status === "playing"; t++) {
      const nextAct: Action = t % 2 === 0 ? "R" : "L";
      const next = step(d1, nextAct);
      if (next.status !== "playing") {
        script.push(nextAct);
        break;
      }
      d1 = next;
    }
    saveActiveRun(d1);

    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect(screen.queryByTestId("daily-practice-banner")).not.toBeInTheDocument();

    // Execute final lethal move on Attempt #1
    const lastKey = script[0] === "R" ? "ArrowRight" : "ArrowLeft";
    fireEvent.keyDown(window, { key: lastKey });
    await screen.findByRole("dialog");

    expect(screen.getByTestId("summary-daily-counted-tag")).toHaveTextContent(/Counted Attempt/i);
    const shareCardPre = screen.getByTestId("daily-share-card");
    expect(shareCardPre).toHaveTextContent(new RegExp(`Echo Grid Daily ${today}`));
    expect(shareCardPre).toHaveTextContent(/Read \d+\/\d+/);

    fireEvent.click(screen.getByTestId("copy-daily-result-btn"));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(1));
    expect(writeTextMock.mock.calls[0]?.[0]).toContain(`Echo Grid Daily ${today}`);
    expect(screen.getByTestId("copy-daily-result-btn")).toHaveTextContent(/Copied Result!/i);
    await waitFor(() => expect(dailyFns.submitDailyRun).toHaveBeenCalledTimes(1));

    // Open Online Arena Daily tab -> shows Today's Result Card, Copy Result, and Practice button
    const openArenaBtn = await screen.findByRole("button", { name: /open Online Arena/i });
    fireEvent.click(openArenaBtn);
    expect(screen.getByTestId("daily-hub-share-card")).toHaveTextContent(
      new RegExp(`Echo Grid Daily ${today}`),
    );
    fireEvent.click(screen.getByTestId("hub-copy-daily-result-btn"));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: /Practice Today's Grid/i }));

    // Re-entering Daily shows Practice Mode banner & does NOT count a 2nd attempt
    expect(screen.getByTestId("daily-practice-banner")).toHaveTextContent(
      /Daily Attempt Complete · Practice Mode/i,
    );

    const savedScoreAfterFirst = loadProgress().bests.dailyByDate[today] ?? 0;

    // Stage a 2nd Daily completion and verify it is marked Practice (Not Counted) with 0 extra submits
    let d2 = createGame(today, "daily");
    let finalMove: Action = "L";
    for (let t = 0; t < 120 && d2.status === "playing"; t++) {
      const actMove: Action = t % 2 === 0 ? "L" : "R";
      const next = step(d2, actMove);
      if (next.status !== "playing") {
        finalMove = actMove;
        break;
      }
      d2 = next;
    }
    saveActiveRun(d2);
    fireEvent.click(screen.getByRole("button", { name: "Flow" }));
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    fireEvent.keyDown(window, { key: finalMove === "L" ? "ArrowLeft" : "ArrowRight" });
    await screen.findByRole("dialog");

    expect(screen.getByTestId("summary-daily-counted-tag")).toHaveTextContent(/Practice Mode/i);
    expect(dailyFns.submitDailyRun).toHaveBeenCalledTimes(1);
    expect(loadProgress().bests.dailyByDate[today]).toBe(savedScoreAfterFirst);
    expect(loadProgress().dailyAttemptsByDate[today]?.score).toBe(savedScoreAfterFirst);

    // Clicking "Share Card" on Daily Practice includes "· Practice" in the copied card text
    const shareCardBtn = screen.getByRole("button", { name: /Share Card/i });
    await waitFor(() => expect(shareCardBtn).not.toBeDisabled());
    fireEvent.click(shareCardBtn);
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(3));
    expect(writeTextMock.mock.calls[2]?.[0]).toContain(`Echo Grid Daily ${today}`);
    expect(writeTextMock.mock.calls[2]?.[0]).toContain("· Practice");

    const telRuns = loadPlaytestTelemetry().runs.filter((r) => r.mode === "daily");
    expect(telRuns[0]?.dailyCounted).toBe(true);
    expect(telRuns[1]?.dailyCounted).toBe(false);
  }, 15_000);

  it("supports Chapters progression (Ch1 -> Ch2 unlock + persistence) and Race Your Echo UI", async () => {
    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    saveProgress(p0);

    const { unmount } = renderApp();

    // Switch to Chapters -> Ch1 active, Ch2-5 locked
    fireEvent.click(screen.getByRole("button", { name: "Chapters" }));
    expect(screen.getByTestId("chapter-pill-ch1")).not.toBeDisabled();
    expect(screen.getByTestId("chapter-pill-ch2")).toBeDisabled();
    expect(screen.getByTestId("chapter-brief")).toHaveTextContent(/Chapter 1 · The Stalker/i);

    // Clear Ch1 via recorded win and unlock Ch2
    const wonCh1 = {
      ...step(
        createGame("chapter-1-stalker", "chapter", DEFAULT_MUTATORS, "easy", { chapterId: "ch1" }),
        "R",
      ),
      status: "won" as const,
      signalsCollected: 4,
      score: 260,
      turn: 12,
    };
    const afterWin = recordRunProgress(loadProgress(), wonCh1, true);
    expect(afterWin.progress.chapters.completed).toContain("ch1");
    expect(afterWin.progress.chapters.unlocked).toContain("ch2");
    unmount();

    // Remount persists Ch1 completion & unlocks Ch2 pill
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Chapters" }));
    expect(screen.getByTestId("chapter-pill-ch2")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("chapter-pill-ch2"));
    expect(screen.getByTestId("chapter-brief")).toHaveTextContent(/Chapter 2 · The Interceptor/i);

    // Switch to Race Your Echo mode -> displays Echo Race banner, phantom entity & moves trail hazard
    fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    expect(screen.getByTestId("echo-race-banner")).toHaveTextContent(
      /Racing Your Last Run|Seeded Echo Phantom/i,
    );
    expect(screen.getByTestId("echo-phantom-entity")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await waitFor(() => {
      expect(document.querySelectorAll("[data-echo-hazard='true']").length).toBeGreaterThanOrEqual(
        1,
      );
    });
  }, 15_000);

  it("displays goal-based Sigil, Color, and Theme unlocks in Studio and enforces lock status until goals are achieved", async () => {
    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    saveProgress(p0);

    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Studio:/i }));

    // Fresh user: Crown sigil is locked behind Chapter 5 Boss while Diamond/Orbit are unlocked
    const sigilGrid = screen.getByTestId("studio-sigils-grid");
    expect(sigilGrid).toHaveTextContent(/Chapter 5 Boss/i);
    expect(screen.getByRole("button", { name: /Crown/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Orbit/i })).not.toBeDisabled();

    // Select Orbit sigil -> persisted in localStorage
    fireEvent.click(screen.getByRole("button", { name: /Orbit/i }));
    expect(loadProgress().profile.avatarGlyph).toBe("orbit");

    // Verify Ember color is locked behind 100+ Pot goal
    const colorGrid = screen.getByTestId("studio-colors-grid");
    expect(colorGrid).toHaveTextContent(/Bank 100\+ Pot/i);
    expect(screen.getByRole("button", { name: /Ember/i })).toBeDisabled();
  }, 15_000);

  it("renders BoardStage danger icons without duplicated echoPhantom SVG trails", () => {
    // Advance Echo mode until phantom has trailHazards AND at least one danger tile exists
    let echoState = createGame("echo-danger-icon-test", "echo", DEFAULT_MUTATORS, "medium", {
      echoMoves: "LLUURR",
      echoIsFallback: false,
    });
    for (let t = 0; t < 10 && echoState.status === "playing"; t++) {
      const dangers = getDangerMap(echoState);
      const hasDanger = (["U", "D", "L", "R", "P"] as Action[]).some(
        (a) => !dangers[a].blocked && (dangers[a].lethal || dangers[a].shieldHit),
      );
      if (hasDanger && (echoState.echoPhantom?.trailHazards.length ?? 0) > 0) break;
      const safe = (["L", "U", "R", "D", "P"] as Action[]).find(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      if (!safe) break;
      echoState = step(echoState, safe);
    }
    expect(echoState.echoPhantom?.trailHazards.length ?? 0).toBeGreaterThan(0);

    const { container } = render(
      <BoardStage
        game={echoState}
        bumpDir={null}
        bumpSeq={0}
        shaking={false}
        bursts={[]}
        phantomPos={null}
        interactive={true}
        onTileAction={() => {}}
      />,
    );

    const dangerIcons = container.querySelectorAll('[data-testid="tile-danger-icon"]');
    expect(dangerIcons.length).toBeGreaterThan(0);
    for (const icon of dangerIcons) {
      expect(icon.querySelectorAll("path")).toHaveLength(2);
      expect(icon.querySelectorAll("circle")).toHaveLength(1);
      expect(icon.innerHTML).not.toContain("var(--phantom)");
    }

    const ribbonLayer = container.querySelector(".ribbon-layer");
    expect(ribbonLayer?.innerHTML).toContain("var(--phantom)");
  });

  it("shows and uses Chapter 5 Boss HUD Rewind button while preserving the Read-reveal rewind lock", async () => {
    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    p0.chapters.unlocked = ["ch1", "ch2", "ch3", "ch4", "ch5"];
    p0.chapters.completed = ["ch1", "ch2", "ch3", "ch4"];
    saveProgress(p0);

    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Chapters" }));
    fireEvent.click(screen.getByTestId("chapter-pill-ch5"));
    expect(screen.getByTestId("chapter-brief")).toHaveTextContent(/Chapter 5 Boss/i);

    // Ch5 Boss grants initialRewinds: 1 despite difficulty: "hard" -> HUD Rewind button renders
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();

    // Find a safe non-fatal move and verify Rewind becomes enabled and works cleanly
    const bossStart = createGame("chapter-5-boss", "chapter", DEFAULT_MUTATORS, undefined, {
      chapterId: "ch5",
    });
    const d0 = getDangerMap(bossStart);
    const safeAct = (["U", "D", "L", "R", "P"] as Action[]).find(
      (a) => !d0[a].blocked && !d0[a].lethal,
    )!;
    const keyFor: Record<Action, string> = {
      U: "ArrowUp",
      D: "ArrowDown",
      L: "ArrowLeft",
      R: "ArrowRight",
      P: " ",
    };

    fireEvent.keyDown(window, { key: keyFor[safeAct] });
    expect(loadActiveRun("chapter", undefined, "ch5")?.turn).toBe(1);

    const rewindBtn = screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i });
    expect(rewindBtn).not.toBeDisabled();
    fireEvent.click(rewindBtn);

    expect(loadActiveRun("chapter", undefined, "ch5")?.turn).toBe(0);
    expect(screen.getByRole("button", { name: /Rewind one turn \(0 left\)/i })).toBeDisabled();

    // Reset Chapter 5 Boss and advance to a Read reveal -> Rewind must stay locked!
    fireEvent.click(screen.getByRole("button", { name: /Reset/i }));
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();

    let sim = bossStart;
    let resolvedInCh5 = false;
    for (let t = 0; t < 20 && sim.status === "playing"; t++) {
      const dangers = getDangerMap(sim);
      const act = (["U", "R", "D", "L", "P"] as Action[]).find(
        (a) => !dangers[a].blocked && !dangers[a].lethal,
      );
      if (!act) break;
      fireEvent.keyDown(window, { key: keyFor[act] });
      sim = step(sim, act);
      if (sim.readState === "resolved") {
        resolvedInCh5 = true;
        break;
      }
    }
    expect(resolvedInCh5).toBe(true);
    expect(screen.getByTestId("read-status")).toHaveTextContent(/Guessed /i);
    expect(screen.getByTestId("read-tally")).toHaveTextContent(/Read you \d+ of 1/i);
    expect(screen.getByRole("button", { name: /Rewind one turn \(1 left\)/i })).toBeDisabled();
    const turnAfterReveal = sim.turn;
    expect(loadActiveRun("chapter", undefined, "ch5")?.turn).toBe(turnAfterReveal);
    fireEvent.keyDown(window, { key: "z" });
    expect(loadActiveRun("chapter", undefined, "ch5")?.turn).toBe(turnAfterReveal);
    expect(screen.getByTestId("read-status")).toHaveTextContent(/Guessed /i);
  }, 15_000);

  it("blocks persisted locked theme/sigil/color bypasses across hydration and ProfileSetupModal", async () => {
    const base = loadProgress();
    base.stats.tutorialCompleted = true;
    base.unlockedThemes = ["obsidian", "paper"];
    base.unlockedSigils = ["diamond", "orbit"];
    base.unlockedColors = [184, 346];
    base.profile.created = true;
    base.profile.handle = "LockCheck";
    base.profile.avatarGlyph = "crown";
    base.profile.avatarHue = 28;
    saveProgress(base);

    savePreferences({
      ...loadPreferences(),
      theme: "aurora",
    });

    const onSaveProfile = vi.fn().mockResolvedValue({ ok: true });
    const view = renderApp();

    await waitFor(() => {
      expect(document.documentElement.dataset["theme"]).toBe("obsidian");
    });
    expect(loadPreferences().theme).toBe("obsidian");
    expect(loadProgress().profile.avatarGlyph).toBe("diamond");
    expect(loadProgress().profile.avatarHue).toBe(184);
    expect(loadProgress().unlockedSigils).toEqual(["diamond", "orbit"]);
    expect(loadProgress().unlockedColors).toEqual([184, 346]);

    view.unmount();

    // Direct ProfileSetupModal test with locked initialProfile sigil/color must lock & sanitize
    render(
      <ProfileSetupModal
        mode="edit"
        initialProfile={{
          ...base.profile,
          created: false,
          avatarGlyph: "crown",
          avatarHue: 28,
        }}
        unlockedSigils={["diamond", "orbit"]}
        unlockedColors={[184, 346]}
        onSaveProfile={onSaveProfile}
        onRestoreSyncCode={async () => ({ ok: false })}
        onClose={() => {}}
      />,
    );

    const crownBtn = screen.getByRole("button", { name: /Crown \(Locked/i });
    expect(crownBtn).toBeDisabled();
    expect(crownBtn).toHaveClass("locked");
    expect(crownBtn.querySelector(".cosmetic-lock-pill")).not.toBeNull();

    const emberBtn = screen.getByRole("button", { name: /Ember \(Locked/i });
    expect(emberBtn).toBeDisabled();
    expect(emberBtn).toHaveClass("locked");

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));
    await waitFor(() => expect(onSaveProfile).toHaveBeenCalledTimes(1));
    expect(onSaveProfile.mock.calls[0]?.[0]).toMatchObject({
      avatarGlyph: "diamond",
      avatarHue: 184,
    });
  }, 15_000);

  it("suppresses secret theme unlock toast notifications while Advanced/Secrets are gated", () => {
    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    p0.stats.runsPlayed = 0;
    saveProgress(p0);
    savePreferences({
      ...loadPreferences(),
      showAdvanced: false,
      difficulty: "easy",
    });

    const { container } = renderApp();

    for (const key of [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
    ]) {
      fireEvent.keyDown(window, { key });
    }

    const statusToast = screen.queryByRole("status");
    expect(statusToast?.textContent ?? "").not.toMatch(/Phosphor Vector|Eclipse Gold|Secret/i);
    expect(container.querySelector(".fx-float.secret")).toBeNull();
  }, 15_000);

  it("displays Friend Habit summaries, launches Habit Duels from Online Arena and ?rival=&challenge=habit, and handles Sync Code rotation + 429 RATE_LIMITED", async () => {
    const { createDefaultBrain, deriveFriendHabitSummary } = await import("../engine/playerModel");
    const mayaBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 9,
      archetype: "dancer" as const,
      orbitBias: 0.72,
    };
    const expectedHabit = deriveFriendHabitSummary(mayaBrain);

    vi.mocked(onlineFns.getOnlinePlayers).mockResolvedValueOnce({
      status: "live",
      players: [
        {
          id: "player-maya",
          handle: "Maya",
          avatarGlyph: "prism",
          avatarHue: 346,
          bio: "Try catching my weaves",
          archetype: "dancer",
          ghostLevel: 6,
          brain: mayaBrain,
          runsCount: 9,
          bestAdaptiveScore: 340,
          bestDailyScore: 210,
          ghostWins: 4,
          ghostLosses: 1,
          rivalWins: 2,
          createdAt: "2026-12-13T00:00:00.000Z",
          updatedAt: "2026-12-13T00:00:00.000Z",
        },
      ],
    });

    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    p0.profile.created = true;
    p0.profile.onlineSynced = true;
    p0.profile.playerId = "player-self-1";
    p0.profile.handle = "Hero";
    p0.profile.syncCode = "ECHO-7K9M2P";
    saveProgress(p0);

    const view1 = renderApp();
    fireEvent.click(
      screen.getByRole("button", { name: /Online Arena, Rivals, and Daily Leaderboard/i }),
    );
    await waitFor(() => expect(screen.getByText("@Maya")).toBeInTheDocument());
    expect(screen.getByTestId("friend-habit-summary")).toHaveTextContent(expectedHabit);

    // Launch Habit Duel directly from Maya's card
    fireEvent.click(screen.getByTestId("habit-duel-btn-Maya"));
    expect(screen.getByTestId("hud-habit-duel-badge")).toHaveTextContent("HABIT DUEL");
    expect(screen.getByTestId("rival-bar-habit")).toHaveTextContent(expectedHabit);

    // Open own profile -> sees legacy sync code upgrade button -> rotating upgrades to 16-char code
    fireEvent.click(screen.getByRole("button", { name: /Open @Hero's profile/i }));
    expect(screen.getByTestId("legacy-sync-badge")).toBeInTheDocument();
    const rotateBtn = screen.getByTestId("rotate-sync-code-btn");
    expect(rotateBtn).toHaveTextContent(/Upgrade Legacy Code/i);
    fireEvent.click(rotateBtn);
    await waitFor(() => {
      expect(screen.getByTestId("sync-code-display").textContent).toMatch(
        /^ECHO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/,
      );
    });
    expect(onlineFns.saveOnlineProfile).toHaveBeenCalled();
    view1.unmount();

    // Verify ?rival=Maya&challenge=habit deep-link looks up server profile & starts Habit Duel
    vi.mocked(onlineFns.getPlayerByHandle).mockResolvedValueOnce({
      status: "live",
      player: {
        id: "player-maya",
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "Try catching my weaves",
        archetype: "dancer",
        ghostLevel: 6,
        brain: mayaBrain,
        runsCount: 9,
        bestAdaptiveScore: 340,
        bestDailyScore: 210,
        ghostWins: 4,
        ghostLosses: 1,
        rivalWins: 2,
        createdAt: "2026-12-13T00:00:00.000Z",
        updatedAt: "2026-12-13T00:00:00.000Z",
      },
    });
    const view2 = renderApp(undefined, {
      initialRivalHandle: "Maya",
      initialChallengeMode: "habit",
    });
    await waitFor(() => {
      expect(screen.getByTestId("hud-habit-duel-badge")).toHaveTextContent("HABIT DUEL");
    });
    view2.unmount();

    // Verify ProfileSetupModal Restore surfaces 429 RATE_LIMITED cleanly
    render(
      <ProfileSetupModal
        mode="onboarding"
        initialProfile={loadProgress().profile}
        onSaveProfile={async () => ({ ok: true })}
        onRestoreSyncCode={async () => ({
          ok: false,
          code: "RATE_LIMITED",
          error: "Too many sync restore attempts. Please wait 15 minutes and try again.",
        })}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /Restore Device/i }));
    fireEvent.change(screen.getByLabelText(/SYNC CODE/i), {
      target: { value: "ECHO-ABCD-EFGH-JKLM-NPQR" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Restore My Profile/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/wait 15 minutes/i);
    });
  }, 15_000);

  it("preserves original Sync Code and rejects invalidation claims when rotating offline, while permitting honest local-only rotation when unconfigured", async () => {
    const originalCode = "ECHO-ABCD-EFGH-JKLM-NPQR";
    const p0 = loadProgress();
    p0.stats.tutorialCompleted = true;
    p0.profile.created = true;
    p0.profile.onlineSynced = true;
    p0.profile.playerId = "player-self-1";
    p0.profile.handle = "Hero";
    p0.profile.syncCode = originalCode;
    saveProgress(p0);

    vi.mocked(onlineFns.saveOnlineProfile).mockResolvedValueOnce({
      ok: false,
      status: "offline",
      error: "Network error",
    });

    const view1 = renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Open @Hero's profile/i }));
    fireEvent.click(screen.getByTestId("rotate-sync-code-btn"));

    await waitFor(() => {
      expect(
        screen
          .getAllByRole("status")
          .some((el) => /Offline: couldn't reach server/i.test(el.textContent ?? "")),
      ).toBe(true);
    });

    expect(
      screen
        .getAllByRole("status")
        .some((el) => /invalidated|no longer valid|Upgraded/i.test(el.textContent ?? "")),
    ).toBe(false);
    expect(loadProgress().profile.syncCode).toBe(originalCode);
    expect(loadProgress().profile.onlineSynced).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Reveal sync code/i }));
    expect(screen.getByTestId("sync-code-display")).toHaveTextContent(originalCode);
    view1.unmount();

    // Unconfigured local-only profile rotates locally with honest wording
    localStorage.clear();
    const localOnly = loadProgress();
    localOnly.stats.tutorialCompleted = true;
    localOnly.profile.created = true;
    localOnly.profile.onlineSynced = false;
    localOnly.profile.playerId = null;
    localOnly.profile.handle = "LocalHero";
    localOnly.profile.syncCode = originalCode;
    saveProgress(localOnly);

    const saveMock = vi.mocked(onlineFns.saveOnlineProfile);
    const prevSaveImpl = saveMock.getMockImplementation();
    try {
      vi.stubEnv("VITE_SUPABASE_URL", "");
      vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
      vi.stubEnv("SUPABASE_URL", "");
      vi.stubEnv("SUPABASE_ANON_KEY", "");
      saveMock.mockImplementation(async () => ({
        ok: false,
        status: "unconfigured",
        error: "Supabase not connected.",
      }));

      const view2 = renderApp();
      fireEvent.click(screen.getByRole("button", { name: /Open @LocalHero's profile/i }));
      fireEvent.click(screen.getByTestId("rotate-sync-code-btn"));

      await waitFor(() => {
        expect(
          screen
            .getAllByRole("status")
            .some((el) => /Local Sync Code rotated \(offline mode\)\./i.test(el.textContent ?? "")),
        ).toBe(true);
      });
      expect(loadProgress().profile.syncCode).not.toBe(originalCode);
      expect(
        screen
          .getAllByRole("status")
          .some((el) => /invalidated|no longer valid/i.test(el.textContent ?? "")),
      ).toBe(false);
      view2.unmount();
    } finally {
      vi.unstubAllEnvs();
      if (prevSaveImpl) {
        saveMock.mockImplementation(prevSaveImpl);
      }
    }
  }, 15_000);
});
