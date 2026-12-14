import { describe, expect, it } from "vitest";
import { resolveServiceWorkerPaths } from "./pwa";

describe("Offline PWA Service Worker Paths", () => {
  it("resolves relative ./sw.js registration and directory page URL on root and subpath deployments", () => {
    const rootPaths = resolveServiceWorkerPaths("https://echogrid.app/");
    expect(rootPaths).toEqual({
      swPath: "./sw.js",
      scope: "./",
      pageUrl: "https://echogrid.app/",
    });

    const ghPages = resolveServiceWorkerPaths("https://shad0wzi.github.io/echo-grid/");
    expect(ghPages).toEqual({
      swPath: "./sw.js",
      scope: "./",
      pageUrl: "https://shad0wzi.github.io/echo-grid/",
    });

    const ghPagesWithQuery = resolveServiceWorkerPaths(
      "https://shad0wzi.github.io/echo-grid/?rival=Maya",
    );
    expect(ghPagesWithQuery).toEqual({
      swPath: "./sw.js",
      scope: "./",
      pageUrl: "https://shad0wzi.github.io/echo-grid/",
    });

    const indexPath = resolveServiceWorkerPaths("https://shad0wzi.github.io/echo-grid/index.html");
    expect(indexPath).toEqual({
      swPath: "./sw.js",
      scope: "./",
      pageUrl: "https://shad0wzi.github.io/echo-grid/",
    });
  });
});
