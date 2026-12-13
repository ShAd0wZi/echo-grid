import type { CSSProperties } from "react";
import {
  ALL_ACTIONS,
  getDangerMap,
  getEchoTrail,
  sameTile,
  upcomingEchoSpawn,
  type Action,
  type Direction,
  type Echo,
  type GameState,
  type GridSize,
  type Point,
} from "../engine/echoGrid";

export type VisualBurst = {
  id: number;
  at: Point;
  kind: "signal" | "prism" | "pulse" | "graze" | "shield";
  label?: string;
};

type BoardStageProps = {
  game: GameState;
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
    // Break ribbon cleanly across torus wrap jumps so no weird diagonal line crosses the board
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

export function BoardStage({
  game,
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
  const dangers = interactive && game.status === "playing" ? getDangerMap(game) : null;

  // Map adjacent coordinates -> action for tap-to-move & danger halos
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

  const boardStyle = { "--grid": size } as CSSProperties;

  return (
    <div
      className={[
        "board-shell",
        game.flow >= 3 ? "flow-glow" : "",
        hasPrism ? "prism-glow" : "",
        wrap ? "wrap-active" : "",
        shaking ? "shake" : "",
      ]
        .filter(Boolean)
        .join(" ")}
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

            return (
              <button
                key={key}
                type="button"
                tabIndex={-1}
                aria-label={
                  action === "P"
                    ? "Pulse in place"
                    : action
                      ? `Move ${action}`
                      : `Tile ${x + 1}, ${y + 1}`
                }
                className={[
                  "tile-cell",
                  action ? "interactive" : "",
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
              />
            );
          })}
        </div>

        {/* Living SVG Kinetic Path Ribbons & Echo Intent Vectors */}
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
            const nextD = echo.next ? pointsToSvgPath([echo.position, echo.next], size, wrap) : "";
            const isLethalVector =
              echo.next !== null &&
              sameTile(echo.next, game.player) &&
              game.shields === 0 &&
              game.mode !== "zen";

            return (
              <g key={`vec-${echo.id}`}>
                {trailD && (
                  <path
                    d={trailD}
                    fill="none"
                    stroke="var(--echo)"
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
                    stroke={isLethalVector ? "var(--danger)" : "var(--echo)"}
                    strokeWidth={isLethalVector ? "1.45" : "1.05"}
                    strokeDasharray="1.8 1.8"
                    strokeLinecap="round"
                    strokeOpacity={isLethalVector ? "0.92" : "0.6"}
                  />
                )}
                {echo.next && (
                  <circle
                    cx={centerCoord(echo.next.x, size)}
                    cy={centerCoord(echo.next.y, size)}
                    r={isLethalVector ? "1.65" : "1.25"}
                    fill={isLethalVector ? "var(--danger)" : "var(--echo)"}
                    fillOpacity={isLethalVector ? "0.95" : "0.62"}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* Upcoming Echo Spawn Rift Telegraph (<= 2 turns before birth!) */}
        {upcoming.tile && upcoming.turnsUntil <= 2 && game.status === "playing" && (
          <div className="entity rift-entity" style={entityStyle(upcoming.tile)}>
            <span className="rift-ring" />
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

        {/* Active Signals (Keyed by ID so pickups pop cleanly instead of sliding!) */}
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

        {/* Active Echoes (Minimum opacity 0.78 — never invisible!) */}
        {game.echoes.map((echo, idx) => {
          const opacity = Math.max(0.78, 1 - idx * 0.04);
          const isFatal = game.status === "dead" && game.fatalEchoId === echo.id;
          return (
            <div
              key={`echo-${echo.id}`}
              className={[
                "entity",
                "echo-entity",
                echo.mirrored ? "mirrored" : "",
                isFatal ? "fatal" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={entityStyle(echo.position, { opacity })}
            >
              <span className={`echo-body ${echoLookClass(echo)}`}>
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

        {/* Decoupled Radial Bursts & Floating Score Popups */}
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
