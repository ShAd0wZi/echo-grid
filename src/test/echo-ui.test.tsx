import fs from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EchoGrid } from "../components/EchoGrid";
import { RunSummarySheet } from "../components/RunSummarySheet";
import { createGame, DEFAULT_MUTATORS, step, type Action } from "../engine/echoGrid";
import { loadPlaytestTelemetry, loadProgress, saveActiveRun } from "../engine/storage";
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

function renderApp(gcTime?: number, props?: { initialRivalHandle?: string }) {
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
    expect(screen.getByText(/LEARNED PLAYSTYLE DNA/i)).toBeInTheDocument();
    expect(screen.getByText(/6×6 HABIT HEATMAP/i)).toBeInTheDocument();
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

  it("unlocks the hidden Phosphor Vector theme via Konami sequence and 7-tap brand emblem secret", async () => {
    renderApp();
    await skipTutorialIfActive();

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

    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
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

  it("displays the live Near-Miss Pot beside the score, Rules v3 fresh leaderboard notice, and Playtest Telemetry controls", async () => {
    renderApp();
    await skipTutorialIfActive();

    const potBadge = screen.getByTestId("game-pot");
    expect(potBadge).toHaveTextContent("POT0");

    // Open Online Arena -> Global & Daily show fresh Rules v3 notice
    fireEvent.click(
      screen.getByRole("button", { name: /Online Arena, Rivals, and Daily Leaderboard/i }),
    );
    fireEvent.click(screen.getByRole("tab", { name: /Global/i }));
    expect(screen.getByTestId("rules-version-banner")).toHaveTextContent(
      /Rules v3 Fresh Rankings/i,
    );

    fireEvent.click(screen.getByRole("tab", { name: /Daily #/i }));
    expect(screen.getByTestId("daily-rules-version-banner")).toHaveTextContent(
      /Rules v3 Fresh Rankings/i,
    );
    fireEvent.click(screen.getByRole("button", { name: /Close Online Arena/i }));

    // Trigger Reset click -> increments replayClicks in Playtest Telemetry
    fireEvent.click(screen.getByRole("button", { name: /Reset/i }));

    // Open Studio -> Playtest Telemetry panel shows 1 replay click and Copy/Export/Clear actions
    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
    const telemetryPanel = screen.getByTestId("playtest-telemetry-panel");
    expect(telemetryPanel).toHaveTextContent(/PLAYTEST TELEMETRY · r3/i);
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

    await waitFor(() => {
      expect(screen.getByTestId("post-run-profile-saved")).toHaveTextContent(
        /Saved profile as @Nova/i,
      );
    });
    expect(loadProgress().profile.handle).toBe("Nova");
  }, 15_000);

  it("suppresses floating secret/phase toast banners when RunSummarySheet opens and docks secret notices inside summary", async () => {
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

    // CSS ordering & danger hatching guardrails
    const css = fs.readFileSync(path.resolve(process.cwd(), "src/styles.css"), "utf8");
    const phase3Idx = css.indexOf("Phase 3 — First Minute Tutorial");
    const media560Idx = css.lastIndexOf("@media (max-width: 560px)");
    const media400Idx = css.lastIndexOf("@media (max-width: 400px)");
    expect(phase3Idx).toBeGreaterThan(-1);
    expect(phase3Idx).toBeLessThan(media560Idx);
    expect(media560Idx).toBeLessThan(media400Idx);
    expect(css).toMatch(/\.tile-cell\.danger-lethal[\s\S]*repeating-linear-gradient/);
    expect(css).toMatch(/\.tile-cell\.danger-shield[\s\S]*repeating-linear-gradient/);
  }, 15_000);
});
