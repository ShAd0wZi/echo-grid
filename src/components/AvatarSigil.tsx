import type { CSSProperties } from "react";
import type { AvatarGlyph } from "../engine/playerModel";

type AvatarSigilProps = {
  glyph: AvatarGlyph;
  hue: number;
  size?: number;
  className?: string;
};

export function AvatarSigil({ glyph, hue, size = 34, className = "" }: AvatarSigilProps) {
  const safeHue = Math.max(0, Math.min(360, Number.isFinite(hue) ? hue : 184));
  const style = {
    width: size,
    height: size,
    "--sigil-color": `oklch(0.76 0.17 ${safeHue})`,
    "--sigil-fill": `oklch(0.76 0.17 ${safeHue} / 18%)`,
    "--sigil-glow": `oklch(0.76 0.17 ${safeHue} / 35%)`,
  } as CSSProperties;

  return (
    <span className={`avatar-sigil ${className}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={Math.round(size * 0.64)} height={Math.round(size * 0.64)}>
        {glyph === "diamond" && (
          <>
            <polygon
              points="20,4 36,20 20,36 4,20"
              fill="var(--sigil-fill)"
              stroke="var(--sigil-color)"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <polygon points="20,13 27,20 20,27 13,20" fill="var(--sigil-color)" />
          </>
        )}
        {glyph === "orbit" && (
          <>
            <circle
              cx="20"
              cy="20"
              r="14"
              fill="var(--sigil-fill)"
              stroke="var(--sigil-color)"
              strokeWidth="2.4"
              strokeDasharray="6 4"
            />
            <circle cx="20" cy="20" r="5.5" fill="var(--sigil-color)" />
            <circle cx="31" cy="12" r="3" fill="var(--sigil-color)" />
          </>
        )}
        {glyph === "prism" && (
          <>
            <polygon
              points="20,5 35,32 5,32"
              fill="var(--sigil-fill)"
              stroke="var(--sigil-color)"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <polygon points="20,16 26,27 14,27" fill="var(--sigil-color)" />
          </>
        )}
        {glyph === "wave" && (
          <>
            <path
              d="M 5 16 Q 12.5 6 20 16 T 35 16"
              fill="none"
              stroke="var(--sigil-color)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M 5 25 Q 12.5 15 20 25 T 35 25"
              fill="none"
              stroke="var(--sigil-color)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeOpacity="0.65"
            />
          </>
        )}
        {glyph === "hex" && (
          <>
            <polygon
              points="20,4 34,12 34,28 20,36 6,28 6,12"
              fill="var(--sigil-fill)"
              stroke="var(--sigil-color)"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <circle cx="20" cy="20" r="5" fill="var(--sigil-color)" />
          </>
        )}
        {glyph === "crown" && (
          <>
            <polygon
              points="6,30 9,12 16,20 20,9 24,20 31,12 34,30"
              fill="var(--sigil-fill)"
              stroke="var(--sigil-color)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <line
              x1="7"
              y1="34"
              x2="33"
              y2="34"
              stroke="var(--sigil-color)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
    </span>
  );
}
