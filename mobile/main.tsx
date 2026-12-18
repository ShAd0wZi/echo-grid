import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../src/styles.css";
import { EchoGrid } from "../src/components/EchoGrid";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 45_000,
      retry: 1,
    },
  },
});

const params = new URLSearchParams(window.location.search);
const initialReplayCode = params.get("r") ?? undefined;
const initialRivalHandle = params.get("rival") ?? undefined;
const initialChallengeMode = params.get("challenge") ?? undefined;

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <EchoGrid
          {...(initialReplayCode ? { initialReplayCode } : {})}
          {...(initialRivalHandle ? { initialRivalHandle } : {})}
          {...(initialChallengeMode ? { initialChallengeMode } : {})}
        />
      </QueryClientProvider>
    </StrictMode>,
  );
}
