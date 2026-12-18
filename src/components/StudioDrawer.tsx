import { useState } from "react";
import {
  Check,
  Lock,
  Palette,
  Play,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import {
  DIFFICULTY_CONFIGS,
  type Difficulty,
  type GridSize,
  type Mutators,
  type SecretId,
} from "../engine/echoGrid";
import type { AvatarGlyph } from "../engine/playerModel";
import { playPreviewChime } from "../engine/sound";
import {
  getCosmeticCatalog,
  SOUNDSCAPES,
  THEMES,
  TOTAL_SECRETS,
  type PlayerProgress,
  type PlaytestTelemetryStore,
  type Preferences,
  type SoundscapeId,
  type ThemeId,
} from "../engine/storage";
import { AvatarSigil } from "./AvatarSigil";
import { PlaytestTelemetryPanel } from "./PlaytestTelemetryPanel";

type StudioTab = "themes" | "sound" | "lab";

type StudioDrawerProps = {
  initialTab?: StudioTab;
  prefs: Preferences;
  progress: PlayerProgress;
  unlockedThemes: ThemeId[];
  discoveredSecrets: SecretId[];
  labMutators: Mutators;
  isAdvancedUnlocked: boolean;
  telemetry?: PlaytestTelemetryStore;
  onClearTelemetry?: () => void;
  onUpdatePrefs: (patch: Partial<Preferences>) => void;
  onSelectCosmetic?: (patch: { avatarGlyph?: AvatarGlyph; avatarHue?: number }) => void;
  onUpdateLab: (mutators: Mutators) => void;
  onLaunchLab: (mutators: Mutators, difficulty: Difficulty) => void;
  onLaunchZen?: () => void;
  onClose: () => void;
};

const SECRET_WHISPERS: Record<SecretId, string> = {
  konami: "Secret Harmony — classic code woven on the grid",
  stillness: "Stillness — five breaths without moving",
  compass: "Four Corners — touched every edge of the world",
  ghost_dancer: "Ghost Dancer — three close weaves in a row",
  echo_whisper: "Echo Whisper — listened closely to the emblem",
};

export function StudioDrawer({
  initialTab = "themes",
  prefs,
  progress,
  unlockedThemes,
  discoveredSecrets,
  labMutators,
  isAdvancedUnlocked,
  telemetry,
  onClearTelemetry,
  onUpdatePrefs,
  onSelectCosmetic,
  onUpdateLab,
  onLaunchLab,
  onLaunchZen,
  onClose,
}: StudioDrawerProps) {
  const [tab, setTab] = useState<StudioTab>(
    initialTab === "lab" && !isAdvancedUnlocked ? "themes" : initialTab,
  );
  const [labDifficulty, setLabDifficulty] = useState<Difficulty>(prefs.difficulty);
  const [showSecretLog, setShowSecretLog] = useState(false);

  const toggleMutator = (key: keyof Omit<Mutators, "gridSize">) => {
    onUpdateLab({ ...labMutators, [key]: !labMutators[key] });
  };

  const setGridSize = (gridSize: GridSize) => {
    onUpdateLab({ ...labMutators, gridSize });
  };

  const activeTab: StudioTab = tab === "lab" && !isAdvancedUnlocked ? "themes" : tab;
  const catalog = getCosmeticCatalog(progress);
  const visibleThemes = THEMES.filter(
    (t) => !t.secret || (isAdvancedUnlocked && unlockedThemes.includes(t.id)),
  );
  const activeGlyph = progress.profile.avatarGlyph;
  const activeHue = progress.profile.avatarHue;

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
            <p className="sheet-subtitle">
              Themes, sigils, colors, and sound tailored to your runs.
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close Studio" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="tab-bar" role="tablist" aria-label="Studio sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "themes"}
            className={`tab-btn ${activeTab === "themes" ? "active" : ""}`}
            onClick={() => setTab("themes")}
          >
            <Palette size={14} style={{ display: "inline", marginRight: 5 }} />
            Style
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sound"}
            className={`tab-btn ${activeTab === "sound" ? "active" : ""}`}
            onClick={() => setTab("sound")}
          >
            <Volume2 size={14} style={{ display: "inline", marginRight: 5 }} />
            Sound
          </button>
          {isAdvancedUnlocked && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "lab"}
              className={`tab-btn ${activeTab === "lab" ? "active" : ""}`}
              onClick={() => setTab("lab")}
            >
              <SlidersHorizontal size={14} style={{ display: "inline", marginRight: 5 }} />
              Lab
            </button>
          )}
        </div>

        {activeTab === "themes" && (
          <div className="theme-list">
            <div className="field-label">BOARD THEMES</div>
            {visibleThemes.map((theme) => {
              const unlocked = unlockedThemes.includes(theme.id);
              const selected = prefs.theme === theme.id;
              const entry = catalog.themes.find((c) => c.id === theme.id);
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
                      {theme.secret && <span className="secret-pill">★ SECRET</span>}
                      {selected && <Check size={14} color="var(--player)" />}
                      {!unlocked && <Lock size={13} color="var(--muted)" />}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      {unlocked
                        ? theme.tagline
                        : `Goal: ${theme.unlockHint} (${entry?.progressLabel ?? "Locked"})`}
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

            <div className="field-label" style={{ marginTop: 6 }}>
              GHOST SIGILS ({catalog.sigils.filter((s) => s.unlocked).length}/
              {catalog.sigils.length})
            </div>
            <div className="cosmetic-goal-grid" data-testid="studio-sigils-grid">
              {catalog.sigils.map((sigil) => {
                const selected = activeGlyph === sigil.id;
                return (
                  <button
                    key={sigil.id}
                    type="button"
                    disabled={!sigil.unlocked}
                    aria-label={`Sigil ${sigil.name}`}
                    className={`cosmetic-goal-card ${selected ? "selected" : ""} ${
                      !sigil.unlocked ? "locked" : ""
                    }`}
                    onClick={() => {
                      if (sigil.unlocked && onSelectCosmetic) {
                        onSelectCosmetic({ avatarGlyph: sigil.id });
                      }
                    }}
                  >
                    <AvatarSigil glyph={sigil.id} hue={activeHue} size={30} />
                    <div style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
                      <div className="cosmetic-goal-head">
                        <span>{sigil.name}</span>
                        {selected && <Check size={13} color="var(--player)" />}
                        {!sigil.unlocked && <Lock size={12} color="var(--muted)" />}
                      </div>
                      <div className="cosmetic-goal-sub">
                        {sigil.unlocked
                          ? sigil.goalLabel
                          : `${sigil.goalLabel} (${sigil.progressLabel})`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="field-label" style={{ marginTop: 6 }}>
              ACCENT COLORS ({catalog.colors.filter((c) => c.unlocked).length}/
              {catalog.colors.length})
            </div>
            <div className="cosmetic-goal-grid" data-testid="studio-colors-grid">
              {catalog.colors.map((color) => {
                const selected = activeHue === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    disabled={!color.unlocked}
                    aria-label={`Color ${color.name}`}
                    className={`cosmetic-goal-card ${selected ? "selected" : ""} ${
                      !color.unlocked ? "locked" : ""
                    }`}
                    onClick={() => {
                      if (color.unlocked && onSelectCosmetic) {
                        onSelectCosmetic({ avatarHue: color.id });
                      }
                    }}
                  >
                    <span
                      className="cosmetic-color-dot"
                      style={{ background: `oklch(0.75 0.17 ${color.id})` }}
                    />
                    <div style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
                      <div className="cosmetic-goal-head">
                        <span>{color.name}</span>
                        {selected && <Check size={13} color="var(--player)" />}
                        {!color.unlocked && <Lock size={12} color="var(--muted)" />}
                      </div>
                      <div className="cosmetic-goal-sub">
                        {color.unlocked
                          ? color.goalLabel
                          : `${color.goalLabel} (${color.progressLabel})`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {isAdvancedUnlocked && discoveredSecrets.length > 0 && (
              <div
                style={{
                  marginTop: 4,
                  padding: "11px 13px",
                  borderRadius: 13,
                  background: "var(--surface)",
                  border: "1px solid color-mix(in oklab, var(--prism) 36%, var(--line))",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowSecretLog((v) => !v)}
                  style={{
                    width: "100%",
                    border: 0,
                    background: "transparent",
                    color: "var(--fg)",
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Sparkles size={14} color="var(--prism)" />
                    Hidden Secrets: {discoveredSecrets.length} / {TOTAL_SECRETS}
                  </span>
                  <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                    {showSecretLog ? "Hide" : "View"}
                  </span>
                </button>
                {showSecretLog && (
                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      fontSize: 12,
                      color: "var(--muted)",
                    }}
                  >
                    {discoveredSecrets.map((id) => (
                      <div key={id} style={{ color: "var(--fg)" }}>
                        ★ {SECRET_WHISPERS[id]}
                      </div>
                    ))}
                    {discoveredSecrets.length < TOTAL_SECRETS && (
                      <div style={{ fontStyle: "italic", marginTop: 2 }}>
                        More secrets hide in stillness, corners, classic patterns, and close dances…
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "sound" && (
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
          </div>
        )}

        {activeTab === "lab" && isAdvancedUnlocked && (
          <div className="option-list">
            <div>
              <div
                style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 8 }}
              >
                DIFFICULTY
              </div>
              <div className="tab-bar">
                {(["easy", "medium", "hard"] as const).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    className={`tab-btn ${labDifficulty === diff ? "active" : ""}`}
                    onClick={() => setLabDifficulty(diff)}
                  >
                    {DIFFICULTY_CONFIGS[diff].label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                {DIFFICULTY_CONFIGS[labDifficulty].tagline}
              </div>
            </div>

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
                  Echoes spawn &amp; mirror symmetrically across the center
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
                onLaunchLab(labMutators, labDifficulty);
                onClose();
              }}
            >
              <Play size={16} />
              Play Custom Grid
            </button>

            {onLaunchZen && (
              <button
                type="button"
                className="secondary-cta"
                onClick={() => {
                  onLaunchZen();
                  onClose();
                }}
              >
                <Waves size={15} />
                Launch Calm Zen Mode
              </button>
            )}
          </div>
        )}

        <div className="option-row advanced-toggle-card">
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              Show Advanced (Lab, Secrets &amp; DNA)
            </div>
            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
              {isAdvancedUnlocked && !prefs.showAdvanced
                ? "Unlocked via progression — Lab, Secrets & Playstyle DNA active"
                : "Reveal custom Lab mutators, Secret logs & Playstyle DNA panels"}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="toggle-show-advanced"
            aria-checked={prefs.showAdvanced || isAdvancedUnlocked}
            aria-label="Show Advanced (Lab, Secrets & DNA)"
            className={`toggle-pill ${prefs.showAdvanced || isAdvancedUnlocked ? "on" : ""}`}
            onClick={() => onUpdatePrefs({ showAdvanced: !prefs.showAdvanced })}
          />
        </div>

        {telemetry && onClearTelemetry && (
          <PlaytestTelemetryPanel telemetry={telemetry} onClear={onClearTelemetry} />
        )}
      </section>
    </div>
  );
}
