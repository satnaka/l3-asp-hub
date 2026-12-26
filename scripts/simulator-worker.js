/* global version, paths */
// Only public build assets belong here. Neither API calls nor user-specific
// URLs, authentication, TANs or writes ever go into the shell cache.
const prefix = 'line3-shell-';
const name = prefix + version;
const buildTag = /<meta name="asp-build" content="([a-f0-9]+)">/;
async function pageVersion(response) {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null;
  const html = await response.clone().text();
  const build = html.match(buildTag)?.[1];
  // An intentional rollback to the pre-offline dashboard must still load.
  if (!build && html.includes('<title>RIYADH METRO LINE 3 ASP</title>') &&
      html.includes('src="/assets/index-') && html.includes('<div id="root">')) return 'legacy';
  return build;
}
async function install() {
  const cache = await caches.open(name);
  try {
    // A Pages catch-all can serve index.html with HTTP 200 for a missing file.
    const entries = await Promise.allSettled(paths.map(async path => {
      const response = await fetch(path, {cache:'no-store', credentials:'omit', redirect:'error'});
      const type = response.headers.get('content-type') || '';
      if (!response.ok || (path === '/' ? await pageVersion(response) !== version : type.includes('text/html'))) {
        throw new Error('Missing or mismatched offline asset '+path);
      }
      return cache.put(path, response);
    }));
    const failure = entries.find(result=>result.status==='rejected');
    if (failure) throw failure.reason;
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== name) await caches.delete(key);
  }
})()));
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || event.data !== 'check-offline') return;
  event.waitUntil((async () => {
    const stored = new Set((await (await caches.open(name)).keys()).map(req => new URL(req.url).pathname));
    port.postMessage({version, complete:paths.every(path => stored.has(path))});
  })());
});
async function navigate(request) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 3500);
  try {
    const response = await fetch(request,{signal:abort.signal, cache:'no-store'});
    // Keep refresh working across deployments, but never replace a valid
    // dashboard with an outage page, challenge or captive portal.
    if (await pageVersion(response)) return response;
  } catch { /* Network unavailable */ }
  finally { clearTimeout(timer); }
  return (await caches.match('/',{cacheName:name})) || Response.error();
}
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('range')) return;
  const path = url.pathname;
  if (req.mode === 'navigate' && (path === '/' || path === '/index.html')) {
    event.respondWith(navigate(req));
  } else if (path !== '/' && paths.includes(path)) {
    event.respondWith(caches.match(path,{cacheName:name}).then(hit => hit || fetch(req)));
  }
});
