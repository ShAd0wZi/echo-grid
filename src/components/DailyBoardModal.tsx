import { CalendarDays, Film, Flame, Ghost, Trophy, X } from "lucide-react";
import { dailyNumber } from "../engine/echoGrid";
import type { DailyEntry, DailyLeaderboardResponse } from "../functions/daily";

type DailyBoardModalProps = {
  seed: string;
  streakCurrent: number;
  streakBest: number;
  streakHistory: string[];
  myBest: number;
  leaderboard: DailyLeaderboardResponse | undefined;
  loading: boolean;
  onWatchEntry: (entry: DailyEntry) => void;
  onRaceEntry: (entry: DailyEntry) => void;
  onPlayDaily: () => void;
  onClose: () => void;
};

function lastSevenUtcDates(today: string): string[] {
  const base = Date.parse(`${today}T12:00:00Z`);
  if (!Number.isFinite(base)) return [today];
  const dates: string[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    dates.push(new Date(base - offset * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}

export function DailyBoardModal({
  seed,
  streakCurrent,
  streakBest,
  streakHistory,
  myBest,
  leaderboard,
  loading,
  onWatchEntry,
  onRaceEntry,
  onPlayDaily,
  onClose,
}: DailyBoardModalProps) {
  const days = lastSevenUtcDates(seed);
  const doneSet = new Set(streakHistory);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-board-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <h2 id="daily-board-title" className="sheet-title">
              Daily #{dailyNumber(seed)}
            </h2>
            <p className="sheet-subtitle">{seed} UTC · Same signal stream for everyone</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Daily Board"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {/* Cozy Streak Calendar */}
        <div
          style={{
            padding: 14,
            borderRadius: 14,
            background: "var(--surface)",
            border: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Flame size={16} color="var(--prism)" />
              {streakCurrent}-day streak{" "}
              <span style={{ color: "var(--muted)", fontWeight: 500 }}>(best {streakBest})</span>
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                color: "var(--player)",
              }}
            >
              Today: {myBest} pts
            </span>
          </div>

          <div className="streak-dots">
            {days.map((dateStr) => {
              const done = doneSet.has(dateStr);
              const label = dateStr.slice(8, 10);
              return (
                <div key={dateStr} className={`streak-day ${done ? "done" : ""}`}>
                  {label}
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)" }}>
            Cozy Grace: missing 1 day never breaks your streak.
          </div>
        </div>

        {/* Verified Daily Leaderboard */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--muted)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Trophy size={14} color="var(--player)" />
              VERIFIED TOP RUNS
            </span>
            <span>
              {leaderboard
                ? `${leaderboard.totalRuns} runs · ${leaderboard.source === "supabase" ? "Global" : "Verified"}`
                : loading
                  ? "Loading..."
                  : "Offline"}
            </span>
          </div>

          {leaderboard && leaderboard.topRuns.length > 0 ? (
            leaderboard.topRuns.slice(0, 6).map((entry, idx) => (
              <div key={entry.id} className={`lb-row ${entry.isCurrentUser ? "mine" : ""}`}>
                <span className="lb-rank">#{idx + 1}</span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entry.handle}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    {entry.signals} sig · ×{entry.peakFlow} · {entry.turns}t
                  </div>
                </div>
                <span className="lb-score">{entry.score}</span>
                <div style={{ display: "inline-flex", gap: 4 }}>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    title="Watch verified replay"
                    aria-label={`Watch ${entry.handle}'s replay`}
                    onClick={() => {
                      onWatchEntry(entry);
                      onClose();
                    }}
                  >
                    <Film size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-pill-btn"
                    title="Race this ghost"
                    aria-label={`Race ${entry.handle}'s ghost`}
                    onClick={() => {
                      onRaceEntry(entry);
                      onClose();
                    }}
                  >
                    <Ghost size={13} />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "var(--surface)",
                border: "1px solid var(--line)",
                textAlign: "center",
                fontSize: 13,
                color: "var(--muted)",
              }}
            >
              {loading ? "Checking verified runs..." : "Finish a Daily run to claim today's board."}
            </div>
          )}
        </div>

        <button
          type="button"
          className="primary-cta"
          onClick={() => {
            onPlayDaily();
            onClose();
          }}
        >
          <CalendarDays size={16} />
          Play Today&apos;s Grid
        </button>
      </section>
    </div>
  );
}
