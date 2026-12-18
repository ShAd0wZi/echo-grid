import { useState } from "react";
import { Activity, Check, Copy, Download, Trash2 } from "lucide-react";
import {
  buildPlaytestTelemetryExport,
  summarizePlaytestTelemetry,
  type PlaytestTelemetryStore,
} from "../engine/storage";

type PlaytestTelemetryPanelProps = {
  telemetry: PlaytestTelemetryStore;
  onClear: () => void;
};

export function PlaytestTelemetryPanel({ telemetry, onClear }: PlaytestTelemetryPanelProps) {
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState(false);
  const summary = summarizePlaytestTelemetry(telemetry);
  const isEmpty = summary.totalRuns === 0 && summary.replayClicks === 0;

  const handleCopy = async () => {
    const json = buildPlaytestTelemetryExport(telemetry);
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExport = () => {
    const json = buildPlaytestTelemetryExport(telemetry);
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `echo-grid-playtest-r${summary.rulesVersion}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setExported(true);
      window.setTimeout(() => setExported(false), 1800);
    } catch {
      // Fallback to clipboard if download URL creation fails
      void handleCopy();
    }
  };

  return (
    <div className="telemetry-panel" data-testid="playtest-telemetry-panel">
      <div className="telemetry-head">
        <span
          className="field-label"
          style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
        >
          <Activity size={12} color="var(--player)" />
          PLAYTEST TELEMETRY · r{summary.rulesVersion}
        </span>
        <span className="telemetry-meta">
          {summary.totalRuns} run{summary.totalRuns === 1 ? "" : "s"} · {summary.replayClicks}{" "}
          replay{summary.replayClicks === 1 ? "" : "s"}
        </span>
      </div>

      <div className="telemetry-grid">
        <div className="telemetry-stat">
          <strong>{summary.medianScore.toLocaleString()}</strong>
          <span>Med Score</span>
        </div>
        <div className="telemetry-stat">
          <strong>{summary.medianGemsBanked}</strong>
          <span>Med Gems</span>
        </div>
        <div className="telemetry-stat">
          <strong>
            +{summary.totalPotBanked}/-{summary.totalPotLost}
          </strong>
          <span>Pot Bank/Lost</span>
        </div>
        <div className="telemetry-stat">
          <strong>{summary.maxPotObserved}</strong>
          <span>Max Pot</span>
        </div>
        <div className="telemetry-stat">
          <strong>{summary.readAccuracyPct !== null ? `${summary.readAccuracyPct}%` : "—"}</strong>
          <span>Read Acc</span>
        </div>
        <div className="telemetry-stat">
          <strong>{summary.replayRatePct !== null ? `${summary.replayRatePct}%` : "—"}</strong>
          <span>Replay %</span>
        </div>
      </div>

      <div className="telemetry-actions">
        <button
          type="button"
          className="mini-pill-btn"
          aria-label="Copy telemetry JSON"
          onClick={handleCopy}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy JSON"}
        </button>
        <button
          type="button"
          className="mini-pill-btn"
          aria-label="Export telemetry JSON"
          onClick={handleExport}
        >
          {exported ? <Check size={12} /> : <Download size={12} />}
          {exported ? "Exported" : "Export JSON"}
        </button>
        <button
          type="button"
          className="mini-pill-btn"
          aria-label="Clear telemetry"
          disabled={isEmpty}
          onClick={onClear}
        >
          <Trash2 size={12} />
          Clear
        </button>
      </div>
    </div>
  );
}
