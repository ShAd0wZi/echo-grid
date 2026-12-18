import { useState, type CSSProperties } from "react";
import {
  Brain,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Ghost,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Swords,
  X,
} from "lucide-react";
import {
  ARCHETYPE_META,
  deriveFriendHabitSummary,
  ghostLevelForBrain,
  topBlindSpot,
  type BrainTraits,
} from "../engine/playerModel";
import {
  isLegacySyncCode,
  type PlayerProgress,
  type PlaytestTelemetryStore,
} from "../engine/storage";
import type { OnlinePlayerProfile, OnlineRivalChallengeEntry } from "../engine/supabaseClient";
import { AvatarSigil } from "./AvatarSigil";
import { PlaytestTelemetryPanel } from "./PlaytestTelemetryPanel";

type ProfileModalProps = {
  profile: OnlinePlayerProfile;
  isOwnProfile: boolean;
  isAdvancedUnlocked?: boolean;
  progress?: PlayerProgress;
  syncCode?: string;
  onlineSynced?: boolean;
  challenges: OnlineRivalChallengeEntry[];
  loadingChallenges?: boolean;
  telemetry?: PlaytestTelemetryStore;
  onClearTelemetry?: () => void;
  onToggleAdvanced?: () => void;
  onChallengeGhost: (target: OnlinePlayerProfile) => void;
  onChallengeHabit?: (target: OnlinePlayerProfile) => void;
  onShareGhostLink: (handle: string) => Promise<boolean>;
  onShareHabitLink?: (handle: string) => Promise<boolean>;
  onRotateSyncCode?: () => Promise<{ ok: boolean; error?: string; localOnly?: boolean }>;
  onEditProfile?: () => void;
  onResetBrain?: () => void;
  onClose: () => void;
};

const TRAIT_ROWS: readonly { key: keyof BrainTraits; label: string; low: string; high: string }[] =
  [
    { key: "aggression", label: "Aggression", low: "Steady", high: "Relentless" },
    { key: "patience", label: "Pulse Patience", low: "Constant", high: "Calculated" },
    { key: "risk", label: "Graze Appetite", low: "Safe", high: "Daredevil" },
    { key: "centerBias", label: "Board Control", low: "Perimeter", high: "Center" },
    { key: "unpredictability", label: "Unpredictability", low: "Patterned", high: "Chaotic" },
    { key: "adaptation", label: "Hunter Mastery", low: "Rising", high: "Elite" },
  ];

