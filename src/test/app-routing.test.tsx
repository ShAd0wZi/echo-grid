import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { createGame, DEFAULT_MUTATORS, RULES_VERSION, step, type Action } from "../engine/echoGrid";
import { encodeReplayCode, verifyRun } from "../engine/replay";
import { Route as IndexRoute } from "../routes/index";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("verifies ?r= Echo replay links with decoded.options (echoMoves) in SSR head metadata", async () => {
    const echoMoves = "UDUDUDUD";
    let g = createGame("echo-meta-test", "echo", DEFAULT_MUTATORS, "medium", {
      echoMoves,
      echoIsFallback: false,
    });
    let moves = "";
    for (const act of ["R", "R", "U", "L", "D", "R", "U", "L"] as Action[]) {
      const next = step(g, act);
      if (next === g) continue;
      moves += act;
      g = next;
      if (g.status !== "playing") break;
    }

    const verifiedWithOpts = verifyRun(
      "echo-meta-test",
      moves,
      "echo",
      DEFAULT_MUTATORS,
      "medium",
      { echoMoves, echoIsFallback: false, rulesVersion: RULES_VERSION },
    );
    expect(verifiedWithOpts.valid).toBe(true);

    const code = encodeReplayCode({
      rulesVersion: RULES_VERSION,
      mode: "echo",
      difficulty: "medium",
      seed: "echo-meta-test",
      moves,
      mutators: DEFAULT_MUTATORS,
      handle: "EchoRunner",
      echoMoves,
    });

    const headFn = IndexRoute.options.head;
    expect(headFn).toBeDefined();
    const headRes = await headFn!({
      match: { search: { r: code } } as Parameters<NonNullable<typeof headFn>>[0]["match"],
    } as Parameters<NonNullable<typeof headFn>>[0]);

    const titleEntry = headRes?.meta?.find(
      (m): m is { title: string } => typeof m === "object" && m !== null && "title" in m,
    );
    expect(titleEntry?.title).toContain("@EchoRunner scored");
    expect(titleEntry?.title).toContain(`${verifiedWithOpts.score} pts`);

    const descEntry = headRes?.meta?.find(
      (m): m is { name: string; content: string } =>
        typeof m === "object" && m !== null && "name" in m && m.name === "description",
    );
    expect(descEntry?.content).toContain(`${verifiedWithOpts.turns} turns`);
  });

  it("generates Habit Duel metadata for ?rival=<handle>&challenge=habit links", async () => {
    const headFn = IndexRoute.options.head;
    expect(headFn).toBeDefined();
    const headRes = await headFn!({
      match: {
        search: { rival: "Maya", challenge: "habit" },
      } as Parameters<NonNullable<typeof headFn>>[0]["match"],
    } as Parameters<NonNullable<typeof headFn>>[0]);

    const titleEntry = headRes?.meta?.find(
      (m): m is { title: string } => typeof m === "object" && m !== null && "title" in m,
    );
    expect(titleEntry?.title).toContain("Habit Duel vs @Maya's Ghost");
  });
});
