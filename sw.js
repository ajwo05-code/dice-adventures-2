// Keeps the whole game on the device so it plays with no internet. A new version is fetched when online.
const V = 'dice-d091c60cfd', FILES = ["./", "app.js", "apple-touch-icon.png", "art.js", "audio.js", "engine.js", "fonts/lilita.woff2", "fonts/nunito.woff2", "icon-512.png", "index.html", "levels.js", "manifest.webmanifest", "story.js", "style.css"];
addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())); });
addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dice-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())); });
addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
