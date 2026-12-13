# Echo Grid: Neon Survival

Build the frontend for my game Echo Grid. Ignore the backend. You have free will to change anything as long as the functional rules stay the same. Imagine you're making it for yourself to play.

Here's the clean blueprint for Echo Grid.

Frontend (React + Vite + TypeScript + PWA)

Keep the frontend dead simple—no heavy canvas engines like Phaser or PixiJS. A 6x6 grid is 36 divs; CSS Grid + hardware-accelerated transforms will run at a locked 60fps on any phone without draining your battery.

1. Project Setup & Offline Shell

Stack: Vite + React + TypeScript + Tailwind CSS + vite-plugin-pwa.

PWA Config: Set "display": "standalone" and "orientation": "portrait" in your web manifest, and configure Workbox via vite-plugin-pwa to precache all JS, CSS, and HTML assets. Once you open the deployed link once and hit Add to Home Screen, it runs 100% offline forever.

Anti-Browser-Annoyance CSS: Lock the viewport on html, body with overscroll-behavior: none, touch-action: none, and user-select: none. If you skip this, swiping down mid-run will trigger pull-to-refresh.

2. Pure Game Engine (src/engine/echoGrid.ts)

Keep all game rules completely out of React components so they can be tested—and the exact same file reused on the backend later.

Seeded RNG: Never use Math.random(). Write a 10-line deterministic PRNG like Mulberry32 seeded with a string/timestamp, so target spawns are reproducible for replays and daily challenges.

Core State:
- turn: number
- player: { x: number, y: number }
- history: Array<{ x: number, y: number }> (move log)
- moves: string (compact string like "UUDLRR..." for tiny storage/replays)
- target: { x: number, y: number }
- score: number
- status: 'idle' | 'playing' | 'dead'

Derived Ghosts (Zero AI Needed): Don't store ghosts in state—calculate them on the fly from history. A new ghost spawns every 10 turns; active ghosts are simply history[turn - 10], history[turn - 20], history[turn - 30], etc.

Collision Edge Case: Check two death conditions on every step: (1) landing on the same tile as a ghost after both move, and (2) head-on swaps (you move A→B on the exact same turn a ghost moves B→A).

3. Controls & Mobile Feel

Swipe Handler: Attach onTouchStart and onTouchEnd to the full screen (not just the grid, so the thumb never blocks the board). Calculate dx and dy, require a minimum ~25px deadzone to ignore accidental taps, and take the dominant axis as U, D, L, or R.

Desktop Fallback: Arrow keys / WASD via keydown.

Zero-Asset Juice (src/engine/sound.ts): Use the Web Audio API (AudioContext + OscillatorNode) to synthesize a crisp low click on moves, a rising chirp when grabbing a target, a glitchy bass hum when a new ghost spawns, and a short crunch on death. No MP3 files. Pair it with a 150ms CSS keyframe screen-shake on death and a zero-delay "Tap Anywhere to Restart" overlay.

Decisions agreed in chat:
- Walls: swiping into a wall is ignored. No turn passes and ghosts don't advance; play a small bump animation.
- Targets: spawn on a free tile at least 2 steps (Manhattan) from the player, never on a ghost or on a tile a ghost will step onto next turn.
- Daily Challenge mode included: seed = today's date, same for everyone; best daily score tracked separately from endless. Best scores saved in localStorage.
- Look: neon glitch. Near-black board with faintly glowing tiles, bright cyan player, magenta ghosts that fade with age (newest most solid), with a scanline/flicker glitch when a ghost spawns.
- UI additions (no rule changes): a ghost countdown ring showing turns until the next echo; a faint marker on the tile each ghost will move to next; a short fading trail of the player's last 2–3 tiles; a death run summary (score, turns survived, ghosts active, best score) and a red flash on the tile that killed you.
- Screens: Title (logo, "Swipe to start", Endless/Daily, best scores, mute toggle) → Game (board centered, slim header with score, turn, ghost ring) → Death overlay.
- Mobile details: unlock AudioContext on the first touch (iOS); navigator.vibrate on Android where supported, no-op elsewhere; softer shake under prefers-reduced-motion; safe-area padding for notch/home bar.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/41089f8b-7dc8-4f4e-b55a-cdb83c00c81e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
