import { useState } from "react";
import {
  CalendarDays,
  Check,
  Copy,
  Database,
  Film,
  Flame,
  Ghost,
  Globe,
  Link2,
  Search,
  Share2,
  Swords,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { dailyNumber, RULES_VERSION } from "../engine/echoGrid";
import { ARCHETYPE_META, deriveFriendHabitSummary } from "../engine/playerModel";
import type { DailyAttemptRecord } from "../engine/storage";
import type {
  OnlineAdaptiveEntry,
  OnlineConnectionStatus,
  OnlinePlayerProfile,
} from "../engine/supabaseClient";
import type { DailyEntry, DailyLeaderboardResponse } from "../functions/daily";
import { AvatarSigil } from "./AvatarSigil";

type HubTab = "rivals" | "global" | "daily";

type OnlineHubModalProps = {
  initialTab?: HubTab;
  seed: string;
  myProfile: OnlinePlayerProfile;
  hasCreatedProfile: boolean;
  isAdvancedUnlocked?: boolean;
  dailyAttemptToday?: DailyAttemptRecord | null;
  dailyShareCard?: string | null;
  streakCurrent: number;
  streakBest: number;
  streakHistory: string[];
  myDailyBest: number;
  players: OnlinePlayerProfile[];
  playersStatus: OnlineConnectionStatus;
  loadingPlayers: boolean;
  adaptiveRuns: OnlineAdaptiveEntry[];
  adaptiveStatus: OnlineConnectionStatus;
  loadingAdaptive: boolean;
  dailyLeaderboard: DailyLeaderboardResponse | undefined;
  loadingDaily: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onInspectPlayer: (player: OnlinePlayerProfile) => void;
  onChallengePlayer: (player: OnlinePlayerProfile) => void;
  onChallengeHabit?: (player: OnlinePlayerProfile) => void;
  onShareHabitLink?: (handle: string) => Promise<boolean>;
  onWatchAdaptiveRun: (entry: OnlineAdaptiveEntry) => void;
  onWatchDailyEntry: (entry: DailyEntry) => void;
  onRaceDailyEntry: (entry: DailyEntry) => void;
  onCopyDailyResult?: (cardText: string) => Promise<boolean>;
  onShareInviteLink: () => Promise<boolean>;
  onOpenProfileSetup: () => void;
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

export function OnlineHubModal({
  initialTab = "rivals",
  seed,
  myProfile,
  hasCreatedProfile,
  isAdvancedUnlocked = false,
  dailyAttemptToday = null,
  dailyShareCard = null,
  streakCurrent,
  streakBest,
  streakHistory,
  myDailyBest,
  players,
  playersStatus,
  loadingPlayers,
  adaptiveRuns,
  adaptiveStatus,
  loadingAdaptive,
  dailyLeaderboard,
  loadingDaily,
  searchQuery,
  onSearchChange,
  onInspectPlayer,
  onChallengePlayer,
  onChallengeHabit,
  onShareHabitLink,
  onWatchAdaptiveRun,
  onWatchDailyEntry,
  onRaceDailyEntry,
  onCopyDailyResult,
  onShareInviteLink,
  onOpenProfileSetup,
  onPlayDaily,
  onClose,
}: OnlineHubModalProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedHabitHandle, setCopiedHabitHandle] = useState<string | null>(null);
  const [copiedDailyCard, setCopiedDailyCard] = useState(false);

  const days = lastSevenUtcDates(seed);
  const doneSet = new Set(streakHistory);

  const effectiveStatus: OnlineConnectionStatus =
    playersStatus === "live" || adaptiveStatus === "live" || dailyLeaderboard?.status === "live"
      ? "live"
      : playersStatus === "unconfigured" || adaptiveStatus === "unconfigured"
        ? "unconfigured"
        : "offline";

  const statusPill =
    effectiveStatus === "live"
      ? { label: "LIVE · SUPABASE", cls: "live" }
      : effectiveStatus === "unconfigured"
        ? { label: "SUPABASE NOT LINKED", cls: "setup" }
        : { label: "OFFLINE", cls: "offline" };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="sheet-card online-hub-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="online-hub-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 id="online-hub-title" className="sheet-title" style={{ margin: 0 }}>
                Online Arena
              </h2>
              <span className={`conn-pill ${statusPill.cls}`}>{statusPill.label}</span>
            </div>
            <p className="sheet-subtitle">
              Real players only · Challenge any friend&apos;s learned Ghost playstyle
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close Online Arena"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {/* Invite & Profile Banner */}
        {!hasCreatedProfile ? (
          <div className="setup-callout">
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>Claim your handle to go live</div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                Publish your Ghost Brain so friends on iOS &amp; Android can challenge your style.
              </div>
            </div>
            <button
              type="button"
              className="mini-pill-btn accent"
              onClick={() => {
                onClose();
                onOpenProfileSetup();
              }}
            >
              <User size={13} />
              Create Profile
            </button>
          </div>
        ) : (
          <div className="invite-strip">
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <AvatarSigil glyph={myProfile.avatarGlyph} hue={myProfile.avatarHue} size={34} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  @{myProfile.handle}{" "}
                  <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                    · {myProfile.ghostWins}W–{myProfile.ghostLosses}L Ghost
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>
                  Share one link — friends play on iOS, Android &amp; Desktop
                </div>
              </div>
            </div>
            <div style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
              {onShareHabitLink && (
                <button
                  type="button"
                  className="mini-pill-btn"
                  data-testid="hub-copy-habit-challenge-btn"
                  onClick={async () => {
                    const ok = await onShareHabitLink(myProfile.handle);
                    if (ok) {
                      setCopiedHabitHandle(myProfile.handle);
                      window.setTimeout(() => setCopiedHabitHandle(null), 1800);
                    }
                  }}
                >
                  {copiedHabitHandle === myProfile.handle ? (
                    <Check size={13} />
                  ) : (
                    <Link2 size={13} />
                  )}
                  {copiedHabitHandle === myProfile.handle ? "Copied!" : "Habit Link"}
                </button>
              )}
              <button
                type="button"
                className="mini-pill-btn accent"
                onClick={async () => {
                  const ok = await onShareInviteLink();
                  if (ok) {
                    setCopiedInvite(true);
                    window.setTimeout(() => setCopiedInvite(false), 1800);
                  }
                }}
              >
                {copiedInvite ? <Check size={13} /> : <Share2 size={13} />}
                {copiedInvite ? "Copied!" : "Invite"}
              </button>
            </div>
          </div>
        )}

        {/* Tab Bar */}
        <div className="tab-bar" role="tablist" aria-label="Online Arena sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "rivals"}
            className={`tab-btn ${tab === "rivals" ? "active" : ""}`}
            onClick={() => setTab("rivals")}
          >
            <Users size={13} style={{ display: "inline", marginRight: 5 }} />
            Rivals
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "global"}
            className={`tab-btn ${tab === "global" ? "active" : ""}`}
            onClick={() => setTab("global")}
          >
            <Globe size={13} style={{ display: "inline", marginRight: 5 }} />
            Global
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "daily"}
            className={`tab-btn ${tab === "daily" ? "active" : ""}`}
            onClick={() => setTab("daily")}
          >
            <Trophy size={13} style={{ display: "inline", marginRight: 5 }} />
            Daily #{dailyNumber(seed)}
          </button>
        </div>

        {/* Supabase Unconfigured Notice (Honest, Zero Mock Data) */}
        {effectiveStatus === "unconfigured" && (
          <div className="supabase-notice">
            <Database size={16} color="var(--prism)" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 12.5 }}>
                Connect Supabase to unlock live online leaderboards
              </div>
              <div
                style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2, lineHeight: 1.45 }}
              >
                Run <code>docs/supabase-schema.sql</code> in Supabase SQL Editor and set{" "}
                <code>VITE_SUPABASE_URL</code> + <code>VITE_SUPABASE_ANON_KEY</code>. Zero fake bots
                are shown here — you can still spar your own learned Ghost below!
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: RIVALS (REAL PLAYERS & GHOST CHALLENGES) */}
        {tab === "rivals" && (
          <div className="option-list" style={{ gap: 8 }}>
            <div className="search-input-wrap">
              <Search size={14} color="var(--muted)" />
              <input
                id="rival-search-input"
                name="rivalSearch"
                type="text"
                autoComplete="off"
                aria-label="Search real players by handle"
                className="search-input"
                placeholder="Search real players by @handle..."
                value={searchQuery}
                onChange={(e) =>
                  onSearchChange(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 14))
                }
              />
            </div>

            {/* Always-available Self Sparring Card */}
            <div className="rival-card self-spar">
              <AvatarSigil glyph={myProfile.avatarGlyph} hue={myProfile.avatarHue} size={36} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>Mirror Duel · Your Own Ghost</div>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>
                  {isAdvancedUnlocked
                    ? `${ARCHETYPE_META[myProfile.brain.archetype]?.name ?? "Fresh Signal"} · Lv.${myProfile.ghostLevel} · `
                    : ""}
                  Target {Math.max(120, myProfile.bestAdaptiveScore)} pts
                </div>
                <div className="rival-habit-line">{deriveFriendHabitSummary(myProfile.brain)}</div>
              </div>
              <button
                type="button"
                className="mini-pill-btn accent"
                onClick={() => {
                  onChallengePlayer(myProfile);
                  onClose();
                }}
              >
                <Swords size={13} />
                Spar
              </button>
            </div>

            {loadingPlayers ? (
              <div className="empty-mini-card">Loading real players from Supabase…</div>
            ) : players.length > 0 ? (
              players.map((player) => {
                const arch = ARCHETYPE_META[player.archetype] ?? ARCHETYPE_META.uncalibrated;
                const habitSummary = deriveFriendHabitSummary(player.brain);
                return (
                  <div
                    key={player.id}
                    className={`rival-card ${player.isCurrentUser ? "mine" : ""}`}
                  >
                    <button
                      type="button"
                      className="rival-card-main"
                      onClick={() => onInspectPlayer(player)}
                    >
                      <AvatarSigil glyph={player.avatarGlyph} hue={player.avatarHue} size={36} />
                      <div style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
                        <div className="rival-name-row">
                          <strong>@{player.handle}</strong>
                          {isAdvancedUnlocked && (
                            <span className="ghost-lv-pill sm">Lv.{player.ghostLevel}</span>
                          )}
                          {player.isCurrentUser && <span className="you-pill">YOU</span>}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                          {isAdvancedUnlocked ? `${arch.shortName} · ` : ""}
                          {player.bestAdaptiveScore} pts · {player.ghostWins}W–{player.ghostLosses}L
                        </div>
                        <div className="rival-habit-line" data-testid="friend-habit-summary">
                          {habitSummary}
                        </div>
                      </div>
                    </button>
                    <div className="rival-card-actions">
                      {onShareHabitLink && (
                        <button
                          type="button"
                          className="mini-pill-btn"
                          title={`Copy Habit Duel link for @${player.handle}`}
                          aria-label={`Copy Habit Challenge link for ${player.handle}`}
                          data-testid={`copy-habit-link-${player.handle}`}
                          onClick={async () => {
                            const ok = await onShareHabitLink(player.handle);
                            if (ok) {
                              setCopiedHabitHandle(player.handle);
                              window.setTimeout(() => setCopiedHabitHandle(null), 1800);
                            }
                          }}
                        >
                          {copiedHabitHandle === player.handle ? (
                            <Check size={13} />
                          ) : (
                            <Link2 size={13} />
                          )}
                        </button>
                      )}
                      {onChallengeHabit && (
                        <button
                          type="button"
                          className="mini-pill-btn"
                          title={`Habit Duel vs @${player.handle}`}
                          aria-label={`Habit Duel ${player.handle}'s Ghost`}
                          data-testid={`habit-duel-btn-${player.handle}`}
                          onClick={() => {
                            onChallengeHabit(player);
                            onClose();
                          }}
                        >
                          <Ghost size={13} />
                          Habit
                        </button>
                      )}
                      <button
                        type="button"
                        className="mini-pill-btn accent"
                        aria-label={`Challenge ${player.handle}'s Ghost`}
                        onClick={() => {
                          onChallengePlayer(player);
                          onClose();
                        }}
                      >
                        <Swords size={13} />
                        Fight
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="empty-mini-card">
                {searchQuery
                  ? `No player matching "@${searchQuery}" yet.`
                  : effectiveStatus === "live"
                    ? "No online rivals yet — finish a run and share your invite link with friends!"
                    : "Once Supabase is connected, every friend who plays appears here with their live Ghost Brain."}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: GLOBAL ADAPTIVE LEADERBOARD */}
        {tab === "global" && (
          <div className="option-list" style={{ gap: 8 }}>
            <div className="rules-reset-banner" data-testid="rules-version-banner">
              <strong>Rules v{RULES_VERSION} Fresh Rankings</strong>
              <span>The Read + Near-Miss Pot active · prior scores separated</span>
            </div>
            {loadingAdaptive ? (
              <div className="empty-mini-card">Loading verified Adaptive Hunt runs…</div>
            ) : adaptiveRuns.length > 0 ? (
              adaptiveRuns.slice(0, 12).map((entry, idx) => (
                <div key={entry.id} className={`lb-row ${entry.isCurrentUser ? "mine" : ""}`}>
                  <span className="lb-rank">#{idx + 1}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <AvatarSigil glyph={entry.avatarGlyph} hue={entry.avatarHue} size={28} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 13,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        @{entry.handle}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        {entry.signals} sig · ×{entry.peakFlow} · {entry.turns}t
                      </div>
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
                        onWatchAdaptiveRun(entry);
                        onClose();
                      }}
                    >
                      <Film size={13} />
                    </button>
                    <button
                      type="button"
                      className="mini-pill-btn"
                      title={`Challenge @${entry.handle}'s Ghost`}
                      aria-label={`Challenge ${entry.handle}'s Ghost`}
                      onClick={() => {
                        onChallengePlayer({
                          id: entry.playerId,
                          handle: entry.handle,
                          avatarGlyph: entry.avatarGlyph,
                          avatarHue: entry.avatarHue,
                          bio: "",
                          archetype: entry.archetype,
                          ghostLevel: Math.max(1, Math.min(20, Math.round(entry.score / 80) + 1)),
                          brain: entry.brainSnapshot,
                          runsCount: Math.max(1, entry.brainSnapshot.runsAnalyzed),
                          bestAdaptiveScore: entry.score,
                          bestDailyScore: 0,
                          ghostWins: 0,
                          ghostLosses: 0,
                          rivalWins: 0,
                          createdAt: entry.createdAt,
                          updatedAt: entry.createdAt,
                        });
                        onClose();
                      }}
                    >
                      <Swords size={13} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-mini-card">
                {effectiveStatus === "live"
                  ? "No runs submitted yet — finish a Flow run to claim #1!"
                  : "Connect Supabase to publish and compare global scores."}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DAILY #N (HUMAN-ONLY VERIFIED BOARD + COZY STREAK) */}
        {tab === "daily" && (
          <div className="option-list" style={{ gap: 10 }}>
            {/* Cozy Streak Calendar */}
            <div className="streak-card">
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
                  <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                    (best {streakBest})
                  </span>
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    color: "var(--player)",
                  }}
                >
                  Today: {myDailyBest} pts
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
                Same UTC gems for everyone · 1 counted attempt per day · 1-day grace streak
              </div>
            </div>

            {dailyAttemptToday && dailyShareCard && (
              <div className="daily-share-card-box" data-testid="daily-hub-share-box">
                <div className="daily-share-card-head">
                  <span className="field-label">DAILY ATTEMPT COMPLETE · PRACTICE MODE</span>
                  <span className="daily-counted-tag">
                    {dailyAttemptToday.score.toLocaleString()} pts locked
                  </span>
                </div>
                <pre className="daily-share-card-pre" data-testid="daily-hub-share-card">
                  {dailyShareCard}
                </pre>
                <button
                  type="button"
                  className="secondary-cta"
                  data-testid="hub-copy-daily-result-btn"
                  onClick={async () => {
                    const ok = onCopyDailyResult ? await onCopyDailyResult(dailyShareCard) : false;
                    if (ok) {
                      setCopiedDailyCard(true);
                      window.setTimeout(() => setCopiedDailyCard(false), 1800);
                    }
                  }}
                >
                  {copiedDailyCard ? <Check size={15} /> : <Copy size={15} />}
                  {copiedDailyCard ? "Copied Result!" : "Copy Result"}
                </button>
              </div>
            )}

            <div className="rules-reset-banner" data-testid="daily-rules-version-banner">
              <strong>Rules v{RULES_VERSION} Fresh Rankings</strong>
              <span>The Read + Near-Miss Pot active · prior scores separated</span>
            </div>

            <div className="field-label-row">
              <span
                className="field-label"
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <Trophy size={13} color="var(--player)" />
                TODAY&apos;S VERIFIED HUMANS ({dailyLeaderboard?.totalRuns ?? 0})
              </span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>{seed} UTC</span>
            </div>

            {loadingDaily ? (
              <div className="empty-mini-card">Checking today&apos;s verified runs…</div>
            ) : dailyLeaderboard && dailyLeaderboard.topRuns.length > 0 ? (
              dailyLeaderboard.topRuns.slice(0, 10).map((entry, idx) => (
                <div key={entry.id} className={`lb-row ${entry.isCurrentUser ? "mine" : ""}`}>
                  <span className="lb-rank">#{idx + 1}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <AvatarSigil
                      glyph={entry.avatarGlyph ?? "diamond"}
                      hue={entry.avatarHue ?? 184}
                      size={26}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 13,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        @{entry.handle}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        {entry.signals} sig · ×{entry.peakFlow} · {entry.turns}t
                      </div>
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
                        onWatchDailyEntry(entry);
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
                        onRaceDailyEntry(entry);
                        onClose();
                      }}
                    >
                      <Ghost size={13} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-mini-card">
                No human runs posted for Daily #{dailyNumber(seed)} yet — be the first to set
                today&apos;s benchmark!
              </div>
            )}

            <button
              type="button"
              className="primary-cta"
              onClick={() => {
                onPlayDaily();
                onClose();
              }}
            >
              <CalendarDays size={16} />
              {dailyAttemptToday ? "Practice Today's Grid" : "Play Today's Grid"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
