// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [VitePWA({
    outDir: "dist/client",
    registerType: "autoUpdate",
    injectRegister: null,
    devOptions: { enabled: false },
    includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"],
    manifest: {
      name: "Echo Grid", short_name: "Echo Grid", description: "Your past is coming for you. A turn-based survival arcade.",
      theme_color: "#080b10", background_color: "#080b10", display: "standalone", orientation: "portrait", start_url: "/", scope: "/",
      icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }],
    },
    workbox: {
      navigateFallback: null,
      globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
      runtimeCaching: [{
        urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
        handler: "NetworkFirst", options: { networkTimeoutSeconds: 3 },
      }, {
        urlPattern: ({ request, url }) => url.origin === self.location.origin && /\/assets\/.*[-.][\w-]{8,}\.(js|css|woff2)$/.test(url.pathname) && request.mode !== "navigate",
        handler: "CacheFirst", options: { cacheName: "echo-grid-assets" },
      }],
    },
  })],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
