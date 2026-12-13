import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../src/styles.css";
import { EchoGrid } from "../src/components/EchoGrid";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 0,
    },
  },
});

const params = new URLSearchParams(window.location.search);
const initialReplayCode = params.get("r") ?? undefined;

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <EchoGrid {...(initialReplayCode ? { initialReplayCode } : {})} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
