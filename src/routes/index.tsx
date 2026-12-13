import { createFileRoute } from "@tanstack/react-router";
import { EchoGrid } from "../components/EchoGrid";
import { decodeReplayCode, verifyRun } from "../engine/replay";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { r?: string } => {
    const r = typeof search["r"] === "string" ? search["r"] : undefined;
    return r ? { r } : {};
  },
  head: ({ match }) => {
    const search = match.search as { r?: string } | undefined;
    const decoded = search?.r ? decodeReplayCode(search.r) : null;
    if (decoded) {
      const verified = verifyRun(
        decoded.seed,
        decoded.moves,
        decoded.mode,
        decoded.mutators,
        decoded.difficulty,
      );
      if (verified.valid) {
        const who = decoded.handle ? `${decoded.handle} scored` : "Challenge:";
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
        { title: "Echo Grid — Harmonic Flow Puzzle" },
        {
          name: "description",
          content:
            "A calm, tactile harmonic puzzle where your own past moves ripple across the board. Play Flow, Daily, Zen, or Custom Lab anywhere—even offline.",
        },
        { property: "og:title", content: "Echo Grid — Harmonic Flow Puzzle" },
        {
          property: "og:description",
          content: "Weave past your own echoes, chain harmonic flow, and race the daily grid.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: IndexPage,
});

function IndexPage() {
  const { r } = Route.useSearch();
  return <EchoGrid {...(r ? { initialReplayCode: r } : {})} />;
}
