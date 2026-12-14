import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EchoGrid } from "../components/EchoGrid";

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

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <EchoGrid />
    </QueryClientProvider>,
  );
}

async function skipOnboarding() {
  const skipBtn = await screen.findByRole("button", { name: /Skip for now/i });
  fireEvent.click(skipBtn);
}

describe("EchoGrid v2 — Profile Onboarding, Adaptive Hunter UI & Online Rivals", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows first-launch Profile Creator, registers player handle, and opens Profile Brain viewer", async () => {
    renderApp();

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
  });

  it("opens on Medium with no separate Adaptive mode or meter, switches Easy/Medium/Hard, and rewinds cleanly", async () => {
    renderApp();
    await skipOnboarding();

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
  });

  it("unlocks the hidden Phosphor Vector theme via Konami sequence and 7-tap brand emblem secret", async () => {
    renderApp();
    await skipOnboarding();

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
  });

  it("loads real Online Arena rivals and launches a live Rival Ghost Challenge against a friend", async () => {
    renderApp();
    await skipOnboarding();

    fireEvent.click(
      screen.getByRole("button", { name: /Online Arena, Rivals, and Daily Leaderboard/i }),
    );
    expect(screen.getByRole("dialog", { name: /Online Arena/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("@Maya")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Challenge Maya's Ghost/i }));
    expect(screen.getByText(/vs @Maya's Ghost/i)).toBeInTheDocument();
  });
});