export function ProfileModal({
  profile,
  isOwnProfile,
  isAdvancedUnlocked = false,
  progress,
  syncCode,
  onlineSynced,
  challenges,
  loadingChallenges,
  telemetry,
  onClearTelemetry,
  onToggleAdvanced,
  onChallengeGhost,
  onChallengeHabit,
  onShareGhostLink,
  onShareHabitLink,
  onRotateSyncCode,
  onEditProfile,
  onResetBrain,
  onClose,
}: ProfileModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedHabitLink, setCopiedHabitLink] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [rotatingCode, setRotatingCode] = useState(false);
  const [rotateStatus, setRotateStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const arch = ARCHETYPE_META[profile.brain.archetype] ?? ARCHETYPE_META.uncalibrated;
  const habitSummary = deriveFriendHabitSummary(profile.brain);
  const levelInfo = ghostLevelForBrain(profile.brain);
  const blindSpot = topBlindSpot(profile.brain);
  const legacySync = syncCode ? isLegacySyncCode(syncCode) : false;
  const totalDefenses = profile.ghostWins + profile.ghostLosses;
  const defensePct =
    totalDefenses > 0 ? Math.round((profile.ghostWins / totalDefenses) * 100) : null;

  const orbitLabel =
    profile.brain.orbitBias > 0.16
      ? `${Math.round((0.5 + profile.brain.orbitBias / 2) * 100)}% Clockwise`
      : profile.brain.orbitBias < -0.16
        ? `${Math.round((0.5 + Math.abs(profile.brain.orbitBias) / 2) * 100)}% Counter-CW`
        : "Balanced Orbit";

  const copySyncCode = async () => {
    if (!syncCode) return;
    try {
      await navigator.clipboard.writeText(syncCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="sheet-card profile-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Identity Card */}
        <div className="sheet-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <AvatarSigil glyph={profile.avatarGlyph} hue={profile.avatarHue} size={52} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <h2 id="profile-modal-title" className="sheet-title" style={{ margin: 0 }}>
                  @{profile.handle}
                </h2>
                {isAdvancedUnlocked && (
                  <span className="ghost-lv-pill">
                    Lv.{Math.max(profile.ghostLevel, levelInfo.level)} · {levelInfo.tier}
                  </span>
                )}
              </div>
              <p className="sheet-subtitle" style={{ marginTop: 3 }}>
                {profile.bio || (isAdvancedUnlocked ? arch.tagline : "Echo Grid Challenger")}
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close profile" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Friend Habit Summary Callout */}
        <div className="friend-habit-callout" data-testid="profile-habit-summary">
          <Ghost size={15} color="var(--player)" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="field-label" style={{ marginBottom: 2 }}>
              LEARNED GHOST HABIT
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{habitSummary}</div>
          </div>
        </div>

        {/* Archetype & Ghost Tactics Banner (gated until Advanced unlocked) */}
        {isAdvancedUnlocked && (
          <div
            className="archetype-banner"
            style={
              {
                "--arch-color": `oklch(0.76 0.17 ${arch.accentHue})`,
              } as CSSProperties
            }
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span className="archetype-title">
                <Brain size={15} />
                {arch.name}
              </span>
              <span className="orbit-chip">{orbitLabel}</span>
            </div>
            <div className="archetype-desc">
              <strong>Ghost Squad Style:</strong> {arch.ghostStyle}
            </div>
          </div>
        )}

        {/* Primary Action Row */}
        {isOwnProfile ? (
          <div className="cta-grid">
            <button
              type="button"
              className="primary-cta"
              onClick={async () => {
                const ok = await onShareGhostLink(profile.handle);
                if (ok) {
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 1800);
                }
              }}
            >
              {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
              {copiedLink ? "Ghost Link Copied!" : "Share My Ghost"}
            </button>
            {onShareHabitLink ? (
              <button
                type="button"
                className="secondary-cta"
                data-testid="share-habit-link-btn"
                onClick={async () => {
                  const ok = await onShareHabitLink(profile.handle);
                  if (ok) {
                    setCopiedHabitLink(true);
                    window.setTimeout(() => setCopiedHabitLink(false), 1800);
                  }
                }}
              >
                {copiedHabitLink ? <Check size={15} /> : <Link2 size={15} />}
                {copiedHabitLink ? "Habit Link Copied!" : "Copy Habit Challenge"}
              </button>
            ) : (
              <button
                type="button"
                className="secondary-cta"
                onClick={() => {
                  onChallengeGhost(profile);
                  onClose();
                }}
              >
                <Swords size={15} />
                Spar My Ghost
              </button>
            )}
          </div>
        ) : (
          <div className="cta-grid">
            <button
              type="button"
              className="primary-cta"
              data-testid="profile-habit-duel-btn"
              onClick={() => {
                if (onChallengeHabit) {
                  onChallengeHabit(profile);
                } else {
                  onChallengeGhost(profile);
                }
                onClose();
              }}
            >
              <Swords size={15} />
              Habit Duel @{profile.handle}
            </button>
            <button
              type="button"
              className="secondary-cta"
              onClick={async () => {
                const ok = onShareHabitLink
                  ? await onShareHabitLink(profile.handle)
                  : await onShareGhostLink(profile.handle);
                if (ok) {
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 1800);
                }
              }}
            >
              {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
              {copiedLink ? "Copied!" : "Share Habit Duel"}
            </button>
          </div>
        )}

        {/* Stats Strip */}
        <div className="stat-grid-4">
          <div className="stat-box">
            <strong>{profile.bestAdaptiveScore.toLocaleString()}</strong>
            <span>Best Hunt</span>
          </div>
          <div className="stat-box">
            <strong>
              {profile.ghostWins}W–{profile.ghostLosses}L
            </strong>
            <span>{defensePct !== null ? `Ghost ${defensePct}%` : "Ghost Def."}</span>
          </div>
          <div className="stat-box">
            <strong>{profile.rivalWins}</strong>
            <span>Rivals Beat</span>
          </div>
          <div className="stat-box">
            <strong>{profile.brain.runsAnalyzed}</strong>
            <span>Runs Learned</span>
          </div>
        </div>

        {/* Playstyle Brain Breakdown + 6x6 Movement Heatmap (gated until Advanced unlocked) */}
        {isAdvancedUnlocked ? (
          <>
            <div className="brain-grid">
              <div className="brain-panel">
                <div className="field-label" style={{ marginBottom: 8 }}>
                  LEARNED PLAYSTYLE DNA
                </div>
                <div className="trait-list">
                  {TRAIT_ROWS.map((row) => {
                    const pct = Math.round((profile.brain.traits[row.key] ?? 0.5) * 100);
                    return (
                      <div key={row.key} className="trait-row">
                        <div className="trait-meta">
                          <span>{row.label}</span>
                          <strong>{pct}%</strong>
                        </div>
                        <div className="trait-track">
                          <span
                            className="trait-fill"
                            style={{
                              width: `${Math.max(6, pct)}%`,
                              background: `oklch(0.75 0.16 ${profile.avatarHue})`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="brain-panel heatmap-panel">
                <div className="field-label" style={{ marginBottom: 8 }}>
                  6×6 HABIT HEATMAP
                </div>
                <div className="mini-heatmap" aria-label="6 by 6 movement heatmap">
                  {profile.brain.heatmap.slice(0, 36).map((heat, idx) => {
                    const intensity = Math.max(0.08, Math.min(1, heat));
                    return (
                      <span
                        key={idx}
                        className="heat-cell"
                        style={{
                          background: `oklch(0.74 0.18 ${profile.avatarHue} / ${Math.round(intensity * 85)}%)`,
                        }}
                      />
                    );
                  })}
                </div>
                <div className="heatmap-caption">
                  Brighter tiles = lanes your Ghost &amp; Monoliths expect you to use.
                </div>
              </div>
            </div>

            {blindSpot && (
              <div className="blindspot-card">
                <ShieldAlert
                  size={16}
                  color="var(--echo)"
                  style={{ flexShrink: 0, marginTop: 1 }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>
                    Detected Vulnerability: {blindSpot.label}
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "var(--muted)",
                      marginTop: 2,
                      lineHeight: 1.45,
                    }}
                  >
                    {blindSpot.tip}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          isOwnProfile && (
            <div className="empty-mini-card" data-testid="dna-gated-notice">
              <div style={{ fontWeight: 700, color: "var(--fg)", marginBottom: 4 }}>
                Progress Summary
              </div>
              {progress && (
                <div style={{ fontSize: 12, marginBottom: 8 }}>
                  Chapters cleared: <strong>{progress.chapters.completed.length}/5</strong> ·
                  Sigils: <strong>{progress.unlockedSigils.length}/6</strong> · Colors:{" "}
                  <strong>{progress.unlockedColors.length}/6</strong>
                </div>
              )}
              <div style={{ fontSize: 11.5 }}>
                Play 3 runs, clear Chapter 5 Boss, or turn on{" "}
                <strong>Show Advanced (Lab, Secrets &amp; DNA)</strong> in Studio to reveal
                Playstyle DNA &amp; Habit Heatmaps.
              </div>
              {onToggleAdvanced && (
                <button
                  type="button"
                  className="mini-pill-btn accent"
                  style={{ marginTop: 8 }}
                  onClick={onToggleAdvanced}
                >
                  Show Advanced Now
                </button>
              )}
            </div>
          )
        )}

        {/* Recent Online Rival Matches */}
        <div className="option-list" style={{ gap: 6 }}>
          <div className="field-label-row">
            <span
              className="field-label"
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Ghost size={13} color="var(--player)" />
              RECENT GHOST DUELS
            </span>
            {loadingChallenges && (
              <span style={{ fontSize: 11, color: "var(--muted)" }}>Loading…</span>
            )}
          </div>

          {challenges.length > 0 ? (
            challenges.slice(0, 5).map((ch) => {
              const wasDefender = ch.defenderId === profile.id;
              const outcomeText = wasDefender
                ? ch.won
                  ? `@${ch.challengerHandle} cracked your Ghost`
                  : `Stopped @${ch.challengerHandle}`
                : ch.won
                  ? `Cracked @${ch.defenderHandle}'s Ghost`
                  : `Stopped by @${ch.defenderHandle}'s Ghost`;
              const positive = wasDefender ? !ch.won : ch.won;
              return (
                <div key={ch.id} className="duel-history-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {outcomeText}
                      {ch.challengeMode === "habit" && (
                        <span className="habit-duel-chip">HABIT DUEL</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      {ch.challengerScore} / {ch.targetScore} pts · {ch.turns} turns
                      {ch.defenderHabitSummary ? ` · ${ch.defenderHabitSummary}` : ""}
                    </div>
                  </div>
                  <span className={`duel-badge ${positive ? "win" : "loss"}`}>
                    {wasDefender ? (ch.won ? "CRACKED" : "DEFENDED") : ch.won ? "WON" : "STOPPED"}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="empty-mini-card">
              No online Ghost duels recorded yet — share your Ghost link to invite friends!
            </div>
          )}
        </div>

        {/* Own Profile Controls: Edit, Cross-Device Sync Code & Brain Reset */}
        {isOwnProfile && (
          <div className="profile-footer-box">
            {syncCode && (
              <div className="sync-code-box">
                <div className="sync-code-row">
                  <div style={{ minWidth: 0 }}>
                    <div
                      className="field-label"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <KeyRound size={12} />
                      CROSS-DEVICE SYNC CODE {onlineSynced ? "· LIVE" : "· LOCAL"}
                    </div>
                    <div className="sync-code-value" data-testid="sync-code-display">
                      {showCode
                        ? syncCode
                        : legacySync
                          ? "ECHO-••••••"
                          : "ECHO-••••-••••-••••-••••"}
                    </div>
                    {legacySync && (
                      <div className="sync-legacy-warning" data-testid="legacy-sync-badge">
                        Legacy 6-char code — upgrade to 16-char code for stronger protection
                      </div>
                    )}
                  </div>
                  <div style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="mini-pill-btn"
                      aria-label={showCode ? "Hide sync code" : "Reveal sync code"}
                      onClick={() => setShowCode((v) => !v)}
                    >
                      {showCode ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                    <button type="button" className="mini-pill-btn" onClick={copySyncCode}>
                      {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                      {copiedCode ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                {onRotateSyncCode && (
                  <div className="sync-rotate-row">
                    <button
                      type="button"
                      className="mini-pill-btn accent"
                      data-testid="rotate-sync-code-btn"
                      disabled={rotatingCode}
                      onClick={async () => {
                        setRotatingCode(true);
                        setRotateStatus(null);
                        try {
                          const res = await onRotateSyncCode();
                          if (res.ok) {
                            setShowCode(true);
                            setRotateStatus({
                              ok: true,
                              msg: res.localOnly
                                ? "Local Sync Code rotated (offline mode)."
                                : legacySync
                                  ? "Upgraded to 16-char Sync Code!"
                                  : "Sync Code rotated — old code invalidated.",
                            });
                          } else {
                            setRotateStatus({
                              ok: false,
                              msg: res.error ?? "Could not rotate Sync Code.",
                            });
                          }
                        } finally {
                          setRotatingCode(false);
                        }
                      }}
                    >
                      <RefreshCw size={12} />
                      {rotatingCode
                        ? "Updating…"
                        : legacySync
                          ? "Upgrade Legacy Code"
                          : "Rotate Sync Code"}
                    </button>
                    {rotateStatus && (
                      <span
                        className={`sync-rotate-status ${rotateStatus.ok ? "ok" : "err"}`}
                        role="status"
                      >
                        {rotateStatus.msg}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="cta-grid">
              {onEditProfile && (
                <button type="button" className="secondary-cta" onClick={onEditProfile}>
                  <Edit3 size={14} />
                  Edit Profile
                </button>
              )}
              {onResetBrain && (
                <button
                  type="button"
                  className="secondary-cta"
                  onClick={() => {
                    if (!confirmReset) {
                      setConfirmReset(true);
                      return;
                    }
                    onResetBrain();
                    setConfirmReset(false);
                  }}
                >
                  <RotateCcw size={14} />
                  {confirmReset ? "Tap Again to Reset Brain" : "Reset Ghost Brain"}
                </button>
              )}
            </div>

            {telemetry && onClearTelemetry && (
              <PlaytestTelemetryPanel telemetry={telemetry} onClear={onClearTelemetry} />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
