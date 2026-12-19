import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const mobileDailyAdapter = path.resolve(__dirname, "src/functions/daily.mobile.ts");
const mobileOnlineAdapter = path.resolve(__dirname, "src/functions/online.mobile.ts");

export default defineConfig({
  root: path.resolve(__dirname, "mobile"),
  envDir: path.resolve(__dirname),
  base: "./",
  publicDir: path.resolve(__dirname, "public"),
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      outDir: path.resolve(__dirname, "dist-mobile"),
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      devOptions: { enabled: false },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,ico,woff2,webmanifest}"],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/~oauth/, /^\/_serverFn/, /^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.origin === "https://fonts.googleapis.com" ||
              url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "echo-grid-fonts",
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: [
      { find: "../functions/daily", replacement: mobileDailyAdapter },
      { find: "@/functions/daily", replacement: mobileDailyAdapter },
      { find: "../functions/online", replacement: mobileOnlineAdapter },
      { find: "@/functions/online", replacement: mobileOnlineAdapter },
      { find: "@", replacement: path.resolve(__dirname, "src") },
    ],
  },
  build: {
    outDir: path.resolve(__dirname, "dist-mobile"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
