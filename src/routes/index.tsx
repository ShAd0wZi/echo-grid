import { createFileRoute } from "@tanstack/react-router";
import { EchoGrid } from "../components/EchoGrid";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Echo Grid — Outrun yourself" },
    { name: "description", content: "A neon turn-based survival game. Collect signals and avoid the echoes of your own moves. Play Endless or the Daily Challenge." },
    { property: "og:title", content: "Echo Grid — Outrun yourself" },
    { property: "og:description", content: "Your past is coming for you. How long can you survive?" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: EchoGrid,
});
