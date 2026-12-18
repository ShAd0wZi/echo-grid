import { Brain, Play, Shield, Sparkles, Swords, Waves, X } from "lucide-react";

type GuideModalProps = {
  onClose: () => void;
  onReplayTutorial?: () => void;
  isAdvancedUnlocked?: boolean;
};

export function GuideModal({
  onClose,
  onReplayTutorial,
  isAdvancedUnlocked = false,
}: GuideModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <h2 id="guide-title" className="sheet-title">
              How Echo Grid Works
            </h2>
            <p className="sheet-subtitle">No timer. Pure mind-games. Ghosts that learn you.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close guide" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="option-list">
          <div className="option-row">
            <Waves size={20} color="var(--player)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Move or Pulse</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Swipe anywhere, tap an adjacent tile, or use Arrow / WASD keys.{" "}
                <strong style={{ color: "var(--fg)" }}>Tap your piece (or Space)</strong> to Pulse
                in place and make Hunter Ghosts overshoot your lane.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Brain size={20} color="var(--echo)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                Ghosts That Read You (&ldquo;The Read&rdquo;)
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Every few turns, the <strong style={{ color: "var(--fg)" }}>Predictor</strong> warns
                1 turn ahead and secretly commits a guess at your next move before you step. A right
                guess costs 1 shield or empties your Near-Miss Pot; outsmarting it pays a bonus! All
                other ghost moves stay visible:{" "}
                <strong style={{ color: "var(--fg)" }}>Stalkers</strong> cut your loop,{" "}
                <strong style={{ color: "var(--fg)" }}>Interceptors</strong> guard signals &amp;
                surge 2 tiles, and <strong style={{ color: "var(--fg)" }}>Herders</strong> pinch
                your escape exits.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Swords size={20} color="var(--prism)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                Challenge Any Friend&apos;s Playstyle
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Every run trains your online{" "}
                <strong style={{ color: "var(--fg)" }}>Ghost Brain</strong>. Open{" "}
                <strong style={{ color: "var(--fg)" }}>Online Arena</strong> or share your invite
                link so friends on iOS &amp; Android can challenge a Ghost Squad modeled after your
                real habits.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Sparkles size={20} color="var(--signal)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Flow, Near-Miss Pot &amp; Prisms</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Grab signals in par to climb{" "}
                <strong style={{ color: "var(--fg)" }}>×2–×8 Flow</strong> (×5 Overdrive adds +50%
                score). Graze close past ghosts to charge shields and build your{" "}
                <strong style={{ color: "var(--fg)" }}>Near-Miss Pot</strong> — grab any gem to bank
                it before taking a hit wipes the pot! Golden{" "}
                <strong style={{ color: "var(--fg)" }}>Prisms</strong> dissolve a hunter and chip
                monoliths.
              </div>
            </div>
          </div>

          {isAdvancedUnlocked && (
            <div className="option-row">
              <Shield size={20} color="var(--muted)" style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Hidden Secrets</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                  Five Easter eggs still hide inside the grid — experiment with stillness, corners,
                  close grazes, and classic sequences to unlock secret themes.
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="cta-grid">
          {onReplayTutorial && (
            <button
              type="button"
              className="secondary-cta"
              data-testid="replay-tutorial-btn"
              onClick={() => {
                onClose();
                onReplayTutorial();
              }}
            >
              <Play size={15} />
              Replay Tutorial
            </button>
          )}
          <button
            type="button"
            className="primary-cta"
            style={onReplayTutorial ? undefined : { gridColumn: "1 / -1" }}
            onClick={onClose}
          >
            Back to Board
          </button>
        </div>
      </section>
    </div>
  );
}
