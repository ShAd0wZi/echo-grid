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
  });
});
