import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createGame,
  dailySeed,
  DEFAULT_MUTATORS,
  RULES_VERSION,
  step,
  type Action,
} from "../engine/echoGrid";
import { createDefaultBrain, deriveFriendHabitSummary } from "../engine/playerModel";
import { sha256Hex } from "../engine/supabaseClient";
import { handleVerifyRunRequest } from "../../supabase/functions/verify-run/handler";

function playFatalRun(
  seed: string,
  mode: "daily" | "flow" | "rival",
  difficulty: "easy" | "medium" | "hard" = "medium",
  options?: Parameters<typeof createGame>[4],
) {
  let state = createGame(seed, mode, DEFAULT_MUTATORS, difficulty, options);
  const opener: Action[] = ["U", "R", "D", "L"];
  for (const act of opener) {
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

describe("Phase 5 Edge Function Replay Verifier (handleVerifyRunRequest)", () => {
  const clientId = "client-verify-test-1";
  const authToken = "secret-auth-token-0123456789abcdef";
  const defenderId = "00000000-0000-4000-8000-000000000002";
  const callerId = "00000000-0000-4000-8000-000000000001";

  function makeMockFetch(opts?: {
    defenderBestScore?: number;
    defenderRulesVersion?: number;
    defenderBrain?: ReturnType<typeof createDefaultBrain>;
    dailyAlreadyExists?: boolean;
    restoreResponse?: { status: number; body: unknown };
    onRpc?: (fnName: string, payload: Record<string, unknown>) => void;
  }) {
    const defenderBrain = opts?.defenderBrain ?? {
      ...createDefaultBrain(),
      runsAnalyzed: 12,
      archetype: "dancer" as const,
      orbitBias: 0.72,
    };

    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      const tokenHash = await sha256Hex(authToken);

      if (url.includes("/rest/v1/player_secrets")) {
        return new Response(
          JSON.stringify([
            {
              player_id: callerId,
              client_id: clientId,
              token_hash: tokenHash,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/players?") && url.includes(callerId)) {
        return new Response(
          JSON.stringify([
            {
              id: callerId,
              handle: "Challenger",
              avatar_glyph: "diamond",
              avatar_hue: 184,
              archetype: "architect",
              ghost_level: 4,
              brain_json: createDefaultBrain(),
              best_adaptive_score: 240,
              best_rules_version: RULES_VERSION,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/players?") && url.includes(defenderId)) {
        return new Response(
          JSON.stringify([
            {
              id: defenderId,
              handle: "Maya",
              avatar_glyph: "prism",
              avatar_hue: 346,
              bio: "Catch my orbits",
              archetype: "dancer",
              ghost_level: 8,
              brain_json: defenderBrain,
              best_adaptive_score: opts?.defenderBestScore ?? 450,
              best_rules_version: opts?.defenderRulesVersion ?? RULES_VERSION,
              ghost_wins: 5,
              ghost_losses: 2,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/daily_runs?")) {
        return new Response(
          JSON.stringify(opts?.dailyAlreadyExists ? [{ id: "existing-daily" }] : []),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/rest/v1/rpc/restore_profile_by_sync_code")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        opts?.onRpc?.("restore_profile_by_sync_code", body);
        if (opts?.restoreResponse) {
          return new Response(JSON.stringify(opts.restoreResponse.body), {
            status: opts.restoreResponse.status,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      if (url.includes("/rest/v1/rpc/")) {
        const fnName = url.split("/rest/v1/rpc/")[1] ?? "";
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        opts?.onRpc?.(fnName, body);
        if (fnName === "submit_rival_challenge_rpc") {
          return new Response(
            JSON.stringify({
              challenge_id: "ch-uuid-1",
              won: body["p_won"],
              target_score: body["p_target_score"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("true", { status: 200 });
      }

      return new Response("[]", { status: 200 });
    };
  }

  it("accepts valid Daily, Adaptive, and Rival/Habit runs and persists server-verified metrics", async () => {
    const tokenHash = await sha256Hex(authToken);
    const rpcCalls: Array<{ fnName: string; payload: Record<string, unknown> }> = [];
    const now = new Date("2026-12-18T12:00:00Z");
    const today = dailySeed(now);
    const fetchFn = makeMockFetch({
      defenderBestScore: 450,
      onRpc: (fnName, payload) => rpcCalls.push({ fnName, payload }),
    });

    // 1. Valid Daily
    const dailyGame = playFatalRun(today, "daily", "medium");
    const dailyRes = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: today,
          moves: dailyGame.moves,
          claimedScore: dailyGame.score,
          claimedSignals: dailyGame.signalsCollected,
          claimedTurns: dailyGame.turn,
          claimedPeakFlow: dailyGame.peakFlow,
        }),
      }),
      { supabaseUrl: "https://example.supabase.co", serviceRoleKey: "srv-key", fetchFn, now },
    );
    expect(dailyRes.status).toBe(200);
    const dailyJson = (await dailyRes.json()) as Record<string, unknown>;
    expect(dailyJson["accepted"]).toBe(true);
    expect(dailyJson["verifiedScore"]).toBe(dailyGame.score);
    expect(rpcCalls[0]?.fnName).toBe("submit_daily_run_rpc");
    expect(rpcCalls[0]?.payload["p_score"]).toBe(dailyGame.score);

    // 2. Valid Adaptive
    const adaptiveBrain = createDefaultBrain();
    const adaptiveGame = playFatalRun("flow-medium-r4-test", "flow", "medium", {
      playerBrain: adaptiveBrain,
    });
    const adaptiveRes = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adaptive",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: adaptiveGame.seed,
          moves: adaptiveGame.moves,
          difficulty: "medium",
          brainSnapshot: adaptiveBrain,
          claimedScore: adaptiveGame.score,
          claimedSignals: adaptiveGame.signalsCollected,
          claimedTurns: adaptiveGame.turn,
        }),
      }),
      { supabaseUrl: "https://example.supabase.co", serviceRoleKey: "srv-key", fetchFn, now },
    );
    expect(adaptiveRes.status).toBe(200);
    expect(rpcCalls[1]?.fnName).toBe("submit_adaptive_run_rpc");
    expect(rpcCalls[1]?.payload["p_score"]).toBe(adaptiveGame.score);

    // 3. Valid Friend Habit-Ghost Duel (targetScore looked up server-side as 450)
    const defenderBrain = {
      ...createDefaultBrain(),
      runsAnalyzed: 12,
      archetype: "dancer" as const,
      orbitBias: 0.72,
    };
    const rivalGame = playFatalRun("rival-seed-1", "rival", "medium", {
      playerBrain: createDefaultBrain(),
      rival: {
        playerId: defenderId,
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "Catch my orbits",
        archetype: "dancer",
        ghostLevel: 8,
        bestScore: 450,
        targetScore: 450,
        ghostWins: 5,
        ghostLosses: 2,
        brain: defenderBrain,
      },
    });
    const rivalRes = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rival",
          challengeMode: "habit",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          defenderId,
          seed: rivalGame.seed,
          moves: rivalGame.moves,
          playerBrainSnapshot: createDefaultBrain(),
          claimedScore: rivalGame.score,
        }),
      }),
      { supabaseUrl: "https://example.supabase.co", serviceRoleKey: "srv-key", fetchFn, now },
    );
    expect(rivalRes.status).toBe(200);
    const rivalJson = (await rivalRes.json()) as Record<string, unknown>;
    expect(rivalJson["accepted"]).toBe(true);
    expect(rivalJson["targetScore"]).toBe(450);
    expect(rivalJson["challengeMode"]).toBe("habit");
    expect(rivalJson["defenderHabitSummary"]).toBe(deriveFriendHabitSummary(defenderBrain));
    expect(rpcCalls[2]?.fnName).toBe("submit_rival_challenge_rpc");
    expect(rpcCalls[2]?.payload["p_target_score"]).toBe(450);
    expect(rpcCalls[2]?.payload["p_challenge_mode"]).toBe("habit");
  });

  it("rejects spoofed scores, tampered metrics, wrong rulesVersion, invalid daily seeds, invalid moves, and bad auth", async () => {
    const tokenHash = await sha256Hex(authToken);
    const now = new Date("2026-12-18T12:00:00Z");
    const today = dailySeed(now);
    const dailyGame = playFatalRun(today, "daily", "medium");
    const rpcCalls: string[] = [];
    const fetchFn = makeMockFetch({
      defenderBestScore: 450,
      onRpc: (fnName) => rpcCalls.push(fnName),
    });
    const env = {
      supabaseUrl: "https://example.supabase.co",
      serviceRoleKey: "srv-key",
      fetchFn,
      now,
    };

    // Spoofed claimedScore
    const badScore = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: today,
          moves: dailyGame.moves,
          claimedScore: dailyGame.score + 5000,
        }),
      }),
      env,
    );
    expect(badScore.status).toBe(422);
    expect(((await badScore.json()) as Record<string, unknown>)["code"]).toBe("SCORE_MISMATCH");

    // Tampered claimedSignals
    const badSignals = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: today,
          moves: dailyGame.moves,
          claimedSignals: dailyGame.signalsCollected + 9,
        }),
      }),
      env,
    );
    expect(badSignals.status).toBe(422);
    expect(((await badSignals.json()) as Record<string, unknown>)["code"]).toBe("SIGNALS_MISMATCH");

    // Tampered claimedTurns
    const badTurns = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: today,
          moves: dailyGame.moves,
          claimedTurns: dailyGame.turn + 50,
        }),
      }),
      env,
    );
    expect(badTurns.status).toBe(422);
    expect(((await badTurns.json()) as Record<string, unknown>)["code"]).toBe("TURNS_MISMATCH");

    // Tampered claimedTargetScore and claimedWon in Rival duel
    const rivalGame = playFatalRun("rival-tamper-1", "rival", "medium", {
      playerBrain: createDefaultBrain(),
      rival: {
        playerId: defenderId,
        handle: "Maya",
        avatarGlyph: "prism",
        avatarHue: 346,
        bio: "",
        archetype: "dancer",
        ghostLevel: 8,
        bestScore: 450,
        targetScore: 450,
        ghostWins: 5,
        ghostLosses: 2,
        brain: { ...createDefaultBrain(), runsAnalyzed: 12, archetype: "dancer", orbitBias: 0.72 },
      },
    });
    expect(rivalGame.score).toBeLessThan(450);
    const badTarget = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "rival",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          defenderId,
          seed: rivalGame.seed,
          moves: rivalGame.moves,
          playerBrainSnapshot: createDefaultBrain(),
          claimedTargetScore: 120, // spoofed down from 450!
        }),
      }),
      env,
    );
    expect(badTarget.status).toBe(422);
    expect(((await badTarget.json()) as Record<string, unknown>)["code"]).toBe(
      "TARGET_SCORE_MISMATCH",
    );

    const badWon = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "rival",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          defenderId,
          seed: rivalGame.seed,
          moves: rivalGame.moves,
          playerBrainSnapshot: createDefaultBrain(),
          claimedWon: true, // spoofed win when score < 450
        }),
      }),
      env,
    );
    expect(badWon.status).toBe(422);
    expect(((await badWon.json()) as Record<string, unknown>)["code"]).toBe("WON_MISMATCH");

    // Wrong rulesVersion
    const badVersion = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION - 1,
          clientId,
          tokenHash,
          seed: today,
          moves: dailyGame.moves,
        }),
      }),
      env,
    );
    expect(badVersion.status).toBe(400);
    expect(((await badVersion.json()) as Record<string, unknown>)["code"]).toBe(
      "RULES_VERSION_MISMATCH",
    );

    // Out-of-window daily seed
    const staleSeed = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: "2020-01-01",
          moves: "U",
        }),
      }),
      env,
    );
    expect(staleSeed.status).toBe(400);
    expect(((await staleSeed.json()) as Record<string, unknown>)["code"]).toBe(
      "INVALID_DAILY_SEED",
    );

    // Tampered illegal moves
    const illegalMoves = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash,
          seed: today,
          moves: "LLLLLLLLLL",
        }),
      }),
      env,
    );
    expect(illegalMoves.status).toBe(422);
    expect(((await illegalMoves.json()) as Record<string, unknown>)["code"]).toBe("INVALID_REPLAY");

    // Unauthorized token
    const badAuth = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "daily",
          rulesVersion: RULES_VERSION,
          clientId,
          tokenHash: await sha256Hex("wrong-auth-token"),
          seed: today,
          moves: dailyGame.moves,
        }),
      }),
      env,
    );
    expect(badAuth.status).toBe(401);
    expect(((await badAuth.json()) as Record<string, unknown>)["code"]).toBe(
      "UNAUTHORIZED_PROFILE",
    );

    expect(rpcCalls).toEqual([]);
  });

  it("rejects unfinished / 1-move live runs (status !== dead) across daily, adaptive, and rival", async () => {
    const tokenHash = await sha256Hex(authToken);
    const now = new Date("2026-12-18T12:00:00Z");
    const today = dailySeed(now);
    const rpcCalls: string[] = [];
    const fetchFn = makeMockFetch({
      defenderBestScore: 450,
      onRpc: (fnName) => rpcCalls.push(fnName),
    });
    const env = {
      supabaseUrl: "https://example.supabase.co",
      serviceRoleKey: "srv-key",
      fetchFn,
      now,
    };

    for (const payload of [
      {
        action: "daily",
        rulesVersion: RULES_VERSION,
        clientId,
        tokenHash,
        seed: today,
        moves: "U",
      },
      {
        action: "adaptive",
        rulesVersion: RULES_VERSION,
        clientId,
        tokenHash,
        seed: "flow-medium-r4-unfinished",
        moves: "U",
        difficulty: "medium",
        brainSnapshot: createDefaultBrain(),
      },
      {
        action: "rival",
        rulesVersion: RULES_VERSION,
        clientId,
        tokenHash,
        defenderId,
        seed: "rival-unfinished-1",
        moves: "URDLP",
        playerBrainSnapshot: createDefaultBrain(),
      },
    ]) {
      const res = await handleVerifyRunRequest(
        new Request("https://example.supabase.co/functions/v1/verify-run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        env,
      );
      expect(res.status, `action=${payload.action}`).toBe(422);
      const json = (await res.json()) as Record<string, unknown>;
      expect(json["accepted"], `action=${payload.action}`).toBe(false);
      expect(json["code"], `action=${payload.action}`).toBe("RUN_NOT_FINISHED");
    }

    expect(rpcCalls).toEqual([]);
  });

  it("handles restore_profile action including 429 RATE_LIMITED and 404 PROFILE_NOT_FOUND", async () => {
    const syncCodeHash = await sha256Hex("ECHO-ABCD-EFGH-JKLM-NPQR");
    const newTokenHash = await sha256Hex("new-device-token");

    const rateLimitedRes = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.10" },
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "new-client-123",
          newTokenHash,
        }),
      }),
      {
        supabaseUrl: "https://example.supabase.co",
        serviceRoleKey: "srv-key",
        fetchFn: makeMockFetch({
          restoreResponse: { status: 400, body: { message: "RATE_LIMITED" } },
        }),
      },
    );
    expect(rateLimitedRes.status).toBe(429);
    expect(((await rateLimitedRes.json()) as Record<string, unknown>)["code"]).toBe("RATE_LIMITED");

    const notFoundRes = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "new-client-123",
          newTokenHash,
        }),
      }),
      {
        supabaseUrl: "https://example.supabase.co",
        serviceRoleKey: "srv-key",
        fetchFn: makeMockFetch({
          restoreResponse: {
            status: 200,
            body: { ok: false, error: "PROFILE_NOT_FOUND", attempts_remaining: 3 },
          },
        }),
      },
    );
    expect(notFoundRes.status).toBe(404);
    const nfJson = (await notFoundRes.json()) as Record<string, unknown>;
    expect(nfJson["code"]).toBe("PROFILE_NOT_FOUND");
    expect(nfJson["attemptsRemaining"]).toBe(3);
  });

  it("prevents restore_profile rate-limit bypass via newClientId rotation or spoofed X-Forwarded-For headers", async () => {
    const syncCodeHash = await sha256Hex("ECHO-ABCD-EFGH-JKLM-NPQR");
    const newTokenHash = await sha256Hex("new-device-token");

    const createStatefulRestoreEnv = () => {
      const bucketAttempts = new Map<string, number>();
      const capturedBuckets: string[] = [];
      const fetchFn: typeof fetch = async (input, init) => {
        const url = String(input);
        if (url.includes("/rest/v1/rpc/restore_profile_by_sync_code")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          const key = String(body["p_rate_limit_key"] ?? "");
          capturedBuckets.push(key);
          const count = bucketAttempts.get(key) ?? 0;
          if (count >= 5) {
            return new Response(JSON.stringify({ message: "RATE_LIMITED" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }
          const next = count + 1;
          bucketAttempts.set(key, next);
          return new Response(
            JSON.stringify({
              ok: false,
              error: "PROFILE_NOT_FOUND",
              attempts_remaining: 5 - next,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("[]", { status: 200 });
      };
      return {
        capturedBuckets,
        env: {
          supabaseUrl: "https://example.supabase.co",
          serviceRoleKey: "srv-key",
          fetchFn,
        },
      };
    };

    // (a) Changing newClientId on every request without trusted IP headers still hits 429 on 6th attempt
    const scenarioA = createStatefulRestoreEnv();
    for (let i = 1; i <= 5; i++) {
      const res = await handleVerifyRunRequest(
        new Request("https://example.supabase.co/functions/v1/verify-run", {
          method: "POST",
          body: JSON.stringify({
            action: "restore_profile",
            syncCodeHash,
            newClientId: `attacker-client-${i}`,
            newTokenHash,
          }),
        }),
        scenarioA.env,
      );
      expect(res.status).toBe(404);
    }
    const sixthNoIp = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "attacker-client-6",
          newTokenHash,
        }),
      }),
      scenarioA.env,
    );
    expect(sixthNoIp.status).toBe(429);
    expect(((await sixthNoIp.json()) as Record<string, unknown>)["code"]).toBe("RATE_LIMITED");
    expect(scenarioA.capturedBuckets.every((b) => b === "ip:unverified")).toBe(true);

    // (b) Spoofing X-Forwarded-For rotation without cf-connecting-ip / x-real-ip still hits 429 on 6th attempt
    const scenarioB = createStatefulRestoreEnv();
    for (let i = 1; i <= 5; i++) {
      const res = await handleVerifyRunRequest(
        new Request("https://example.supabase.co/functions/v1/verify-run", {
          method: "POST",
          headers: { "x-forwarded-for": `198.51.100.${i}, 10.0.0.${i}` },
          body: JSON.stringify({
            action: "restore_profile",
            syncCodeHash,
            newClientId: `spoof-xff-${i}`,
            newTokenHash,
          }),
        }),
        scenarioB.env,
      );
      expect(res.status).toBe(404);
    }
    const sixthXff = await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.99" },
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "spoof-xff-6",
          newTokenHash,
        }),
      }),
      scenarioB.env,
    );
    expect(sixthXff.status).toBe(429);
    expect(((await sixthXff.json()) as Record<string, unknown>)["code"]).toBe("RATE_LIMITED");
    expect(scenarioB.capturedBuckets.every((b) => b === "ip:unverified")).toBe(true);

    // (c) Trusted gateway headers (cf-connecting-ip / x-real-ip) take precedence over spoofed x-forwarded-for
    const scenarioC = createStatefulRestoreEnv();
    await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: {
          "cf-connecting-ip": "203.0.113.55",
          "x-forwarded-for": "198.51.100.1",
        },
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "trusted-cf-1",
          newTokenHash,
        }),
      }),
      scenarioC.env,
    );
    await handleVerifyRunRequest(
      new Request("https://example.supabase.co/functions/v1/verify-run", {
        method: "POST",
        headers: {
          "x-real-ip": "203.0.113.77",
          "x-forwarded-for": "198.51.100.2",
        },
        body: JSON.stringify({
          action: "restore_profile",
          syncCodeHash,
          newClientId: "trusted-realip-1",
          newTokenHash,
        }),
      }),
      scenarioC.env,
    );
    expect(scenarioC.capturedBuckets).toEqual(["ip:203.0.113.55", "ip:203.0.113.77"]);
  });

  it("keeps Supabase Edge Function and replay.ts free of Node Buffer, process, import.meta.env, and DOM globals", () => {
    const files = [
      "supabase/functions/verify-run/handler.ts",
      "supabase/functions/verify-run/index.ts",
      "src/engine/replay.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      const codeOnly = content
        .replace(/\/\/.*$/gm, "")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
      expect(codeOnly, `${rel} must not use Buffer`).not.toMatch(/\bBuffer\b/);
      expect(content, `${rel} must not use node: imports`).not.toMatch(/node:/);
      expect(codeOnly, `${rel} must not use process.env`).not.toMatch(/\bprocess\./);
      expect(codeOnly, `${rel} must not use import.meta.env`).not.toMatch(/import\.meta\.env/);
      expect(codeOnly, `${rel} must not use window/document/DOM`).not.toMatch(
        /\b(window|document|localStorage|sessionStorage|navigator)\b/,
      );
    }
  });

  it("locks down direct submit_* RPCs to service_role and adds rate-limiting SQL in migration & schema", () => {
    const sqlFiles = [
      "docs/migrations/001_phase5_server_verification_and_security.sql",
      "docs/supabase-schema.sql",
    ];
    for (const rel of sqlFiles) {
      const sql = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(sql).toMatch(
        /revoke all on function public\.submit_daily_run_rpc[\s\S]*from public,\s*anon,\s*authenticated/i,
      );
      expect(sql).toMatch(
        /revoke all on function public\.submit_adaptive_run_rpc[\s\S]*from public,\s*anon,\s*authenticated/i,
      );
      expect(sql).toMatch(
        /revoke all on function public\.submit_rival_challenge_rpc[\s\S]*from public,\s*anon,\s*authenticated/i,
      );
      expect(sql).toMatch(
        /revoke all on function public\.restore_profile_by_sync_code\(text, text, text, text\)[\s\S]*from public,\s*anon,\s*authenticated/i,
      );
      expect(sql).toMatch(
        /grant execute on function public\.submit_daily_run_rpc[\s\S]*to service_role/i,
      );
      expect(sql).toMatch(
        /grant execute on function public\.submit_adaptive_run_rpc[\s\S]*to service_role/i,
      );
      expect(sql).toMatch(
        /grant execute on function public\.submit_rival_challenge_rpc[\s\S]*to service_role/i,
      );
      expect(sql).toMatch(
        /grant execute on function public\.restore_profile_by_sync_code\(text, text, text, text\) to service_role/i,
      );
      expect(sql).not.toMatch(
        /grant execute on function public\.restore_profile_by_sync_code[^\n;]*to (?:[^\n;]*,\s*)?(anon|authenticated)/i,
      );
      expect(sql).not.toMatch(/x-forwarded-for/i);
      expect(sql).not.toMatch(/'anon:'/i);
      expect(sql).toMatch(/'ip:unverified'/i);
      expect(sql).toMatch(/create table if not exists public\.sync_restore_attempts/i);
      expect(sql).toMatch(
        /revoke all on public\.sync_restore_attempts from public,\s*anon,\s*authenticated/i,
      );
      expect(sql).toMatch(/raise exception 'RATE_LIMITED'/i);
      expect(sql).not.toMatch(/coalesce\(sync_code_hash,\s*p_sync_code_hash\)/i);
      expect(sql).toMatch(/set sync_code_hash = v_sync_hash/i);
    }

    // Lovable guardrail: never touch supabase/migrations/ or drizzle/
    expect(fs.existsSync(path.resolve(process.cwd(), "supabase/migrations"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "drizzle"))).toBe(false);
  });
});
