import { useEffect, useState } from "react";
import { Check, Dices, KeyRound, Sparkles, UserCheck, X } from "lucide-react";
import { AVATAR_GLYPHS, AVATAR_HUES, type AvatarGlyph } from "../engine/playerModel";
import { normalizeSyncCode, type LocalProfile } from "../engine/storage";
import { checkHandleAvailable } from "../functions/online";
import { AvatarSigil } from "./AvatarSigil";

const HANDLE_SUGGESTIONS = [
  "Vesper",
  "Kite",
  "Solis",
  "Nori",
  "Rift",
  "Opal",
  "Cinder",
  "Drift",
  "Lyra",
  "Pulse",
  "Kestrel",
  "Zeph",
  "Taro",
  "Lumen",
];

type ProfileSetupModalProps = {
  mode: "onboarding" | "edit";
  initialProfile: LocalProfile;
  pendingRivalHandle?: string | null;
  onSaveProfile: (draft: {
    handle: string;
    avatarGlyph: AvatarGlyph;
    avatarHue: number;
    bio: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRestoreSyncCode: (syncCode: string) => Promise<{ ok: boolean; error?: string }>;
  onSkipGuest?: () => void;
  onClose?: () => void;
};

export function ProfileSetupModal({
  mode,
  initialProfile,
  pendingRivalHandle,
  onSaveProfile,
  onRestoreSyncCode,
  onSkipGuest,
  onClose,
}: ProfileSetupModalProps) {
  const [tab, setTab] = useState<"create" | "restore">("create");
  const [handle, setHandle] = useState(initialProfile.handle);
  const [glyph, setGlyph] = useState<AvatarGlyph>(initialProfile.avatarGlyph);
  const [hue, setHue] = useState<number>(initialProfile.avatarHue);
  const [bio, setBio] = useState(initialProfile.bio);
  const [syncInput, setSyncInput] = useState("");

  const [availability, setAvailability] = useState<
    "idle" | "checking" | "available" | "taken" | "local"
  >("idle");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cleanHandle = handle.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14);

  useEffect(() => {
    setErrorMsg(null);
    if (cleanHandle.length < 2) {
      setAvailability("idle");
      return;
    }

    let cancelled = false;
    setAvailability("checking");
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkHandleAvailable({
          data: { handle: cleanHandle, clientId: initialProfile.clientId },
        });
        if (cancelled) return;
        if (res.status !== "live") {
          setAvailability("local");
        } else {
          setAvailability(res.available ? "available" : "taken");
        }
      } catch {
        if (!cancelled) setAvailability("local");
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cleanHandle, initialProfile.clientId]);

  const rollRandomHandle = () => {
    const pick =
      HANDLE_SUGGESTIONS[Math.floor(Math.random() * HANDLE_SUGGESTIONS.length)] ?? "Vesper";
    const num = Math.floor(10 + Math.random() * 89);
    setHandle(`${pick}${num}`);
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanHandle.length < 2) {
      setErrorMsg("Pick a handle with at least 2 characters.");
      return;
    }
    if (availability === "taken") {
      setErrorMsg("That handle is already claimed — try adding a number or rolling another.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await onSaveProfile({
        handle: cleanHandle,
        avatarGlyph: glyph,
        avatarHue: hue,
        bio: bio.trim().slice(0, 48),
      });
      if (!result.ok) {
        setErrorMsg(result.error ?? "Could not save profile.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeSyncCode(syncInput);
    if (normalized.length < 8) {
      setErrorMsg("Enter your full Sync Code (e.g. ECHO-7K9M2P).");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await onRestoreSyncCode(normalized);
      if (!result.ok) {
        setErrorMsg(result.error ?? "No profile matched that Sync Code.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (mode === "edit" && onClose) onClose();
      }}
    >
      <section
        className="sheet-card profile-setup-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-setup-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <div className="eyebrow-tag">
              <Sparkles size={12} />
              {mode === "edit" ? "Edit Echo Identity" : "Echo Grid v2 · Living Ghosts"}
            </div>
            <h2 id="profile-setup-title" className="sheet-title" style={{ marginTop: 3 }}>
              {mode === "edit" ? "Customize Your Profile" : "Create Your Echo Profile"}
            </h2>
            <p className="sheet-subtitle">
              {pendingRivalHandle
                ? `Claim your tag before challenging @${pendingRivalHandle}'s Ghost.`
                : "Your Ghost learns how you play — friends can challenge your style online."}
            </p>
          </div>
          {mode === "edit" && onClose && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Close profile editor"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          )}
        </div>

        {mode === "onboarding" && (
          <div className="tab-bar" role="tablist" aria-label="Profile setup options">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "create"}
              className={`tab-btn ${tab === "create" ? "active" : ""}`}
              onClick={() => {
                setTab("create");
                setErrorMsg(null);
              }}
            >
              <UserCheck size={14} style={{ display: "inline", marginRight: 5 }} />
              New Profile
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "restore"}
              className={`tab-btn ${tab === "restore" ? "active" : ""}`}
              onClick={() => {
                setTab("restore");
                setErrorMsg(null);
              }}
            >
              <KeyRound size={14} style={{ display: "inline", marginRight: 5 }} />
              Restore Device
            </button>
          </div>
        )}

        {tab === "create" ? (
          <form onSubmit={handleSubmitProfile} className="option-list">
            {/* Live Identity Preview Card */}
            <div className="identity-preview-card">
              <AvatarSigil glyph={glyph} hue={hue} size={56} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="preview-handle">@{cleanHandle || "YourHandle"}</div>
                <div className="preview-bio">
                  {bio.trim() || "Adaptive Ghost · Ready to learn your rhythm"}
                </div>
              </div>
              <span className="ghost-lv-pill">Lv. 1</span>
            </div>

            {/* Handle Input + Availability */}
            <div>
              <div className="field-label-row">
                <label htmlFor="setup-handle-input" className="field-label">
                  PLAYER HANDLE
                </label>
                {availability === "checking" && (
                  <span className="avail-pill checking">Checking…</span>
                )}
                {availability === "available" && (
                  <span className="avail-pill ok">
                    <Check size={11} /> Available online
                  </span>
                )}
                {availability === "taken" && (
                  <span className="avail-pill taken">Already claimed</span>
                )}
                {availability === "local" && <span className="avail-pill local">Ready</span>}
              </div>
              <div className="handle-input-row">
                <span className="handle-at-prefix">@</span>
                <input
                  id="setup-handle-input"
                  name="handle"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  maxLength={14}
                  placeholder="e.g. Sasiru"
                  className="handle-input with-prefix"
                  value={handle}
                  onChange={(e) =>
                    setHandle(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14))
                  }
                />
                <button
                  type="button"
                  className="icon-btn"
                  title="Roll random handle"
                  aria-label="Roll random handle"
                  onClick={rollRandomHandle}
                >
                  <Dices size={17} />
                </button>
              </div>
            </div>

            {/* Sigil Picker */}
            <div>
              <div className="field-label" style={{ marginBottom: 7 }}>
                GHOST SIGIL
              </div>
              <div className="sigil-grid">
                {AVATAR_GLYPHS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`sigil-choice ${glyph === item.id ? "selected" : ""}`}
                    aria-label={item.label}
                    aria-pressed={glyph === item.id}
                    onClick={() => setGlyph(item.id)}
                  >
                    <AvatarSigil glyph={item.id} hue={hue} size={34} />
                  </button>
                ))}
              </div>
            </div>

            {/* Aura Color Picker */}
            <div>
              <div className="field-label" style={{ marginBottom: 7 }}>
                GHOST AURA
              </div>
              <div className="hue-row">
                {AVATAR_HUES.map((c) => (
                  <button
                    key={c.hue}
                    type="button"
                    className={`hue-swatch ${hue === c.hue ? "selected" : ""}`}
                    aria-label={c.name}
                    aria-pressed={hue === c.hue}
                    style={{ background: `oklch(0.75 0.17 ${c.hue})` }}
                    onClick={() => setHue(c.hue)}
                  >
                    {hue === c.hue && <Check size={14} color="#0b0f17" strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Battle Cry */}
            <div>
              <label
                htmlFor="setup-bio-input"
                className="field-label"
                style={{ marginBottom: 6, display: "block" }}
              >
                GHOST TAGLINE (OPTIONAL)
              </label>
              <input
                id="setup-bio-input"
                name="bio"
                type="text"
                autoComplete="off"
                maxLength={48}
                placeholder="e.g. Try beating my corner weaves"
                className="handle-input"
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, 48))}
              />
            </div>

            {errorMsg && (
              <div className="form-error-banner" role="alert">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="primary-cta"
              disabled={submitting || cleanHandle.length < 2 || availability === "taken"}
            >
              {submitting
                ? "Saving Profile…"
                : mode === "edit"
                  ? "Save Changes"
                  : pendingRivalHandle
                    ? `Enter & Challenge @${pendingRivalHandle}`
                    : `Start Playing as @${cleanHandle || "Player"}`}
            </button>

            {mode === "onboarding" && onSkipGuest && (
              <button
                type="button"
                className="ghost-link-btn"
                disabled={submitting}
                onClick={onSkipGuest}
              >
                Skip for now — play as Guest
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={handleSubmitRestore} className="option-list">
            <div className="info-callout">
              Already created a profile on your iPhone, Android, or laptop? Paste your{" "}
              <strong>Sync Code</strong> from your Profile screen to bring your handle, Ghost Brain,
              and rival record here.
            </div>

            <div>
              <label
                htmlFor="restore-sync-input"
                className="field-label"
                style={{ display: "block", marginBottom: 6 }}
              >
                SYNC CODE
              </label>
              <input
                id="restore-sync-input"
                name="syncCode"
                type="text"
                autoComplete="off"
                autoFocus
                maxLength={14}
                placeholder="ECHO-7K9M2P"
                className="handle-input mono-input"
                value={syncInput}
                onChange={(e) => setSyncInput(e.target.value.toUpperCase())}
              />
            </div>

            {errorMsg && (
              <div className="form-error-banner" role="alert">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="primary-cta"
              disabled={submitting || syncInput.trim().length < 6}
            >
              {submitting ? "Restoring…" : "Restore My Profile"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
