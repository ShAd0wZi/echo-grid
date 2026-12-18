import { createFileRoute } from "@tanstack/react-router";
import { EchoGrid } from "../components/EchoGrid";
import { decodeReplayCode, verifyRun } from "../engine/replay";
import { normalizeLookupHandle } from "../engine/supabaseClient";

export const Route = createFileRoute("/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { r?: string; rival?: string; challenge?: string } => {
    const r = typeof search["r"] === "string" ? search["r"] : undefined;
    const rival = typeof search["rival"] === "string" ? search["rival"] : undefined;
    const challenge = typeof search["challenge"] === "string" ? search["challenge"] : undefined;
    return {
      ...(r ? { r } : {}),
      ...(rival ? { rival } : {}),
      ...(challenge ? { challenge } : {}),
    };
  },
  head: ({ match }) => {
    const search = match.search as { r?: string; rival?: string; challenge?: string } | undefined;
    const validRivalHandle = search?.rival ? normalizeLookupHandle(search.rival) : null;
    const isHabitDuel = search?.challenge === "habit";
    if (validRivalHandle) {
      const title = isHabitDuel
        ? `Echo Grid — Habit Duel vs @${validRivalHandle}'s Ghost`
        : `Echo Grid — Challenge @${validRivalHandle}'s Living Ghost`;
      const description = isHabitDuel
        ? `Your habits vs @${validRivalHandle}'s learned Ghost Brain. Play the Habit Duel on iOS, Android, or Desktop.`
        : `Can you outsmart @${validRivalHandle}'s learned playstyle? Play instantly on iOS, Android, or Desktop.`;
      return {
        meta: [
          { title },
          { name: "description", content: description },
          { property: "og:title", content: title },
          { property: "og:description", content: description },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary_large_image" },
        ],
      };
    }

    const decoded = search?.r ? decodeReplayCode(search.r) : null;
    if (decoded) {
      const verified = verifyRun(
        decoded.seed,
        decoded.moves,
        decoded.mode,
        decoded.mutators,
        decoded.difficulty,
        {
          ...(decoded.options ?? {}),
          ...(decoded.echoMoves ? { echoMoves: decoded.echoMoves, echoIsFallback: false } : {}),
          rulesVersion: decoded.rulesVersion,
        },
      );
      if (verified.valid) {
        const who = decoded.handle ? `@${decoded.handle} scored` : "Challenge:";
        const title = `Echo Grid — ${who} ${verified.score} pts (×${verified.peakFlow} Flow)`;
        const description = `${verified.signals} signals in ${verified.turns} turns. Watch the replay or race this ghost live on Echo Grid.`;
        return {
          meta: [
            { title },
            { name: "description", content: description },
            { property: "og:title", content: title },
            { property: "og:description", content: description },
            { property: "og:type", content: "website" },
            { name: "twitter:card", content: "summary_large_image" },
          ],
        };
      }
    }

    return {
      meta: [
        { title: "Echo Grid — Living Ghosts & Online Rivals" },
        {
          name: "description",
          content:
            "A tactile harmonic puzzle where living hunter ghosts learn your habits and try to stop you. Challenge friends' learned playstyles on iOS, Android, and Desktop.",
        },
        { property: "og:title", content: "Echo Grid — Living Ghosts & Online Rivals" },
        {
          property: "og:description",
          content:
            "Outsmart ghosts that learn how you play — and challenge any friend's Ghost Brain online.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: IndexPage,
});

function IndexPage() {
  const { r, rival, challenge } = Route.useSearch();
  return (
    <EchoGrid
      {...(r ? { initialReplayCode: r } : {})}
      {...(rival ? { initialRivalHandle: rival } : {})}
      {...(challenge ? { initialChallengeMode: challenge } : {})}
    />
  );
}
