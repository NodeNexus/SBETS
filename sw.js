/*
 * Keeps one complete version of SBETS in the browser, so it opens without a connection.
 * A new version is fetched next to the old one and waits until the page says "take over".
 */
const VERSION = '3.0.0';
const NOTES = ['A new look with a light and a dark theme', 'What is safe to spend today, with money kept aside for bills', 'Split payments, regular bills, insights', 'Bank messages and statements instead of typing'];
const CACHE = `sbets-${VERSION}`;
const FILES = [
  './', 'index.html', 'app.css', 'theme.js', 'version.js', 'icon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'fonts/anek-latin.woff2',
  'vendor/preact.js', 'vendor/jsqr.js', 'vendor/qrcode.js',
  ...['bills', 'categories', 'csv', 'dates', 'insights', 'ledger', 'message', 'money', 'people', 'plan', 'statement', 'upi'].map((name) => `book/${name}.js`),
  ...['charts', 'editor', 'entries', 'home', 'icons', 'insights', 'main', 'native', 'parts', 'pay', 'plan', 'samples', 'scanner', 'settings', 'store', 'theming', 'update'].map((name) => `ui/${name}.js`),
];

/** Half of an old and half of a new version would be worse than waiting, so the files have to agree first. */
async function fetchAll() {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
  const text = await (await cache.match('version.js')).text();
  if (!text.includes(`VERSION = '${VERSION}'`)) { await caches.delete(CACHE); throw new Error('The files are still of another version.'); }
}

async function clean() {
  for (const name of await caches.keys()) if (name.startsWith('sbets-') && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
}

async function answer(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request.mode === 'navigate' ? 'index.html' : request, { ignoreSearch: request.mode === 'navigate' });
  return kept ?? fetch(request);
}

self.addEventListener('install', (event) => event.waitUntil(fetchAll()));
self.addEventListener('activate', (event) => event.waitUntil(clean()));
self.addEventListener('fetch', (event) => { if (event.request.method === 'GET' && new URL(event.request.url).origin === location.origin) event.respondWith(answer(event.request)); });
self.addEventListener('message', (event) => {
  if (event.data === 'version') event.ports[0].postMessage({ version: VERSION, notes: NOTES });
  if (event.data === 'take over') self.skipWaiting();
});
