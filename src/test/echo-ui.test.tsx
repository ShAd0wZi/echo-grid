import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EchoGrid } from "../components/EchoGrid";

vi.mock("../functions/daily", () => ({
  getDailyLeaderboard: vi.fn().mockResolvedValue({
    seed: "2026-12-13",
    source: "memory",
    totalRuns: 3,
    topRuns: [
      {
        id: "bench-aria:2026-12-13",
        seed: "2026-12-13",
        handle: "Aria",
        score: 210,
        signals: 9,
        turns: 44,
        peakFlow: 4,
        moves: "URDLPURDL",
        isBenchmark: true,
        createdAt: "2026-12-13T00:01:00.000Z",
      },
    ],
  }),
  submitDailyRun: vi.fn().mockResolvedValue({
    accepted: true,
    verifiedScore: 20,
    verifiedSignals: 1,
    verifiedTurns: 4,
    rank: 1,
    totalRuns: 4,
    percentile: 100,
    leaderboard: { seed: "2026-12-13", source: "memory", totalRuns: 4, topRuns: [] },
  }),
}));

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

describe("EchoGrid 2.0 UI", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("opens directly onto a live playable board, advances moves/Pulse, and rewinds cleanly", () => {
    renderApp();

    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getByTestId("game-score")).toHaveTextContent("0");

    // Pressing Space executes a Pulse turn immediately (zero title-screen wall)
    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /Rewind one turn/i })).not.toBeDisabled();

    // Rewind restores previous turn and decrements rewind badge
    fireEvent.click(screen.getByRole("button", { name: /Rewind one turn/i }));
    expect(screen.getByRole("button", { name: /Rewind one turn \(2 left\)/i })).toBeInTheDocument();
  });

  it("switches themes and launches a custom 7x7 Lab grid from Studio", () => {
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
    expect(screen.getByRole("dialog", { name: /Studio/i })).toBeInTheDocument();

    // Switch to Paper & Ink light editorial theme
    fireEvent.click(screen.getByRole("button", { name: /Paper & Ink/i }));
    expect(document.documentElement.dataset["theme"]).toBe("paper");

    // Switch to Lab tab, select 7x7 + Wrap Grid, and launch
    fireEvent.click(screen.getByRole("tab", { name: /Lab/i }));
    fireEvent.click(screen.getByRole("button", { name: /7 × 7/i }));
    fireEvent.click(screen.getByRole("switch", { name: /Toggle wrap grid/i }));
    fireEvent.click(screen.getByRole("button", { name: /Play Custom Grid/i }));

    expect(screen.getByRole("grid")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("7 by 7"),
    );
  });

  it("loads the verified Daily board and launches Replay Theater from a leaderboard entry", async () => {
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: /Daily board and streaks/i }));
    expect(screen.getByRole("dialog", { name: /Daily #/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Aria")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Watch Aria's replay/i }));
    expect(screen.getByRole("region", { name: /Replay theater/i })).toBeInTheDocument();
  });
});
