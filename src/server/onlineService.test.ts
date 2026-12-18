import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  RULES_VERSION,
  step,
  type Action,
} from "../engine/echoGrid";
import { createDefaultBrain } from "../engine/playerModel";
import {
  escapePostgrestLikePattern,
  fetchAdaptiveLeaderboard,
  fetchOnlinePlayerByHandle,
  fetchOnlinePlayers,
  normalizeLookupHandle,
  queryOnlineDailyLeaderboard,
  restoreOnlineProfile,
  submitVerifiedAdaptiveRun,
  submitVerifiedRivalChallenge,
  verifyAndSubmitOnlineDailyRun,
} from "./onlineService";

function playFatalRun(
  seed: string,
  mode: "daily" | "flow" | "rival",
  difficulty: "easy" | "medium" | "hard" = "medium",
  options?: Parameters<typeof createGame>[4],
) {
  let state = createGame(seed, mode, DEFAULT_MUTATORS, difficulty, options);
  for (const act of ["U", "R", "D", "L"] as Action[]) {
    if (state.status !== "playing") break;
    const next = step(state, act);
    if (next !== state) state = next;
  }
  for (let i = 0; i < 200 && state.status === "playing"; i++) {
    if (state.echoes.length > 0) {
      let chosen = step(state, "P");
      const target = state.echoes[0]!.position;
      let bestDist = Math.abs(chosen.player.x - target.x) + Math.abs(chosen.player.y - target.y);
      if (chosen.status !== "dead") {
        for (const act of ["U", "D", "L", "R"] as Action[]) {
          const cand = step(state, act);
          if (cand === state) continue;
          if (cand.status === "dead") {
            chosen = cand;
            break;
          }
          if (cand.shields < state.shields) {
            chosen = cand;
            bestDist = -1;
            continue;
          }
          const candTarget = cand.echoes[0]?.position ?? target;
          const d = Math.abs(cand.player.x - candTarget.x) + Math.abs(cand.player.y - candTarget.y);
          if (d < bestDist) {
            chosen = cand;
            bestDist = d;
          }
        }
      }
      state = chosen;
    } else {
      state = step(state, "P");
    }
  }
  expect(state.status).toBe("dead");
  return state;
}

function makePlayerRow(handle: string, id = `player-${handle.toLowerCase()}`) {
  return {
    id,
    handle,
    avatar_glyph: "prism",
    avatar_hue: 184,
    bio: "",
    archetype: "architect",
    ghost_level: 5,
    brain_json: {},
    runs_count: 10,
    best_adaptive_score: 500,
    best_daily_score: 300,
    ghost_wins: 2,
    ghost_losses: 1,
    rival_wins: 3,
    created_at: "2026-12-14T00:00:00.000Z",
    updated_at: "2026-12-14T00:00:00.000Z",
  };
}

