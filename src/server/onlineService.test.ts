import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  escapePostgrestLikePattern,
  fetchOnlinePlayerByHandle,
  fetchOnlinePlayers,
  normalizeLookupHandle,
} from "./onlineService";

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
