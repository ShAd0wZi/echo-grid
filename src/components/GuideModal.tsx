import { Shield, Sparkles, Waves, X } from "lucide-react";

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
            <p className="sheet-subtitle">No timer. Pure rhythm. Move at your own pace.</p>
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
              <div style={{ fontWeight: 700, fontSize: 14 }}>Flow, Graze &amp; Prism Clears</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Reach signals within their par count to climb{" "}
                <strong style={{ color: "var(--fg)" }}>Flow (×2 to ×8)</strong>. Weave close past
                echoes to <strong style={{ color: "var(--fg)" }}>Graze</strong> and refill shields.
                Golden <strong style={{ color: "var(--fg)" }}>Prism Signals</strong> dissolve your
                oldest echo in a chord wave.
              </div>
            </div>
          </div>

          <div className="option-row">
            <Shield size={20} color="var(--echo)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Zero-Stress Safety Net</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2, lineHeight: 1.5 }}>
                Your <strong style={{ color: "var(--fg)" }}>Phase Shields</strong> absorb an
                accidental bump and shatter that echo. Use{" "}
                <strong style={{ color: "var(--fg)" }}>Rewind (Z)</strong> anytime, or switch to{" "}
                <strong style={{ color: "var(--fg)" }}>Zen</strong> for endless calm play.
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