describe("Online Rival Handle Lookup — Wildcard Hardening", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("escapes LIKE/ILIKE wildcard metacharacters cleanly", () => {
    expect(escapePostgrestLikePattern("echo_grid")).toBe("echo\\_grid");
    expect(escapePostgrestLikePattern("____")).toBe("\\_\\_\\_\\_");
    expect(escapePostgrestLikePattern("a%b*c\\d")).toBe("a\\%b\\*c\\\\d");
    expect(escapePostgrestLikePattern("Maya-42")).toBe("Maya-42");
  });

  it("rejects wildcard/punctuation fuzz strings in normalizeLookupHandle while accepting valid handles", () => {
    expect(normalizeLookupHandle("Maya")).toBe("Maya");
    expect(normalizeLookupHandle("@Maya")).toBe("Maya");
    expect(normalizeLookupHandle("  @neo_grid-1 ")).toBe("neo_grid-1");
    expect(normalizeLookupHandle("____")).toBe("____");

    const fuzzPayloads = [
      "",
      " ",
      "a",
      "@@Maya",
      "%",
      "%%",
      "*",
      "**",
      "Ma%ya",
      "Maya*",
      "M*ya",
      "Maya\\_",
      "a.b",
      "a,b",
      "a(b)",
      "Maya' OR '1'='1",
      "way_too_long_handle_12345",
    ];
    for (const payload of fuzzPayloads) {
      expect(normalizeLookupHandle(payload), `payload: ${payload}`).toBeNull();
    }
  });

  it("escapes underscores in PostgREST ilike queries and never matches arbitrary handles via ____ or M_ya", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      // Simulate a worst-case misconfigured backend that still returned @Maya
      return new Response(JSON.stringify([makePlayerRow("Maya")]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const underscores = await fetchOnlinePlayerByHandle("____");
    expect(underscores.status).toBe("live");
    expect(underscores.player).toBeNull();
    expect(requestedUrls[0]).toContain("handle=ilike.%5C_%5C_%5C_%5C_");

    const singleWildcard = await fetchOnlinePlayerByHandle("M_ya");
    expect(singleWildcard.status).toBe("live");
    expect(singleWildcard.player).toBeNull();
    expect(requestedUrls[1]).toContain("handle=ilike.M%5C_ya");

    // Non-handle wildcards are rejected without even issuing a network request
    const pct = await fetchOnlinePlayerByHandle("Ma%ya");
    const star = await fetchOnlinePlayerByHandle("Maya*");
    expect(pct.player).toBeNull();
    expect(star.player).toBeNull();
    expect(requestedUrls).toHaveLength(2);
  });

  it("resolves literal underscore handles and case-insensitive matches accurately", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify([makePlayerRow("M_ya")]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const found = await fetchOnlinePlayerByHandle("@m_ya");
    expect(found.status).toBe("live");
    expect(found.player?.handle).toBe("M_ya");
  });

  it("escapes underscores in Online Arena search and filters non-matching wildcard rows", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response(JSON.stringify([makePlayerRow("Maya"), makePlayerRow("m_ya_pro")]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const res = await fetchOnlinePlayers({ search: "  @m_ya " });
    expect(res.status).toBe("live");
    expect(requestedUrls[0]).toContain("handle=ilike.*m%5C_ya*");
    expect(res.players.map((p) => p.handle)).toEqual(["m_ya_pro"]);
  });

  it("rejects wildcard and punctuation payloads in fetchOnlinePlayers without querying Supabase", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify([makePlayerRow("Maya"), makePlayerRow("M_ya"), makePlayerRow("ab")]),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const invalidSearches = [
      "%",
      "*",
      "%%",
      "**",
      "\\",
      "@",
      "@%",
      "@*",
      "@@Maya",
      "Ma%ya",
      "Maya*",
      "a.b",
      "a,b",
      "a(b)",
      "a)b",
      "way_too_long_search_123",
    ];

    for (const payload of invalidSearches) {
      const res = await fetchOnlinePlayers({ search: payload });
      expect(res, `search payload: ${payload}`).toEqual({ status: "live", players: [] });
    }
    expect(fetchMock).not.toHaveBeenCalled();

    // Unconfigured Supabase still returns unconfigured + empty players for invalid search
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    const unconf = await fetchOnlinePlayers({ search: "Ma%ya" });
    expect(unconf).toEqual({ status: "unconfigured", players: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows empty or whitespace-only search in fetchOnlinePlayers to list top players", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response(JSON.stringify([makePlayerRow("Maya"), makePlayerRow("M_ya")]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const res = await fetchOnlinePlayers({ search: "   " });
    expect(res.status).toBe("live");
    expect(res.players.map((p) => p.handle)).toEqual(["Maya", "M_ya"]);
    expect(requestedUrls[0]).not.toContain("handle=ilike");
  });
});

describe("Leaderboard Rules v3 Version Isolation & Legacy DB Compatibility", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("queries rules_version=eq.3 for Daily and Adaptive leaderboards and filters v1/v2 rows", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/rest/v1/adaptive_runs")) {
        return new Response(
          JSON.stringify([
            {
              id: "run-v2",
              player_id: "p1",
              handle: "OldV2",
              avatar_glyph: "diamond",
              avatar_hue: 184,
              archetype: "architect",
              seed: "flow-medium-r2-1",
              score: 1852,
              signals: 11,
              turns: 127,
              peak_flow: 5,
              adaptation_peak: 40,
              moves: "URDL",
              brain_snapshot: {},
              rules_version: 2,
              created_at: "2026-12-13T00:00:00Z",
            },
            {
              id: "run-v3",
              player_id: "p2",
              handle: "NewV3",
              avatar_glyph: "prism",
              avatar_hue: 132,
              archetype: "dancer",
              seed: "flow-medium-r3-1",
              score: 1300,
              signals: 11,
              turns: 129,
              peak_flow: 5,
              adaptation_peak: 45,
              moves: "URDL",
              brain_snapshot: {},
              rules_version: RULES_VERSION,
              created_at: "2026-12-14T13:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify([
          {
            id: "r2:2026-12-14:p1",
            seed: "2026-12-14",
            player_id: "p1",
            handle: "OldV2",
            avatar_glyph: "diamond",
            avatar_hue: 184,
            score: 1287,
            signals: 6,
            turns: 62,
            peak_flow: 6,
            moves: "UURR",
            rules_version: 2,
            created_at: "2026-12-14T00:00:00Z",
          },
          {
            id: `r${RULES_VERSION}:2026-12-14:p2`,
            seed: "2026-12-14",
            player_id: "p2",
            handle: "NewV3",
            avatar_glyph: "prism",
            avatar_hue: 132,
            score: 1042,
            signals: 6,
            turns: 62,
            peak_flow: 6,
            moves: "UURR",
            rules_version: RULES_VERSION,
            created_at: "2026-12-14T13:00:00Z",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const adaptive = await fetchAdaptiveLeaderboard("p2", 20);
    expect(requestedUrls[0]).toContain(`rules_version=eq.${RULES_VERSION}`);
    expect(adaptive.rulesVersion).toBe(RULES_VERSION);
    expect(adaptive.runs.map((r) => r.handle)).toEqual(["NewV3"]);

    const daily = await queryOnlineDailyLeaderboard("2026-12-14", "p2");
    expect(requestedUrls[1]).toContain(`rules_version=eq.${RULES_VERSION}`);
    expect(daily.rulesVersion).toBe(RULES_VERSION);
    expect(daily.topRuns.map((r) => r.handle)).toEqual(["NewV3"]);
  });

  it("falls back gracefully on un-migrated live Supabase tables without rules_version column", async () => {
    let g = createGame(dailySeed(), "daily");
    for (const act of ["U", "R", "D", "L"] as Action[]) {
      const next = step(g, act);
      if (next !== g) g = next;
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("rules_version=eq.")) {
        return new Response(
          '{"code":"42703","message":"column adaptive_runs.rules_version does not exist"}',
          {
            status: 400,
          },
        );
      }
      if (url.includes("/rest/v1/adaptive_runs")) {
        return new Response(
          JSON.stringify([
            {
              id: "legacy-v1",
              player_id: "p1",
              handle: "LegacyV1",
              avatar_glyph: "diamond",
              avatar_hue: 184,
              archetype: "architect",
              seed: "flow-medium-17000000",
              score: 1852,
              signals: 11,
              turns: 127,
              peak_flow: 5,
              adaptation_peak: 40,
              moves: "URDL",
              brain_snapshot: {},
              created_at: "2026-12-13T00:00:00Z",
            },
            {
              id: "current-v3",
              player_id: "p2",
              handle: "CurrentV3",
              avatar_glyph: "prism",
              avatar_hue: 132,
              archetype: "dancer",
              seed: `flow-medium-r${RULES_VERSION}-17000001`,
              score: 500,
              signals: 5,
              turns: 45,
              peak_flow: 4,
              adaptation_peak: 30,
              moves: "URDL",
              brain_snapshot: {},
              created_at: "2026-12-14T13:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/daily_runs")) {
        return new Response(
          JSON.stringify([
            {
              id: "r2:2026-12-14:p1",
              seed: "2026-12-14",
              player_id: "p1",
              handle: "LegacyV2Daily",
              avatar_glyph: "diamond",
              avatar_hue: 184,
              score: 1287,
              signals: 6,
              turns: 62,
              peak_flow: 6,
              moves: "UURRUDLLLLRDDDRRRRLUULUURRDDLLDLULLURDDRDRRDLLURURDDLURRUUUDDD",
              created_at: "2026-12-14T00:00:00Z",
            },
            {
              id: `r${RULES_VERSION}:${g.seed}:p2`,
              seed: g.seed,
              player_id: "p2",
              handle: "ValidV3Daily",
              avatar_glyph: "prism",
              avatar_hue: 132,
              score: g.score,
              signals: g.signalsCollected,
              turns: g.turn,
              peak_flow: g.peakFlow,
              moves: g.moves,
              created_at: "2026-12-14T13:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const adaptive = await fetchAdaptiveLeaderboard();
    expect(adaptive.status).toBe("live");
    expect(adaptive.runs.map((r) => r.handle)).toEqual(["CurrentV3"]);

    const daily = await queryOnlineDailyLeaderboard(g.seed);
    expect(daily.status).toBe("live");
    expect(daily.topRuns.map((r) => r.handle)).toEqual(["ValidV3Daily"]);
  });

  it("zeros best scores on player profiles from older best_rules_version and routes submissions through /functions/v1/verify-run", async () => {
    const edgeCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const directRpcCalls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/rest/v1/public_players")) {
        return new Response(
          JSON.stringify([
            { ...makePlayerRow("OldScore", "p1"), best_rules_version: 2 },
            {
              ...makePlayerRow("NewScore", "p2"),
              best_adaptive_score: 900,
              best_rules_version: RULES_VERSION,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/functions/v1/verify-run")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        edgeCalls.push({ url, body });
        return new Response(
          JSON.stringify({
            ok: true,
            accepted: true,
            rulesVersion: RULES_VERSION,
            verifiedScore: body["claimedScore"] ?? 0,
            verifiedSignals: body["claimedSignals"] ?? 0,
            verifiedTurns: body["claimedTurns"] ?? 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/rest/v1/rpc/")) {
        directRpcCalls.push(url);
        return new Response("true", { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const players = await fetchOnlinePlayers();
    const oldP = players.players.find((p) => p.handle === "OldScore");
    const newP = players.players.find((p) => p.handle === "NewScore");
    expect(oldP?.bestAdaptiveScore).toBe(0);
    expect(oldP?.bestDailyScore).toBe(0);
    expect(newP?.bestAdaptiveScore).toBe(900);

    const flow = playFatalRun("flow-medium-r4-test", "flow", "medium", {
      playerBrain: createDefaultBrain(),
    });
    const submitRes = await submitVerifiedAdaptiveRun({
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      seed: flow.seed,
      moves: flow.moves,
      difficulty: "medium",
      brainSnapshot: flow.playerBrainSnapshot,
    });
    expect(submitRes.accepted).toBe(true);
    expect(edgeCalls).toHaveLength(1);
    expect(edgeCalls[0]?.body["action"]).toBe("adaptive");
    expect(edgeCalls[0]?.body["rulesVersion"]).toBe(RULES_VERSION);

    // Daily submission also routes through /functions/v1/verify-run
    const dailyGame = playFatalRun(dailySeed(), "daily", "medium");
    const dailyRes = await verifyAndSubmitOnlineDailyRun({
      seed: dailyGame.seed,
      moves: dailyGame.moves,
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    });
    expect(dailyRes.accepted).toBe(true);
    expect(edgeCalls).toHaveLength(2);
    expect(edgeCalls[1]?.body["action"]).toBe("daily");
    expect(edgeCalls[1]?.body["rulesVersion"]).toBe(RULES_VERSION);
    expect(directRpcCalls).toEqual([]);
  });

  it("never bypasses explicit Edge Function rejections (400/401/403/422/429) on runs or sync restore", async () => {
    const directRpcCalls: string[] = [];
    let nextStatus = 422;
    let nextCode = "SCORE_MISMATCH";
    let nextError = "Score mismatch";

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/rpc/")) {
        directRpcCalls.push(url);
        return new Response("true", { status: 200 });
      }
      if (url.includes("/functions/v1/verify-run")) {
        return new Response(
          JSON.stringify({
            ok: false,
            accepted: false,
            code: nextCode,
            error: nextError,
            reason: nextError,
          }),
          { status: nextStatus, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const flow = playFatalRun("flow-medium-r4-reject", "flow", "medium", {
      playerBrain: createDefaultBrain(),
    });
    const rejectedAdaptive = await submitVerifiedAdaptiveRun({
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      seed: flow.seed,
      moves: flow.moves,
      difficulty: "medium",
      brainSnapshot: flow.playerBrainSnapshot,
      claimedScore: 999999,
    });
    expect(rejectedAdaptive.accepted).toBe(false);
    expect(rejectedAdaptive.code).toBe("SCORE_MISMATCH");

    nextStatus = 403;
    nextCode = "UNAUTHORIZED_PROFILE";
    nextError = "Invalid token";
    const rival = playFatalRun("rival-reject-1", "rival", "medium", {
      playerBrain: createDefaultBrain(),
      rival: {
        playerId: "def-1",
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "",
        archetype: "dancer",
        ghostLevel: 6,
        bestScore: 300,
        targetScore: 300,
        ghostWins: 1,
        ghostLosses: 0,
        brain: createDefaultBrain(),
      },
    });
    const rejectedRival = await submitVerifiedRivalChallenge({
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      defenderId: "def-1",
      seed: rival.seed,
      moves: rival.moves,
      playerBrainSnapshot: rival.playerBrainSnapshot,
      rival: rival.rival!,
      challengeMode: "habit",
    });
    expect(rejectedRival.accepted).toBe(false);
    expect(rejectedRival.code).toBe("UNAUTHORIZED_PROFILE");

    nextStatus = 429;
    nextCode = "RATE_LIMITED";
    nextError = "Rate limited";
    const rateLimited = await restoreOnlineProfile({
      syncCodeHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      newClientId: "new-client-123",
      newTokenHash: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
    });
    expect(rateLimited.ok).toBe(false);
    expect(rateLimited.code).toBe("RATE_LIMITED");
    expect(rateLimited.error).toMatch(/wait 15 minutes/i);

    expect(directRpcCalls).toEqual([]);
  });

  it("rejects unfinished / 1-move live runs (status !== dead) for Daily, Adaptive, and Rival before calling Edge Function", async () => {
    const edgeCalls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/functions/v1/verify-run")) {
        edgeCalls.push(url);
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const unfinishedDaily = await verifyAndSubmitOnlineDailyRun({
      seed: dailySeed(),
      moves: "U",
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    });
    expect(unfinishedDaily.accepted).toBe(false);
    expect(unfinishedDaily.code).toBe("RUN_NOT_FINISHED");
    expect(unfinishedDaily.reason).toMatch(/RUN_NOT_FINISHED/);

    const unfinishedAdaptive = await submitVerifiedAdaptiveRun({
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      seed: "flow-medium-r4-unfinished",
      moves: "U",
      difficulty: "medium",
      brainSnapshot: createDefaultBrain(),
    });
    expect(unfinishedAdaptive.accepted).toBe(false);
    expect(unfinishedAdaptive.code).toBe("RUN_NOT_FINISHED");
    expect(unfinishedAdaptive.reason).toMatch(/RUN_NOT_FINISHED/);

    const unfinishedRival = await submitVerifiedRivalChallenge({
      clientId: "client-123456",
      tokenHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      defenderId: "def-1",
      seed: "rival-unfinished-1",
      moves: "U",
      playerBrainSnapshot: createDefaultBrain(),
      rival: {
        playerId: "def-1",
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "",
        archetype: "dancer",
        ghostLevel: 6,
        bestScore: 300,
        targetScore: 300,
        ghostWins: 1,
        ghostLosses: 0,
        brain: createDefaultBrain(),
      },
    });
    expect(unfinishedRival.accepted).toBe(false);
    expect(unfinishedRival.code).toBe("RUN_NOT_FINISHED");
    expect(unfinishedRival.reason).toMatch(/RUN_NOT_FINISHED/);

    expect(edgeCalls).toEqual([]);
  });

  it("rejects duplicate same-day Daily submissions when player already has a counted run for that seed", async () => {
    const g = playFatalRun(dailySeed(), "daily", "medium");
    let rpcSubmitted = false;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/daily_runs?") && url.includes("player_id=eq.")) {
        return new Response(JSON.stringify([{ id: "existing-daily-1", score: g.score }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/rest/v1/rpc/submit_daily_run_rpc")) {
        rpcSubmitted = true;
        return new Response("true", { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const duplicate = await verifyAndSubmitOnlineDailyRun(
      {
        seed: g.seed,
        moves: g.moves,
        clientId: "client-123456",
        tokenHash: "0123456789abcdef0123456789abcdef",
      },
      "player-already-submitted",
    );

    expect(duplicate.accepted).toBe(false);
    expect(duplicate.reason).toMatch(/1 counted attempt per day/i);
    expect(rpcSubmitted).toBe(false);
  });
});
