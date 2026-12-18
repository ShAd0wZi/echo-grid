const PAGE_CACHE = "echo-grid-pages";

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isNativeCapacitorRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return typeof cap?.isNativePlatform === "function" && cap.isNativePlatform() === true;
}

export function resolveServiceWorkerPaths(href: string): {
  swPath: string;
  scope: string;
  pageUrl: string;
} {
  return {
    swPath: "./sw.js",
    scope: "./",
    pageUrl: new URL("./", href).href,
  };
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    // Sandboxed or cross-origin iframes (such as itch.io embeds) may block top access.
    return true;
  }
}

export async function registerOfflineApp(): Promise<void> {
  if (typeof window === "undefined") return;
  const inIframe = isEmbeddedIframe();
  if (inIframe || !("serviceWorker" in navigator)) return;
  const protocol = window.location.protocol;
  if ((protocol !== "http:" && protocol !== "https:") || isNativeCapacitorRuntime()) return;

  const host = window.location.hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const platform = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some((suffix) =>
    host.endsWith(suffix),
  );
  const preview =
    platform &&
    (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label));
  const blockedDomain = ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"].some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  const blocked =
    !import.meta.env.PROD ||
    preview ||
    blockedDomain ||
    new URLSearchParams(window.location.search).get("sw") === "off";

  try {
    if (blocked) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) =>
            [registration.active, registration.waiting, registration.installing].some(
              (worker) => worker && new URL(worker.scriptURL).pathname.endsWith("/sw.js"),
            ),
          )
          .map((registration) => registration.unregister()),
      );
      return;
    }

    const { swPath, scope, pageUrl } = resolveServiceWorkerPaths(window.location.href);
    await navigator.serviceWorker.register(swPath, { scope });
    await navigator.serviceWorker.ready;
    try {
      const cache = await caches.open(PAGE_CACHE);
      if (!(await cache.match(pageUrl))) {
        await cache.add(pageUrl);
      }
    } catch {
      // First launch may already be offline.
    }
  } catch {
    // Gameplay never depends on service worker installation.
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true
  );
}
