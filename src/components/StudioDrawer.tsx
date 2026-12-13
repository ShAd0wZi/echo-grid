import { useState } from "react";
import { Check, Lock, Palette, Play, SlidersHorizontal, Volume2, X } from "lucide-react";
import type { GridSize, Mutators } from "../engine/echoGrid";
import { playPreviewChime } from "../engine/sound";
import {
  SOUNDSCAPES,
  THEMES,
  type Preferences,
  type SoundscapeId,
  type ThemeId,
} from "../engine/storage";

type StudioTab = "themes" | "sound" | "lab";

type StudioDrawerProps = {
  initialTab?: StudioTab;
  prefs: Preferences;
  unlockedThemes: ThemeId[];
  labMutators: Mutators;
  onUpdatePrefs: (patch: Partial<Preferences>) => void;
  onUpdateLab: (mutators: Mutators) => void;
  onLaunchLab: (mutators: Mutators) => void;
  onClose: () => void;
};

export function StudioDrawer({
  initialTab = "themes",
  prefs,
  unlockedThemes,
  labMutators,
  onUpdatePrefs,
  onUpdateLab,
  onLaunchLab,
  onClose,
}: StudioDrawerProps) {
  const [tab, setTab] = useState<StudioTab>(initialTab);

  const toggleMutator = (key: keyof Omit<Mutators, "gridSize">) => {
    onUpdateLab({ ...labMutators, [key]: !labMutators[key] });
  };

  const setGridSize = (gridSize: GridSize) => {
    onUpdateLab({ ...labMutators, gridSize });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <h2 id="studio-title" className="sheet-title">
              Studio
            </h2>
            <p className="sheet-subtitle">Make the board look, sound, and play your way.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close Studio" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="tab-bar" role="tablist" aria-label="Studio sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "themes"}
            className={`tab-btn ${tab === "themes" ? "active" : ""}`}
            onClick={() => setTab("themes")}
          >
            <Palette size={14} style={{ display: "inline", marginRight: 5 }} />
            Themes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "sound"}
            className={`tab-btn ${tab === "sound" ? "active" : ""}`}
            onClick={() => setTab("sound")}
          >
            <Volume2 size={14} style={{ display: "inline", marginRight: 5 }} />
            Sound
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "lab"}
            className={`tab-btn ${tab === "lab" ? "active" : ""}`}
            onClick={() => setTab("lab")}
          >
            <SlidersHorizontal size={14} style={{ display: "inline", marginRight: 5 }} />
            Lab
          </button>
        </div>

        {tab === "themes" && (
          <div className="theme-list">
            {THEMES.map((theme) => {
              const unlocked = unlockedThemes.includes(theme.id);
              const selected = prefs.theme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  disabled={!unlocked}
                  className={["theme-card", selected ? "selected" : "", !unlocked ? "locked" : ""]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    if (unlocked) onUpdatePrefs({ theme: theme.id });
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      {theme.name}
                      {selected && <Check size={14} color="var(--player)" />}
                      {!unlocked && <Lock size={13} color="var(--muted)" />}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      {unlocked ? theme.tagline : `Unlock: ${theme.unlockHint}`}
                    </div>
                  </div>
                  <div className="swatches" aria-hidden="true">
                    {theme.swatches.map((hex, idx) => (
                      <span
                        key={`${theme.id}-${idx}`}
                        className="swatch"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab === "sound" && (
          <div className="option-list">
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
              INSTRUMENT SOUNDSCAPE
            </div>
            {SOUNDSCAPES.map((scape) => {
              const selected = prefs.soundscape === scape.id;
              return (
                <button
                  key={scape.id}
                  type="button"
                  className={`option-row ${selected ? "selected" : ""}`}
                  onClick={() => {
                    onUpdatePrefs({ soundscape: scape.id as SoundscapeId, sfxEnabled: true });
                    playPreviewChime(scape.id);
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{scape.name}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      {scape.tagline}
                    </div>
                  </div>
                  {selected && <Check size={16} color="var(--player)" />}
                </button>
              );
            })}

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Sound Effects</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Pentatonic notes &amp; stereo echo
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.sfxEnabled}
                aria-label="Toggle sound effects"
                className={`toggle-pill ${prefs.sfxEnabled ? "on" : ""}`}
                onClick={() => onUpdatePrefs({ sfxEnabled: !prefs.sfxEnabled })}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Ambient Pad</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Soft harmonic bed for calm focus
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.ambientEnabled}
                aria-label="Toggle ambient pad"
                className={`toggle-pill ${prefs.ambientEnabled ? "on" : ""}`}
                onClick={() => onUpdatePrefs({ ambientEnabled: !prefs.ambientEnabled })}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Haptic Feedback</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Subtle tactile pulses on supported phones
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.hapticsEnabled}
                aria-label="Toggle haptics"
                className={`toggle-pill ${prefs.hapticsEnabled ? "on" : ""}`}
                onClick={() => onUpdatePrefs({ hapticsEnabled: !prefs.hapticsEnabled })}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>On-Screen D-Pad</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Optional thumb pad below the board
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.showDpad}
                aria-label="Toggle on-screen D-pad"
                className={`toggle-pill ${prefs.showDpad ? "on" : ""}`}
                onClick={() => onUpdatePrefs({ showDpad: !prefs.showDpad })}
              />
            </div>

            <div>
              <label
                htmlFor="echo-handle-input"
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--muted)",
                  marginBottom: 6,
                }}
              >
                DAILY TAG (OPTIONAL)
              </label>
              <input
                id="echo-handle-input"
                type="text"
                maxLength={12}
                placeholder="e.g. Nova"
                className="handle-input"
                value={prefs.handle}
                onChange={(e) =>
                  onUpdatePrefs({
                    handle: e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12),
                  })
                }
              />
            </div>
          </div>
        )}

        {tab === "lab" && (
          <div className="option-list">
            <div>
              <div
                style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 8 }}
              >
                GRID SIZE
              </div>
              <div className="tab-bar">
                {([5, 6, 7] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`tab-btn ${labMutators.gridSize === sz ? "active" : ""}`}
                    onClick={() => setGridSize(sz)}
                  >
                    {sz} × {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Wrap Grid (Torus)</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Step off any edge to emerge on the opposite side
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={labMutators.wrapGrid}
                aria-label="Toggle wrap grid"
                className={`toggle-pill ${labMutators.wrapGrid ? "on" : ""}`}
                onClick={() => toggleMutator("wrapGrid")}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Mirror Echoes</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Echoes replay symmetrically across the center
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={labMutators.mirrorEcho}
                aria-label="Toggle mirror echoes"
                className={`toggle-pill ${labMutators.mirrorEcho ? "on" : ""}`}
                onClick={() => toggleMutator("mirrorEcho")}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Twin Signals</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Two signals active at once—choose your choreography
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={labMutators.twinSignals}
                aria-label="Toggle twin signals"
                className={`toggle-pill ${labMutators.twinSignals ? "on" : ""}`}
                onClick={() => toggleMutator("twinSignals")}
              />
            </div>

            <div className="option-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Purist Rules</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Zero shields, zero rewinds—strict arcade mastery
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={labMutators.purist}
                aria-label="Toggle purist rules"
                className={`toggle-pill ${labMutators.purist ? "on" : ""}`}
                onClick={() => toggleMutator("purist")}
              />
            </div>

            <button
              type="button"
              className="primary-cta"
              onClick={() => {
                onLaunchLab(labMutators);
                onClose();
              }}
            >
              <Play size={16} />
              Play Custom Grid
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
