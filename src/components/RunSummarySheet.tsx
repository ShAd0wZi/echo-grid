import { useEffect, useState } from "react";
import {
  Brain,
  Check,
  Film,
  Link2,
  RotateCcw,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  X,
} from "lucide-react";
import { DIFFICULTY_CONFIGS, phaseName, type GameState } from "../engine/echoGrid";
import { deriveLearnedHabitInsight, type RunInsight } from "../engine/playerModel";
import { THEMES, type ThemeId } from "../engine/storage";

type RunSummarySheetProps = {
  game: GameState;
  bestForMode: number;
  isNewBest: boolean;
  newlyUnlocked: ThemeId[];
  secretNotices?: string[];
  insight?: RunInsight | null;
  dailyPercentile?: number;
  dailyRank?: number;
  dailyTotal?: number;
  showProfilePrompt?: boolean;
  savedProfileHandle?: string | null;
  onQuickSaveHandle?: (handle: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenFullProfileSetup?: () => void;
  onSkipProfilePrompt?: () => void;
  onRestart: () => void;
  onWatchReplay: () => void;
  onShareCard: () => Promise<boolean>;
  onCopyChallenge: () => Promise<boolean>;
  onOpenOnlineHub: () => void;
  onOpenProfile: () => void;
  onClose: () => void;
};

export function RunSummarySheet({
  game,
  bestForMode,
  isNewBest,
  newlyUnlocked,
  secretNotices = [],
  insight,
  dailyPercentile,
  dailyRank,
  dailyTotal,
  showProfilePrompt = false,
  savedProfileHandle = null,
  onQuickSaveHandle,
  onOpenFullProfileSetup,
  onSkipProfilePrompt,
  onRestart,
  onWatchReplay,
  onShareCard,
  onCopyChallenge,
  onOpenOnlineHub,
  onOpenProfile,
  onClose,
}: RunSummarySheetProps) {
  const [armed, setArmed] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [handleInput, setHandleInput] = useState("");
  const [savingHandle, setSavingHandle] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setArmed(true), 400);
    return () => window.clearTimeout(id);
  }, []);

  const unlockedNames = newlyUnlocked
    .map((id) => THEMES.find((t) => t.id === id)?.name)
    .filter(Boolean);

  const isRival = game.mode === "rival" && Boolean(game.rival);
  const learnedHabit =
    insight?.learnedHabit || (game.turn >= 1 ? deriveLearnedHabitInsight(game.liveLearner) : null);

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (armed) onClose();
      }}
    >
      <section
        className="sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                color:
                  isRival && game.rivalCracked
                    ? "var(--signal)"
                    : isNewBest
                      ? "var(--signal)"
                      : "var(--echo)",
                textTransform: "uppercase",
              }}
            >
              {isRival && game.rival
                ? game.rivalCracked
                  ? `Cracked @${game.rival.handle}'s Ghost!`
                  : `Stopped by @${game.rival.handle}'s Ghost`
                : isNewBest
                  ? "New Personal Best"
                  : game.fatalSwap
                    ? "Echo Swap Collision"
                    : "Run Complete"}{" "}
              · {DIFFICULTY_CONFIGS[game.difficulty].label} · {phaseName(game.phase)}
            </div>
            <h2 id="summary-title" className="sheet-title" style={{ marginTop: 2 }}>
              {game.score.toLocaleString()}{" "}
              <span style={{ fontSize: 15, fontWeight: 500, color: "var(--muted)" }}>pts</span>
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Inspect final board"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {/* Rival Duel Verdict Banner */}
        {isRival && game.rival && (
          <div className={`rival-verdict-card ${game.rivalCracked ? "won" : "lost"}`}>
            <Swords
              size={18}
              color={game.rivalCracked ? "var(--signal)" : "var(--echo)"}
              style={{ flexShrink: 0 }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>
                {game.rivalCracked
                  ? `Victory! Beat @${game.rival.handle}'s ${game.rival.targetScore} pt target`
                  : `${Math.max(0, game.rival.targetScore - game.score)} pts short of @${game.rival.handle}'s ${game.rival.targetScore} pt target`}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                {game.rivalCracked
                  ? "Match verified & recorded on the online Rival feed."
                  : `@${game.rival.handle}'s Ghost earned a defense win — rematch to adapt!`}
              </div>
            </div>
          </div>
        )}

        {/* Adaptive Brain Insight Card + Post-Run Learned Habit */}
        {(insight || learnedHabit) && (
          <button type="button" className="insight-card" onClick={onOpenProfile}>
            <Brain size={17} color="var(--player)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ textAlign: "left", flex: 1 }}>
              {learnedHabit && (
                <div className="learned-habit-line" data-testid="learned-habit-insight">
                  <span>Learned habit:</span> {learnedHabit}
                </div>
              )}
              {insight && (
                <>
                  <div className="insight-head-row">
                    <strong>{insight.headline}</strong>
                    <span className="insight-tag">{insight.focusTag}</span>
                  </div>
                  <div className="insight-detail">{insight.detail}</div>
                </>
              )}
            </div>
          </button>
        )}

        {unlockedNames.length > 0 && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 12,
              background: "color-mix(in oklab, var(--prism) 14%, var(--surface))",
              border: "1px solid color-mix(in oklab, var(--prism) 48%, var(--line))",
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <Sparkles size={16} color="var(--prism)" />
            Unlocked theme: {unlockedNames.join(", ")}
          </div>
        )}

        {(game.secretsTriggered.length > 0 || secretNotices.length > 0) && (
          <div className="summary-secret-banner" data-testid="summary-secret-banner">
            {secretNotices.length > 0 ? (
              secretNotices.map((msg, idx) => <div key={idx}>{msg}</div>)
            ) : (
              <div>
                ★ {game.secretsTriggered.length} secret
                {game.secretsTriggered.length === 1 ? "" : "s"} triggered this run
              </div>
            )}
          </div>
        )}

        {game.mode === "daily" && dailyPercentile !== undefined && (
          <button
            type="button"
            className="option-row selected"
            onClick={onOpenOnlineHub}
            style={{ cursor: "pointer" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Trophy size={18} color="var(--player)" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  Better than {dailyPercentile}% today
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Rank #{dailyRank} of {dailyTotal} verified runs — open Online Arena
                </div>
              </div>
            </div>
          </button>
        )}

        <div className="stat-grid">
          <div className="stat-box">
            <strong>{game.signalsCollected}</strong>
            <span>Signals</span>
          </div>
          <div className="stat-box">
            <strong>×{game.peakFlow}</strong>
            <span>Peak Flow</span>
          </div>
          <div className="stat-box">
            <strong>{game.turn}</strong>
            <span>Turns</span>
          </div>
          <div className="stat-box">
            <strong>{game.grazes}</strong>
            <span>Grazes</span>
          </div>
          <div className="stat-box">
            <strong>{game.echoesCleared}</strong>
            <span>Cleared</span>
          </div>
          <div className="stat-box">
            <strong>{bestForMode}</strong>
            <span>Best</span>
          </div>
        </div>

        <div className="pot-summary-strip" aria-label="Near-Miss Pot & Read summary">
          <div className="pot-summary-item banked">
            <span>Pot Banked</span>
            <strong>+{game.totalPotBanked}</strong>
          </div>
          <div className="pot-summary-item peak">
            <span>Max Pot</span>
            <strong>{game.maxPot}</strong>
          </div>
          <div className="pot-summary-item lost">
            <span>Pot Lost</span>
            <strong>-{game.totalPotLost}</strong>
          </div>
          {game.hunterActive && (
            <div className="pot-summary-item read" data-testid="summary-read-tally">
              <span>Reads</span>
              <strong>
                {game.readHits}/{game.readAttempts}
              </strong>
            </div>
          )}
        </div>

        {savedProfileHandle && (
          <div className="post-run-profile-saved" data-testid="post-run-profile-saved">
            <Check size={15} color="var(--signal)" />
            <span>
              Saved profile as <strong>@{savedProfileHandle}</strong> — your Ghost is ready for Run
              2!
            </span>
          </div>
        )}

        {showProfilePrompt && onQuickSaveHandle && !savedProfileHandle && (
          <div className="post-run-profile-card" data-testid="post-run-profile-prompt">
            <div className="post-run-profile-head">
              <div className="post-run-profile-title">
                <UserPlus size={15} color="var(--player)" />
                <span>Name your Ghost (optional)</span>
              </div>
              {onSkipProfilePrompt && (
                <button
                  type="button"
                  className="ghost-link-btn"
                  style={{ padding: "2px 6px", fontSize: 11.5 }}
                  onClick={onSkipProfilePrompt}
                >
                  Not now
                </button>
              )}
            </div>
            <p className="post-run-profile-sub">
              Save your Run 1 Ghost Brain &amp; score, or hit Play Again immediately.
            </p>
            <form
              className="post-run-profile-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const cleaned = handleInput.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14);
                if (cleaned.length < 2) {
                  setHandleError("Pick a handle with at least 2 letters or numbers.");
                  return;
                }
                setSavingHandle(true);
                setHandleError(null);
                try {
                  const res = await onQuickSaveHandle(cleaned);
                  if (!res.ok) {
                    setHandleError(res.error ?? "Could not save handle.");
                  }
                } finally {
                  setSavingHandle(false);
                }
              }}
            >
              <div className="handle-input-row" style={{ flex: 1, minWidth: 0 }}>
                <span className="handle-at-prefix">@</span>
                <input
                  type="text"
                  aria-label="Profile name"
                  placeholder="Pick a handle"
                  maxLength={14}
                  className="handle-input with-prefix"
                  value={handleInput}
                  onChange={(e) => {
                    setHandleError(null);
                    setHandleInput(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14));
                  }}
                />
              </div>
              <button
                type="submit"
                className="mini-pill-btn accent"
                disabled={savingHandle || handleInput.trim().length < 2}
              >
                {savingHandle ? "Saving…" : "Save"}
              </button>
            </form>
            {handleError && (
              <div className="form-error-banner" role="alert" style={{ padding: "6px 10px" }}>
                {handleError}
              </div>
            )}
            {onOpenFullProfileSetup && (
              <button
                type="button"
                className="ghost-link-btn"
                style={{ alignSelf: "flex-start", padding: "2px 0", fontSize: 11.5 }}
                onClick={onOpenFullProfileSetup}
              >
                Customize sigil &amp; color or restore Sync Code →
              </button>
            )}
          </div>
        )}

        <button type="button" className="primary-cta" disabled={!armed} onClick={onRestart}>
          <RotateCcw size={16} />
          {isRival && game.rival ? `Rematch @${game.rival.handle}'s Ghost` : "Play Again"}
        </button>

        <div className="cta-grid">
          <button
            type="button"
            className="secondary-cta"
            disabled={!armed || game.turn === 0}
            onClick={onWatchReplay}
          >
            <Film size={15} />
            Watch Replay
          </button>
          <button
            type="button"
            className="secondary-cta"
            disabled={!armed}
            onClick={async () => {
              const ok = await onShareCard();
              if (ok) {
                setCopiedCard(true);
                window.setTimeout(() => setCopiedCard(false), 1800);
              }
            }}
          >
            {copiedCard ? <Check size={15} /> : <Share2 size={15} />}
            {copiedCard ? "Copied Card" : "Share Card"}
          </button>
        </div>

        <button
          type="button"
          className="secondary-cta"
          disabled={!armed || game.turn === 0}
          onClick={async () => {
            const ok = await onCopyChallenge();
            if (ok) {
              setCopiedLink(true);
              window.setTimeout(() => setCopiedLink(false), 1800);
            }
          }}
        >
          {copiedLink ? <Check size={15} /> : <Link2 size={15} />}
          {copiedLink ? "Challenge Link Copied!" : "Copy Ghost Challenge Link"}
        </button>
      </section>
    </div>
  );
}
