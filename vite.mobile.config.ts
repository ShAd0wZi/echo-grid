import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const mobileDailyAdapter = path.resolve(__dirname, "src/functions/daily.mobile.ts");
const mobileOnlineAdapter = path.resolve(__dirname, "src/functions/online.mobile.ts");

export default defineConfig({
  root: path.resolve(__dirname, "mobile"),
  base: "./",
  publicDir: path.resolve(__dirname, "public"),
  plugins: [react(), tailwindcss()],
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
