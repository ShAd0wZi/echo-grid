import type { CSSProperties } from "react";
import {
  ALL_ACTIONS,
  getDangerMap,
  getEchoTrail,
  OVERDRIVE_FLOW,
  sameTile,
  upcomingEchoSpawn,
  type Action,
  type DangerInfo,
  type Direction,
  type Echo,
  type GameState,
  type GridSize,
  type Point,
} from "../engine/echoGrid";

export type VisualBurst = {
  id: number;
  at: Point;
  kind: "signal" | "prism" | "pulse" | "graze" | "shield" | "secret";
  label?: string;
};

type BoardStageProps = {
  game: GameState;
  dangerMap?: Record<Action, DangerInfo>;
  hitStop?: boolean;
  bumpDir: Direction | null;
  bumpSeq: number;
  shaking: boolean;
  bursts: VisualBurst[];
  phantomPos: Point | null;
  interactive: boolean;
  onTileAction: (action: Action) => void;
};

function entityStyle(point: Point, extra?: CSSProperties): CSSProperties {
  return {
    "--x": point.x,
    "--y": point.y,
    ...extra,
  } as CSSProperties;
}

function centerCoord(index: number, gridSize: GridSize): number {
  return ((index + 0.5) / gridSize) * 100;
}

function pointsToSvgPath(points: Point[], gridSize: GridSize, wrapGrid: boolean): string {
  if (points.length < 2) return "";
  const segments: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!pt) continue;
    const x = centerCoord(pt.x, gridSize);
    const y = centerCoord(pt.y, gridSize);
    const prev = i > 0 ? points[i - 1] : undefined;
    const jumped =
      wrapGrid &&
      prev !== undefined &&
      (Math.abs(pt.x - prev.x) > 1 || Math.abs(pt.y - prev.y) > 1);
    if (i === 0 || jumped) {
      segments.push(`M ${x.toFixed(2)} ${y.toFixed(2)}`);
    } else {
      segments.push(`L ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
  }
  return segments.join(" ");
}

function echoLookClass(echo: Echo): string {
  if (!echo.next) return "";
  const dx = echo.next.x - echo.position.x;
  const dy = echo.next.y - echo.position.y;
  if (Math.abs(dx) === 1 && dy === 0) return dx > 0 ? "look-R" : "look-L";
  if (Math.abs(dy) === 1 && dx === 0) return dy > 0 ? "look-D" : "look-U";
  return "";
}

function echoStrokeColor(echo: Echo, isLethalVector: boolean): string {
  if (isLethalVector) return "var(--danger)";
  if (echo.kind === "swift" || echo.kind === "interceptor") return "var(--prism)";
  if (echo.kind === "predictor") return "oklch(0.76 0.2 252)";
  if (echo.kind === "inverse" || echo.kind === "herder") return "oklch(0.72 0.22 296)";
  return "var(--echo)";
}

function riftBorderColor(kind: Echo["kind"]): string | undefined {
  if (kind === "swift" || kind === "interceptor") return "var(--prism)";
  if (kind === "predictor") return "oklch(0.76 0.2 252)";
  if (kind === "inverse" || kind === "herder") return "oklch(0.72 0.22 296)";
  return undefined;
}

export function BoardStage({
  game,
  dangerMap,
  hitStop = false,
  bumpDir,
  bumpSeq,
  shaking,
  bursts,
  phantomPos,
  interactive,
  onTileAction,
}: BoardStageProps) {
  const size = game.mutators.gridSize;
  const wrap = game.mutators.wrapGrid;
  const upcoming = upcomingEchoSpawn(game);
  const dangers =
    interactive && game.status === "playing" ? (dangerMap ?? getDangerMap(game)) : null;

  const tileActionMap = new Map<string, Action>();
  const tileDangerMap = new Map<string, "lethal" | "shield">();

  if (dangers) {
    for (const action of ALL_ACTIONS) {
      const info = dangers[action];
      if (!info.blocked && info.target) {
        const key = `${info.target.x},${info.target.y}`;
        tileActionMap.set(key, action);
        if (info.lethal) {
          tileDangerMap.set(key, "lethal");
        } else if (info.shieldHit && game.mode !== "zen") {
          tileDangerMap.set(key, "shield");
        }
      }
    }
  }

  const playerTrail = game.history.slice(Math.max(0, game.history.length - 6));
  const playerPathD = pointsToSvgPath(playerTrail, size, wrap);
  const hasPrism = game.signals.some((s) => s.kind === "prism");
  const isOverdrive = game.flow >= OVERDRIVE_FLOW;

  const boardStyle = { "--grid": size } as CSSProperties;
  const rivalGlowHue = game.rival ? game.rival.avatarHue : null;

  return (
    <div
      data-hit-stop={hitStop ? "true" : undefined}
      className={[
        "board-shell",
        isOverdrive ? "overdrive-glow" : game.flow >= 3 ? "flow-glow" : "",
        hasPrism ? "prism-glow" : "",
        game.mode === "rival" ? "rival-glow" : "",
        wrap ? "wrap-active" : "",
        hitStop ? "hit-stop" : "",
        shaking ? "shake" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        rivalGlowHue !== null
          ? ({ "--rival-accent": `oklch(0.76 0.18 ${rivalGlowHue})` } as CSSProperties)
          : undefined
      }
    >
      <div
        className="game-board"
        style={boardStyle}
        role="grid"
        aria-label={`Echo Grid ${size} by ${size}. Score ${game.score}. ${game.echoes.length} active echoes.`}
      >
        {/* Recessed Grid Tiles */}
        <div className="tiles-grid">
          {Array.from({ length: size * size }, (_, idx) => {
            const x = idx % size;
            const y = Math.floor(idx / size);
            const pt = { x, y };
            const key = `${x},${y}`;
            const action = tileActionMap.get(key);
            const danger = tileDangerMap.get(key);
            const isFatal = game.status === "dead" && sameTile(pt, game.player);
            const isMonolith = game.monoliths.some((m) => sameTile(m.position, pt));
            const isEchoHazard = Boolean(
              game.echoPhantom?.trailHazards.some((h) => sameTile(h, pt)),
            );

            return (
              <button
                key={key}
                type="button"
                tabIndex={-1}
                data-danger={danger ?? undefined}
                data-echo-hazard={isEchoHazard ? "true" : undefined}
                aria-label={
                  isMonolith
                    ? `Blocked monolith ${x + 1}, ${y + 1}`
                    : action === "P"
                      ? "Pulse in place"
                      : action
                        ? `Move ${action}`
                        : `Tile ${x + 1}, ${y + 1}`
                }
                className={[
                  "tile-cell",
                  action ? "interactive" : "",
                  isMonolith ? "monolith-tile" : "",
                  isEchoHazard ? "echo-trail-hazard" : "",
                  danger === "lethal" ? "danger-lethal" : "",
                  danger === "shield" ? "danger-shield" : "",
                  isFatal ? "fatal-tile" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={(e) => {
                  if (!action || !interactive) return;
                  e.stopPropagation();
                  onTileAction(action);
                }}
              >
                {danger && (
                  <span className="tile-danger-badge" aria-hidden="true">
                    <svg
                      className="tile-danger-icon"
                      data-testid="tile-danger-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 3.2L21.2 19.4a1 1 0 0 1-.87 1.5H3.67a1 1 0 0 1-.87-1.5L12 3.2z"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M12 9.4v4.7"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <circle cx="12" cy="17.2" r="1.35" fill="currentColor" />
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Living SVG Kinetic Path Ribbons & Committed Hunter / Echo Intent Vectors */}
        <svg className="ribbon-layer" viewBox="0 0 100 100" aria-hidden="true">
          {playerPathD && (
            <path
              d={playerPathD}
              fill="none"
              stroke="var(--player)"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity="0.32"
            />
          )}

          {game.echoes.map((echo) => {
            const trail = [...getEchoTrail(game, echo, 3), echo.position];
            const trailD = pointsToSvgPath(trail, size, wrap);
            const forwardPts = [
              echo.position,
              ...(echo.next ? [echo.next] : []),
              ...(echo.next2 ? [echo.next2] : []),
            ];
            const nextD = forwardPts.length >= 2 ? pointsToSvgPath(forwardPts, size, wrap) : "";

            const hitsPlayerNext =
              (echo.next !== null && sameTile(echo.next, game.player)) ||
              (echo.next2 !== null && sameTile(echo.next2, game.player));
            const isLethalVector = hitsPlayerNext && game.shields === 0 && game.mode !== "zen";
            const color = echoStrokeColor(echo, isLethalVector);

            return (
              <g key={`vec-${echo.id}`}>
                {trailD && (
                  <path
                    d={trailD}
                    fill="none"
                    stroke={color}
                    strokeWidth="0.95"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity="0.26"
                  />
                )}
                {nextD && (
                  <path
                    d={nextD}
                    fill="none"
                    stroke={color}
                    strokeWidth={isLethalVector || echo.next2 ? "1.5" : "1.1"}
                    strokeDasharray={echo.next2 ? "2.4 1.4" : "1.8 1.8"}
                    strokeLinecap="round"
                    strokeOpacity={isLethalVector || echo.next2 ? "0.94" : "0.68"}
                  />
                )}
                {echo.next && (
                  <>
                    <circle
                      cx={centerCoord(echo.next.x, size)}
                      cy={centerCoord(echo.next.y, size)}
                      r={isLethalVector ? "1.65" : "1.25"}
                      fill={color}
                      fillOpacity={isLethalVector ? "0.95" : "0.72"}
                    />
                    {echo.kind === "predictor" && (
                      <circle
                        cx={centerCoord(echo.next.x, size)}
                        cy={centerCoord(echo.next.y, size)}
                        r="3.2"
                        fill="none"
                        stroke={color}
                        strokeWidth="0.55"
                        strokeOpacity="0.58"
                      />
                    )}
                  </>
                )}
                {echo.next2 && (
                  <circle
                    cx={centerCoord(echo.next2.x, size)}
                    cy={centerCoord(echo.next2.y, size)}
                    r="1.75"
                    fill={color}
                    fillOpacity="0.95"
                  />
                )}
              </g>
            );
          })}
          {game.echoPhantom && (
            <g>
              {game.echoPhantom.trailHazards.length > 0 && (
                <path
                  d={pointsToSvgPath(
                    [...game.echoPhantom.trailHazards.slice().reverse(), game.echoPhantom.position],
                    size,
                    wrap,
                  )}
                  fill="none"
                  stroke="var(--phantom)"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity="0.45"
                />
              )}
              {game.echoPhantom.next && (
                <>
                  <path
                    d={pointsToSvgPath(
                      [game.echoPhantom.position, game.echoPhantom.next],
                      size,
                      wrap,
                    )}
                    fill="none"
                    stroke="var(--phantom)"
                    strokeWidth="1.25"
                    strokeDasharray="1.8 1.6"
                    strokeLinecap="round"
                    strokeOpacity="0.82"
                  />
                  <circle
                    cx={centerCoord(game.echoPhantom.next.x, size)}
                    cy={centerCoord(game.echoPhantom.next.y, size)}
                    r="1.45"
                    fill="var(--phantom)"
                    fillOpacity="0.86"
                  />
                </>
              )}
            </g>
          )}
        </svg>

        {/* Pending Monolith 2-Turn Telegraph */}
        {game.pendingMonolith && (
          <div
            className="entity monolith-telegraph"
            style={entityStyle(game.pendingMonolith.position)}
          >
            <span className="monolith-preview-box" />
            <span className="rift-count" style={{ color: "var(--muted)" }}>
              {game.pendingMonolith.turnsUntil}
            </span>
          </div>
        )}

        {/* Solid Shifting Monoliths */}
        {game.monoliths.map((mono) => (
          <div
            key={`mono-${mono.id}`}
            className="entity monolith-entity"
            style={entityStyle(mono.position)}
          >
            <span className="monolith-body" title="Adaptive Monolith — blocks your favorite lane">
              {mono.turnsLeft}
            </span>
          </div>
        ))}

        {/* Upcoming Echo Spawn Rift Telegraph */}
        {upcoming.tile && upcoming.turnsUntil <= 2 && game.status === "playing" && (
          <div className="entity rift-entity" style={entityStyle(upcoming.tile)}>
            <span
              className="rift-ring"
              style={
                riftBorderColor(upcoming.kind)
                  ? { borderColor: riftBorderColor(upcoming.kind) }
                  : undefined
              }
            />
            <span className="rift-count">{upcoming.turnsUntil}</span>
          </div>
        )}

        {/* Foresight Next Signal Preview */}
        {game.nextSignal && (
          <div className="entity next-signal-entity" style={entityStyle(game.nextSignal)}>
            <span className="next-signal-diamond" />
          </div>
        )}

        {/* Friend / Daily Phantom Shadow Ghost */}
        {phantomPos && (
          <div className="entity phantom-entity" style={entityStyle(phantomPos)}>
            <span className="phantom-body" />
          </div>
        )}

        {/* Active Player Echo Phantom (Race Your Echo Mode) */}
        {game.echoPhantom && (
          <div
            data-testid="echo-phantom-entity"
            className={`entity echo-phantom-entity ${
              game.status === "dead" && game.fatalEchoId === 0 ? "fatal" : ""
            }`}
            style={entityStyle(game.echoPhantom.position)}
          >
            <span className="echo-phantom-body" title="Your Echo — leaves hazard trail tiles">
              <i className="echo-eye" />
              <i className="echo-eye" />
            </span>
          </div>
        )}

        {/* Active Signals */}
        {game.signals.map((sig) => {
          const parRemaining = Math.max(0, sig.parTurns - sig.turnsSpent);
          return (
            <div
              key={`sig-${sig.id}`}
              className={`entity signal-entity ${sig.kind === "prism" ? "prism" : ""}`}
              style={entityStyle(sig.position)}
            >
              <span className="signal-halo" />
              <span className="signal-core" />
              {parRemaining > 0 && <span className="signal-par-tag">{parRemaining}</span>}
            </div>
          );
        })}

        {/* Active Echoes & Living Hunter Ghosts */}
        {game.echoes.map((echo, idx) => {
          const opacity = Math.max(0.8, 1 - idx * 0.025);
          const isFatal = game.status === "dead" && game.fatalEchoId === echo.id;
          const isCharged =
            (echo.kind === "swift" && echo.swiftCharge === 2) ||
            (echo.kind === "interceptor" && Boolean(echo.next2));
          const readAura =
            echo.kind === "predictor" && game.status === "playing"
              ? game.readState === "warning"
                ? "reading-warning"
                : game.readState === "active"
                  ? "reading-active"
                  : ""
              : "";
          return (
            <div
              key={`echo-${echo.id}`}
              className={[
                "entity",
                "echo-entity",
                echo.kind !== "standard" ? echo.kind : "",
                isCharged ? "charged" : "",
                readAura,
                echo.mirrored ? "mirrored" : "",
                isFatal ? "fatal" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={entityStyle(echo.position, { opacity })}
            >
              <span
                className={`echo-body ${echoLookClass(echo)}`}
                title={
                  echo.kind === "predictor"
                    ? "Predictor Ghost — reads your movement habits"
                    : echo.kind === "interceptor"
                      ? "Interceptor Ghost — guards signals & surges"
                      : echo.kind === "herder"
                        ? "Herder Ghost — flanks your escape lanes"
                        : echo.kind === "stalker"
                          ? "Stalker Ghost — cuts across your orbit loop"
                          : undefined
                }
              >
                <i className="echo-eye" />
                <i className="echo-eye" />
              </span>
            </div>
          );
        })}

        {/* Player Entity */}
        <div
          className={`entity player-entity ${game.status === "dead" ? "dead" : ""}`}
          style={entityStyle(game.player)}
        >
          <span key={bumpSeq} className={`player-body ${bumpDir ? `bump-${bumpDir}` : ""}`}>
            <i className="player-core" />
          </span>
        </div>

        {/* Post-Move Secret Read Guess Reveal Marker (strictly hidden prior to player's move) */}
        {game.readState === "resolved" &&
          game.lastReadReveal &&
          game.lastReadReveal.turn === game.turn && (
            <div
              data-testid="read-reveal-marker"
              className={`entity read-reveal-entity ${game.lastReadReveal.hit ? "hit" : "outsmart"}`}
              style={entityStyle(game.lastReadReveal.predictedPos)}
            >
              <span className="read-reveal-reticle" />
              <span className="read-reveal-tag">
                {game.lastReadReveal.hit
                  ? "READ!"
                  : game.lastReadReveal.predictedAction === "P"
                    ? "MISS · P"
                    : "MISSED"}
              </span>
            </div>
          )}

        {/* Decoupled Radial Bursts & Floating Callouts */}
        {bursts.map((burst) => (
          <div key={`fx-${burst.id}`} className="entity fx-entity" style={entityStyle(burst.at)}>
            <span className={`fx-ring ${burst.kind}`} />
            {burst.label && <span className={`fx-float ${burst.kind}`}>{burst.label}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
