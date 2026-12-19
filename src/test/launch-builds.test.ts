import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 5 Launch Artifacts & CI Workflows (itch.io + Google Play .aab)", () => {
  it("wires build:itch script and relative-path itch.io packaging script", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.["build:itch"]).toBe("node scripts/build-itch.mjs");

    const buildItch = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/build-itch.mjs"),
      "utf8",
    );
    expect(buildItch).toContain("vite.mobile.config.ts");
    expect(buildItch).toContain("echo-grid-itch-web.zip");
    expect(buildItch).toContain("./assets/");

    const workflow = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/deploy-itch.yml"),
      "utf8",
    );
    expect(workflow).toContain("build:itch");
    expect(workflow).toContain("echo-grid-itch-web.zip");
    expect(workflow).toContain("secrets.ITCHIO_API_KEY");
    expect(workflow).toContain("secrets.ITCHIO_TARGET");
  });

  it("wires Google Play .aab bundleRelease build and verification in Android workflow & prepare script", () => {
    const androidWf = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/build-apk.yml"),
      "utf8",
    );
    expect(androidWf).toContain("bundleRelease");
    expect(androidWf).toContain("app-release.aab");
    expect(androidWf).toContain("jarsigner -verify");
    expect(androidWf).toContain("echo-grid-play-aab-");

    const prepareAndroid = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/prepare-android.mjs"),
      "utf8",
    );
    expect(prepareAndroid).toContain("signingConfigs.release");
    expect(prepareAndroid).toContain("bundle {");
    expect(prepareAndroid).toContain("versionCode");
    expect(prepareAndroid).toContain("maven-central.storage-download.googleapis.com");
  });

  it("uses static import.meta.env accesses for mobile/PWA builds and avoids secrets in workflow if conditions", () => {
    const supaClient = fs.readFileSync(
      path.resolve(process.cwd(), "src/engine/supabaseClient.ts"),
      "utf8",
    );
    expect(supaClient).toContain("import.meta.env.VITE_SUPABASE_URL");
    expect(supaClient).toContain("import.meta.env.VITE_SUPABASE_ANON_KEY");
    expect(supaClient).not.toContain("meta.env?.[");

    const echoGrid = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/EchoGrid.tsx"),
      "utf8",
    );
    expect(echoGrid).toContain("import.meta.env.VITE_PUBLIC_APP_URL");

    const mobileCfg = fs.readFileSync(path.resolve(process.cwd(), "vite.mobile.config.ts"), "utf8");
    expect(mobileCfg).toContain("envDir: path.resolve(__dirname)");

    const itchWf = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/deploy-itch.yml"),
      "utf8",
    );
    expect(itchWf).not.toMatch(/^\s*if:.*secrets\./m);
  });
});
