export async function registerOfflineApp(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const host = window.location.hostname.toLowerCase();
  const label = host.split('.')[0] ?? '';
  const platform = ['.lovable.app', '.gpt-eng.com', '.gptengineer.run'].some(suffix => host.endsWith(suffix));
  const preview = platform && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label));
  const blockedDomain = ['lovableproject.com', 'lovableproject-dev.com', 'beta.lovable.dev'].some(domain => host === domain || host.endsWith(`.${domain}`));
  const blocked = !import.meta.env.PROD || window.self !== window.top || preview || blockedDomain || new URLSearchParams(window.location.search).get('sw') === 'off';
  try {
    if (blocked) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.filter(r => [r.active, r.waiting, r.installing].some(worker => worker && new URL(worker.scriptURL).pathname === '/sw.js')).map(r => r.unregister()));
      return;
    }
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    try {
      const cache = await caches.open(`workbox-runtime-${registration.scope}`);
      if (!(await cache.match(window.location.pathname))) await cache.add(window.location.pathname);
    } catch { /* First launch may already be offline. */ }
  } catch { /* Gameplay doesn't depend on installation. */ }
}
