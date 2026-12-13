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

describe("EchoGrid 2.1 UI", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("opens on Medium by default, switches Easy/Medium/Hard, and rewinds cleanly", () => {
    renderApp();

    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");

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

  it("unlocks the hidden Phosphor Vector theme via Konami sequence and shows it in Studio", () => {
    renderApp();

    // Switch to Easy so 8 moves don't hit an echo spawn on turn 7/8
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

    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
    const matrixBtn = screen.getByRole("button", { name: /Phosphor Vector/i });
    expect(matrixBtn).not.toBeDisabled();
    fireEvent.click(matrixBtn);
    expect(document.documentElement.dataset["theme"]).toBe("matrix");
  });

  it("triggers the 7-tap brand logo Easter egg and reveals the Secrets tracker in Studio", () => {
    renderApp();

    const brand = screen.getByRole("button", { name: "Echo Grid" });
    for (let i = 0; i < 7; i++) {
      fireEvent.click(brand);
    }

    expect(screen.getByRole("status")).toHaveTextContent(/Echoes remember everything/i);

    fireEvent.click(screen.getByRole("button", { name: /Studio: themes/i }));
    expect(screen.getByText(/Hidden Secrets: 1 \/ 5/i)).toBeInTheDocument();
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
