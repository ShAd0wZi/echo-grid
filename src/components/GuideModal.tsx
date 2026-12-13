import { Flame, Shield, Sparkles, Waves, X } from "lucide-react";

type GuideModalProps = {
  onClose: () => void;
};

export function GuideModal({ onClose }: GuideModalProps) {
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
              How Echo Works
            </h2>
            <p className="sheet-subtitle">No timer. Pure rhythm. Escalating twists.</p>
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
                in place and let echoes glide past.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Sparkles size={20} color="var(--prism)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Flow, Overdrive &amp; Prisms</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Collect signals within par to climb{" "}
                <strong style={{ color: "var(--fg)" }}>Flow (×2–×8)</strong>—reaching{" "}
                <strong style={{ color: "var(--fg)" }}>×5 Overdrive</strong> boosts score by +50%.
                Weave past echoes to Graze and recharge shields. Golden{" "}
                <strong style={{ color: "var(--fg)" }}>Prisms</strong> dissolve echoes and chip
                monoliths.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Flame size={20} color="var(--echo)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Escalating Twists &amp; Tiers</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Pick <strong style={{ color: "var(--fg)" }}>Easy, Medium, or Hard</strong>. As waves
                escalate, watch for{" "}
                <strong style={{ color: "var(--fg)" }}>violet Inverse echoes</strong> (replaying
                backwards), <strong style={{ color: "var(--fg)" }}>amber Swift echoes</strong>{" "}
                (pulsing before a 2-step surge), and{" "}
                <strong style={{ color: "var(--fg)" }}>Shifting Monoliths</strong> that reshape your
                route.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Shield size={20} color="var(--signal)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Hidden Secrets</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Five Easter eggs hide inside the grid—experiment with stillness, corners, close
                grazes, and classic patterns to unlock secret themes and bonuses.
              </div>
            </div>
          </div>
        </div>

        <button type="button" className="primary-cta" onClick={onClose}>
          Back to Board
        </button>
      </section>
    </div>
  );
}
