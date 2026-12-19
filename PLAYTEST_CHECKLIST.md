# Echo Grid — Human Playtest Checklist (`HUMAN PASS` Track)

> **Two-Track Gate:** Engineering phases advance automatically on `TECH PASS` in `ROADMAP_STATUS.md`. This checklist accumulates all human-only playtesting goals, "watch 5 players without explaining" criteria, and telemetry targets across Phases 0–5 for batch human sign-off (`HUMAN PASS`).
>
> **Playtesting Rule (from `Echo Grid the road to 10 out of 10.pdf`):** Test with 5 real players per milestone; **watch them play and do not explain the rules.** Use the in-app Playtest Telemetry export (added in Phase 1) to collect objective run metrics alongside qualitative observations.

---

## Overall 10/10 Human Criteria Tracker

| Area | Target ("Reaches 10 when...") | Status |
| --- | --- | --- |
| **Idea** | A new player can explain the hook after three runs | `PENDING` |
| **Fun and balance** | Testers start another run without being asked | `PENDING` |
| **Learning ghost** | It guesses people's moves well above chance, and they notice | `PENDING` |
| **Look and clarity** | Nobody has to ask what something on screen means | `PENDING` |
| **Code and tests** | All builds pass and balance checks run on every change | `TECH PASS` *(Phases 0–5 automated)* |
| **Online** | No score is saved unless a server has replayed it | `PENDING` |

---

## Phase 0 — Fix the Base
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 1`)
- **Human Gate:** `PENDING`
- [ ] Confirm live GitHub Pages deployment (`https://shad0wzi.github.io/echo-grid/`) loads cleanly while airplane mode / offline is enabled after first visit.
- [ ] Confirm rival challenge deep-link opens cleanly on both desktop and mobile browsers without wildcard/spoof quirks.

---

## Phase 1 — Make Gems Matter (Near-Miss Pot & Telemetry)
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 2`)
- **Human Gate:** `PENDING`
- **Done When (Roadmap):** *Testers chase gems without being told why.*
- **Human Playtest Checks:**
  - [ ] Live mobile browser visual check (`390x844` & `360x800`): verify HUD score + live `POT` pill, banking/wipe animations, `Rules v2` leaderboard banners, and 2-column Playtest Telemetry panel have zero overlap/clipping, plus verify offline `sw.js` reload *(deferred from automated browser check per user directive)*.
  - [ ] Observe 5 testers playing 3+ runs without verbal hints: do they organically prioritize gems to cash in their near-miss pot?
  - [ ] Confirm players notice the pot counter next to the score, the banking animation when grabbing a gem, and the pot wiping on a hit.
  - [ ] Export local Playtest Telemetry JSON after test sessions and inspect:
    - Median gems banked per run (target: players actively collect gems rather than stalling/grazing passively).
    - Pot lost vs. pot banked ratio (players feel meaningful tension when carrying a large unbanked pot).
    - Replay/Play Again click rate (players voluntarily start another run).

---

## Phase 2 — A Ghost That Really Reads You ("The Read")
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 3`)
- **Human Gate:** `PENDING`
- **Done When (Roadmap):** *Against real players, the Predictor guesses right far more often than a random legal move would (aim for >=40% against ~25% chance), and testers can say what it knows about them.*
- **Human Playtest Checks:**
  - [ ] Live mobile browser visual check (`390x844` & `360x800`): verify `.read-strip`, Read warning/reveal markers, board spacing, and `RunSummarySheet` learned habit card fit cleanly without clipping or overflow *(deferred from automated browser check per user directive)*.
  - [ ] Observe 5 testers across 3+ runs each: do they notice the 1-turn Read warning and pause to deliberately bait/feint the Predictor?
  - [ ] Ask each tester after 3 runs: *"What did the ghost learn about you?"* — confirm they can name a real habit matching the post-run learned insight.
  - [ ] Check exported Playtest Telemetry:
    - Human Read accuracy >= 40% (vs ~25% random legal move baseline).
    - Players feel losses from other ghosts remain fair because non-Read moves stay telegraphed.

