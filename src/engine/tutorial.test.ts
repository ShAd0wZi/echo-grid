import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createTutorialSession,
  getTutorialDangerMap,
  stepTutorial,
  TUTORIAL_STEPS,
} from "./tutorial";

describe("Interactive 3-Step Tutorial Engine", () => {
  it("defines 3 concise tutorial levels covering danger tiles, waiting/Pulse, and gems/near misses", () => {
    expect(TUTORIAL_STEPS).toHaveLength(3);
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual(["danger", "pulse", "graze_bank"]);
    for (const stepDef of TUTORIAL_STEPS) {
      expect(stepDef.prompt.length).toBeLessThanOrEqual(96);
    }
  });

  it("completes Level 1 -> Level 2 -> Level 3 deterministically and handles mistakes cleanly", () => {
    const start = createTutorialSession(0);
    expect(start.definition.id).toBe("danger");
    expect(start.game.shields).toBe(0);

    // Step 1 danger map marks U and R as lethal red danger tiles
    const danger1 = getTutorialDangerMap(start);
    expect(danger1.U.lethal).toBe(true);
    expect(danger1.R.lethal).toBe(true);
    expect(danger1.L.lethal).toBe(false);

    // Stepping onto a red danger tile resets Step 1 cleanly with guidance (never dead screen)
    const hitDanger = stepTutorial(start, "U");
    expect(hitDanger.stepIndex).toBe(0);
    expect(hitDanger.game.status).toBe("playing");
    expect(hitDanger.feedback).toMatch(/lethal/i);
    expect(hitDanger.lastEvents.some((e) => e.type === "death")).toBe(true);

    // Dodging around red tiles (L -> U) collects the gem and advances to Level 2 (Pulse)
    let session = stepTutorial(start, "L");
    expect(session.stepIndex).toBe(0);
    session = stepTutorial(session, "U");
    expect(session.stepIndex).toBe(1);
    expect(session.definition.id).toBe("pulse");
    expect(session.completedSteps).toEqual(["danger"]);

    // Level 2: Wait / Pulse lets ghost overshoot the gem
    const danger2Before = getTutorialDangerMap(session);
    expect(danger2Before.U.blocked).toBe(true);
    expect(danger2Before.D.blocked).toBe(true);
    expect(danger2Before.L.blocked).toBe(true);
    expect(danger2Before.R.lethal).toBe(true);
    expect(danger2Before.P.lethal).toBe(false);

    // Moving R prematurely resets Level 2 with hint
    const rushedPulse = stepTutorial(session, "R");
    expect(rushedPulse.stepIndex).toBe(1);
    expect(rushedPulse.feedback).toMatch(/Wait in place/i);

    // Pulse (P) clears danger on R, then stepping R completes Level 2
    session = stepTutorial(session, "P");
    expect(session.stepIndex).toBe(1);
    expect(session.pulseUsed).toBe(true);
    expect(getTutorialDangerMap(session).R.lethal).toBe(false);

    session = stepTutorial(session, "R");
    expect(session.stepIndex).toBe(2);
    expect(session.definition.id).toBe("graze_bank");
    expect(session.completedSteps).toEqual(["danger", "pulse"]);

    // Level 3: Graze beside ghost charges POT, then collecting gem banks POT into Score
    session = stepTutorial(session, "R");
    expect(session.stepIndex).toBe(2);
    expect(session.grazedInStep).toBe(true);
    expect(session.game.nearMissPot).toBe(5);
    expect(session.lastEvents.some((e) => e.type === "graze")).toBe(true);

    session = stepTutorial(session, "R");
    expect(session.finished).toBe(true);
    expect(session.potBankedInStep).toBe(true);
    expect(session.game.totalPotBanked).toBe(5);
    expect(session.game.score).toBe(25);
    expect(session.completedSteps).toEqual(["danger", "pulse", "graze_bank"]);
  });

  it("re-issues a gem in Level 3 if grabbed without grazing first (no softlock)", () => {
    let s3 = createTutorialSession(2);
    // Walk down around the ghost without grazing: D -> R -> R -> U
    s3 = stepTutorial(s3, "D");
    s3 = stepTutorial(s3, "R");
    s3 = stepTutorial(s3, "R");
    s3 = stepTutorial(s3, "U");

    expect(s3.finished).toBe(false);
    expect(s3.game.signals).toHaveLength(1);
    expect(s3.feedback).toMatch(/Graze 1 tile beside the ghost first/i);
  });

  it("is 100% deterministic and free of Math.random() or browser DOM globals", () => {
    const run = (actions: Array<"U" | "D" | "L" | "R" | "P">) => {
      let s = createTutorialSession(0);
      for (const a of actions) {
        s = stepTutorial(s, a);
      }
      return s;
    };
    const pathActions = ["L", "U", "P", "R", "R", "R"] as const;
    expect(run([...pathActions])).toEqual(run([...pathActions]));

    const source = fs.readFileSync(path.resolve(process.cwd(), "src/engine/tutorial.ts"), "utf8");
    for (const pattern of [
      /\bMath\.random\b/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bnavigator\b/,
      /\bperformance\.now\b/,
      /\bDate\.now\b/,
    ]) {
      expect(pattern.test(source), `tutorial.ts must not match ${pattern}`).toBe(false);
    }
  });
});
