export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Echo Grid — Connection interrupted</title>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <style>
      body { font: 15px/1.55 system-ui, -apple-system, sans-serif; background: #0a0d14; color: #eef2f8; display: grid; place-items: center; min-height: 100dvh; margin: 0; padding: 1.5rem; }
      .card { max-width: 26rem; width: 100%; text-align: center; padding: 2rem; border-radius: 16px; background: #131823; border: 1px solid #242d3f; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; letter-spacing: -0.02em; }
      p { color: #8c98ad; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.65rem 1.2rem; border-radius: 10px; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #5ef2e6; color: #091619; }
      .secondary { background: transparent; color: #eef2f8; border-color: #2b364b; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Signal interrupted</h1>
      <p>Something went wrong loading this view. Your local run and streaks are safe.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Back to Echo Grid</a>
      </div>
    </div>
  </body>
</html>`;
}
