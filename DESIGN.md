---
name: "Echo Grid — Playable Score"
description: "A cobalt, warm-paper playable score that makes every move and hunter commitment legible."
colors:
  score-paper: "#f1ead8"
  paper-surface: "#f8f2e3"
  paper-elevated: "#fffaf0"
  arena-cobalt: "#1d347f"
  tile-cobalt: "#263d9a"
  tile-edge: "#4960b4"
  ink: "#18244c"
  muted-ink: "#4f5c80"
  staff-line: "#c7bfae"
  player-red: "#b83f2c"
  player-on-red: "#fff8e9"
  echo-mint: "#a5ddc8"
  signal-gold: "#e7bd4c"
  signal-ink: "#76570f"
  prism-blue: "#2d56a9"
  danger-red: "#c74232"
  phantom-lilac: "#d3c1ff"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.035em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.45
  counter:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "tabular-nums"
rounded:
  hairline: "1px"
  micro: "3px"
  control: "4px"
  compact: "6px"
  sheet: "8px"
  arena: "10px"
  player: "10px"
  pill: "99px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "30px"
components:
  primary-cta:
    backgroundColor: "{colors.player-red}"
    textColor: "{colors.player-on-red}"
    typography: "{typography.headline}"
    rounded: "{rounded.control}"
    padding: "12px 18px"
    height: "48px"
  secondary-cta:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
    height: "44px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.compact}"
    size: "44px"
  mode-pill:
    backgroundColor: "transparent"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.hairline}"
    padding: "8px 11px 6px"
    height: "42px"
  sheet-card:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "clamp(20px, 3vw, 30px)"
  score-hud:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.ink}"
    rounded: "{rounded.micro}"
    padding: "16px"
  board:
    backgroundColor: "{colors.paper-elevated}"
    rounded: "{rounded.sheet}"
    padding: "12px"
  dpad-button:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    size: "44px"
---

# Design System: Echo Grid — Playable Score

## Overview
**Creative North Star: "The Printed Performance"**

Playable Score turns a live run into a legible musical sheet: the cobalt arena is the stage, warm paper panels carry score-critical information, and small marks show commitments before the next move resolves. The visual language is quiet enough for repeated turns but animated enough to make banking, grazing, and danger feel immediate.

The build favors a direct spot-color system over atmospheric illustration. Arena, score, intent, and counters keep separate jobs, with condensed headings for quick scanning and highly readable prose for instructions. The page is a responsive score sheet, not a poster or a dense analytics dashboard.

**Key Characteristics:**
- Cobalt arena with warm score-paper information surfaces
- Plain-language hunter intent aligned beside the board
- Condensed display headings and real tabular counters
- Fine staff-like rules, measured gaps, and restrained tonal elevation
- Reusable motion cues for committed moves, charges, and score changes

## Colors
The default "Playable Score" world uses warm paper against a saturated cobalt arena, with signal red for the player and action, gold for charged Flow, mint for Echo commitment, and blue for Prism.

### Primary
- **Player Red** (`#b83f2c`): Player identity, primary actions, active mode, selection, and focus. Its warm paper foreground is Player On Red.
- **Arena Cobalt** (`#1d347f`): The full playable arena field.
- **Tile Cobalt** (`#263d9a`): Grid cells in the default world.

### Secondary
- **Signal Gold** (`#e7bd4c`): Charged or hot Flow states and immediate positive feedback.
- **Echo Mint** (`#a5ddc8`): Committed Echo intent and calm resonance.
- **Prism Blue** (`#2d56a9`): Charge, shield, or precision states.
- **Danger Red** (`#c74232`): Lethal cells and loss states.

### Neutral
- **Score Paper** (`#f1ead8`): Page ground.
- **Paper Surface** (`#f8f2e3`): Cards, controls, and compact readouts.
- **Paper Elevated** (`#fffaf0`): HUD, board surround, sheets, and elevated surfaces.
- **Ink** (`#18244c`): Primary text.
- **Muted Ink** (`#4f5c80`): Secondary text and inactive controls.
- **Staff Line** (`#c7bfae`): Dividers and resting borders.
- **Phantom Lilac** (`#d3c1ff`): Friend or Daily ghost representation.

The alternate themes—Paper & Ink, Kyoto Matcha, Alto Dusk, Porcelain, Solar Aurora, Phosphor Vector, and Eclipse Gold—replace the full role palette through theme variables. Preserve role meaning across themes; do not substitute an accent solely by appearance.

**The Role-First Rule.** A spot color belongs to a game meaning (player, Echo, Signal, Prism, danger), never to decoration.

## Typography
**Display / Body / Label-Mono Fonts:** Barlow Condensed 500–700 for compact headings and labels, Atkinson Hyperlegible 400–700 for prose and controls, and JetBrains Mono 400–700 for counters and technical status.

### Hierarchy
- **Display** (Barlow Condensed, 21px, weight 700, 1 line-height, 0.035em tracking): Brand and compact HUD labels.
- **Headline** (Barlow Condensed, 28px, weight 700, 1.1 line-height, -0.01em tracking): Sheet titles and high-priority actions.
- **Body** (Atkinson Hyperlegible, 16px, weight 400, 1.45 line-height): Instructions and general copy.
- **Label** (Atkinson Hyperlegible, 12px, weight 600, 1.45 line-height): Mode and control labels.
- **Counter** (JetBrains Mono, 12px, weight 600, tabular-nums): Score-adjacent values, turns, Read results, and badges.

