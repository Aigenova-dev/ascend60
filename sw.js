const CACHE = 'ascend60-v5';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'store.js', 'engine.js', 'config.js', 'manifest.webmanifest', 'fonts/sans.woff2', 'fonts/condensed.woff2', 'icons/180.png', 'icons/192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ascend60-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Newest version when online, saved copy when not.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined);
  const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
  // A weak signal should not leave you on a blank screen: after 3 seconds use the saved copy.
  const slow = new Promise(r => setTimeout(r, 3000)).then(saved).then(r => r || net);
  e.respondWith(Promise.race([net.catch(async () => (await saved()) || Response.error()), slow]).catch(() => Response.error()));
});
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { /* show the default */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'Ascend 60', { body: m.body || 'Open the game.', tag: m.tag, icon: 'icons/192.png' }),
    m.badge != null && navigator.setAppBadge ? navigator.setAppBadge(m.badge).catch(() => {}) : null,
  ]));
});
self.addEventListener('notificationclick', e => { e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => w[0] ? w[0].focus() : self.clients.openWindow('./'))); });