---

## Phase 3 — First Minute & Game Feel
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 3`)
- **Human Gate:** `PENDING`
- **Done When (Roadmap):** *Five first-time players reach their second run without help.*
- **Human Playtest Checks:**
  - [ ] Live mobile browser visual check (`390x844` & `360x800`): verify enlarged board sizing, hatched/icon danger tile legibility vs. pink ghost, HUD labels (`Shields`, `Charge`, `Ghosts`), and non-overlapping end-of-run secret banner *(deferred from automated browser check per user directive)*.
  - [ ] Give fresh-install mobile & desktop devices to 5 first-time players with zero coaching.
  - [ ] Verify all 5 boot straight onto the playable board, complete the 3 micro-tutorials (red danger tiles -> waiting/Pulse -> gems & near misses), play Run 1, enter a profile name afterward, and start Run 2 unassisted.
  - [ ] Confirm nobody asks what shields, charge bars, ghost countdowns, or red danger tiles vs. the pink ghost mean.
  - [ ] Confirm audio/haptic feedback feels crisp (near-miss freeze/buzz, rising gem chain notes, Read audio sting) and end-of-run title + coaching tip + replay are never covered by pop-ups on phones (`390x844` / `360x800`).

---

## Phase 4 — Reasons to Come Back
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 4`)
- **Human Gate:** `PENDING`
- **Done When (Roadmap):** *At least 3 of 10 testers are still playing a week later, without reminders.*
- **Human Playtest Checks:**
  - [ ] Live mobile browser visual check (`390x844` & `360x800`): verify Daily Practice banner, chat share card, Chapters/Boss progression strip, Echo phantom trail visibility, and Studio/Profile unlock badges have zero overlap/clipping *(deferred from automated browser check per user directive)*.
  - [ ] Share the Daily run result card in a group chat; verify 2+ friends get identical gem layouts and exactly 1 counted Daily attempt.
  - [ ] Play through all ghost-introduction chapters through the combined boss encounter; verify pacing and difficulty curve feel rewarding.
  - [ ] Play "Race your echo" mode; confirm dodging your previous run's replay feels readable and fun.
  - [ ] Verify goal-based unlocks (sigils, colors, themes) motivate repeat sessions and that secrets/Lab/player types stay cleanly out of new players' way until unlocked/toggled.
  - [ ] 7-day retention check: >= 3 of 10 external testers voluntarily return a week later without prompts.

---

## Phase 5 — Online Security & Launch Readiness
- **Engineering Gate:** `TECH PASS` (`RULES_VERSION = 4`)
- **Human Gate:** `PENDING`
- **Done When (Roadmap):** *A faked score is rejected in a test, and a stranger can install and play.*
- **Human Playtest & Launch Checks:**
  - [ ] Live mobile browser visual check (`390x844` & `360x800`): verify Habit Duel cards, Sync Code rotation/restore UI, and offline `sw.js` reload cleanly *(deferred from automated browser check per user directive)*.
  - [x] Apply Phase 5 SQL migrations and deploy the Deno replay-verifier Supabase Edge Function to production Supabase (`cdwikugcuipljubcnqto` updated with all 5 `echo_grid_v4_*` schema/security migrations and `verify-run` v2 `ACTIVE`; verified via read-only live HTTP smoke checks & Supabase security advisors).
  - [ ] Smoke-test live production submission with a real device profile (legitimate fatal run accepted & persisted; tampered score rejected; rate-limited sync code restore works).
  - [ ] Test friend habit-ghost challenge end-to-end between two separate devices/accounts.
  - [ ] Publish itch.io web bundle and verify a stranger can load and play cleanly in an iframe/tab.
  - [ ] Upload signed Google Play `.aab` to internal/closed test track and verify a stranger can install and play on an Android device.