The score can scale down sharply, but counter content stays tabular and monospace so the sheet does not visually jump.

**The Counter Exception Rule.** Tabular numerals are reserved for real counters and state; they are not used as decorative type.

## Layout
The shell is a full-viewport score sheet (`100dvh`) with safe-area-aware 12–20px outer breathing room and overflow intentionally hidden. Desktop keeps a slim top rail, the board largest in the center, a compact right-side HUD and intent/read stack, and the D-pad within reach. The board uses the largest available square, capped at 820px; the arena itself caps at 1440px.

Desktop centers a board-plus-side grid, with the score HUD and labeled hunter-intent readout kept close to the playfield. Portrait at 560px and below puts the board first, followed by the score HUD, tutorial, hunter intent, Read strip, status, and optional D-pad. Landscape phones below 560px keep the board and compact side HUD in two columns. Spacing clusters repeat around 6–12px for control density and 16–20px for section/card breathing room.

**The Board-First Rule.** Hunter intent is plainly labeled next to the board on desktop and immediately after the board on mobile; mode, profile, and settings never become the first reading target during play.

## Elevation & Depth
Playable Score is primarily tonal and flat. Surfaces separate by paper elevation, borders, and cobalt framing rather than broad ambient shadows. The board carries the soft structural shadow `0 22px 48px #13204a35`; sheets and overlays carry `0 24px 60px #101a3c35`. Toasts use the sheet shadow. Other controls use borders or color mixing, not shadows.

**No Floating Chrome Rule.** Shifts in surface role come from measured tonal differences and borders; hard offset shadows and glossy card stacks are not part of this world.

## Shapes
The system is predominantly orthogonal: arena 10px, board and sheets 8px, compact cards 4px, tile centers 1px, and icon controls 6px. Player and Echo entities use small, rounded squares, diamonds, and rings rather than decorative illustration. Pills are used only for compact status, toasts, and secret/unlock marks.

The board is a square and cells remain nearly square: 3px desktop gaps and 2px phone gaps over a dynamic 6-column grid. Borders stay fine and single; dashed borders mean telegraphs, wrap-active states, or transient commitment.

**The Mark Rule.** A rounded rectangle or ring is a state mark; it must correspond to an entity or action, not act as generic decoration.

## Components
**Primary CTA.** A full-width Player Red action with Player On Red text, 48px minimum height, 4px corners, and an 18/12px text-to-padding relationship. It brightens on hover and compresses to 98% on active press.

**Secondary CTA.** A 44px warm-surface control with a 1px staff-line border, 4px radius, and Player Red on hover.

**Icon Button.** 44px with a 6px radius, transparent resting fill, and a 1px line or elevated surface on hover; active press scales to 95%. The mobile dock remains at least 36–44px according to viewport width.

**Mode and Tab Pills.** Flat, square-ended controls with a 3px bottom-rule indicator. Active text and rule use Player Red; inactive text uses Muted Ink.

**HUD Strip.** A compact elevated paper panel with 16px desktop padding and 9–10px phone padding. It groups score, pot, Flow, shields, charge, rewind, and ghost cadence into one measured readout.

**Score Board.** A paper-elevated surround containing the cobalt tile grid, living entities, telegraph marks, and kinetic ribbons. It uses a soft structural shadow and exposes dashed/warning borders only for active mechanics.

**Read and Status Strip.** A warm-surface 28px+ strip with 4px corners for plain-language predictor results and game status.

**Sheet / Modal.** Warm-elevated 8px card, 540px max width, 88dvh / 720px max height, 18px component gap, and the sheet shadow. On open, it enters with a 220ms upward easing animation.

**D-pad.** A three-column 52×48px desktop grid and 44×44px phone grid, with 4px controls and a distinct Player Red-tinted center Pulse action.

**Inputs.** 44px warm-elevated fields with 1px line borders and 4px corners. Focus is a 3px Player Red ring with 3px offset.

## Do's and Don'ts
### Do:
- **Do** keep the arena largest and central, with HUD and hunter intent tied directly to the board.
- **Do** use warm paper surfaces over the cobalt arena for play-critical information.
- **Do** use Barlow Condensed for labels and sheet titles, Atkinson Hyperlegible for prose, and JetBrains Mono for counters.
- **Do** use fine borders, small radii, and the two structural shadows already in the theme system.
- **Do** preserve a 44px minimum for primary touch targets and safe-area-aware edge padding.
- **Do** reduce all animation and transition duration to nearly instant under `prefers-reduced-motion`.

### Don't:
- **Don't** turn score colors into decoration or use a role color for a conflicting game state.
- **Don't** replace telegraph patterns with unlabeled glyph-only state.
- **Don't** add hard offset shadows, glossy gradients, or poster-scale display type to the board.
- **Don't** place a dashboard, ad, or modal between the player and the active turn.
- **Don't** use compact labels or counters as decorative typography.
