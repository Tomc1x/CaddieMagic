/* CaddieMagic — service worker : l'application s'ouvre et se consulte hors ligne.
 *
 * - Interface (HTML, JS, CSS, polices) : servie depuis le cache, mise à jour en arrière-plan.
 * - Lectures de l'API (GET) : réseau d'abord ; sans réseau, la dernière réponse connue (listes, stock, planning…).
 * - Écritures (POST, PUT, DELETE) : jamais mises en cache ; hors ligne, l'interface prévient qu'il faut se reconnecter.
 * Les données d'un compte ne survivent pas à la déconnexion : le cache de l'API est vidé au logout (message "logout").
 */
const VERSION = "v2";
const SHELL = `caddiemagic-shell-${VERSION}`;
const API = `caddiemagic-api-${VERSION}`;
const PRECACHE = ["/", "/favicon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, API].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "logout") event.waitUntil(caches.delete(API));
});

const isApiRead = (req, url) => req.method === "GET" && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/auth/");

async function networkFirst(req) {
  const cache = await caches.open(API);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const cached = await cache.match(req);
    if (cached) return cached;
    return new Response(JSON.stringify({ detail: "Network error. Check your connection." }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

async function shellFirst(req) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req);
  const fresh = fetch(req).then((res) => {
    if (res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  }).catch(() => undefined);
  return cached || (await fresh) || Response.error();
}

async function page(req) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(SHELL)).put("/", res.clone()); // l'application monopage : un seul document
    return res;
  } catch {
    return (await caches.match("/")) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate" && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/admin/")) return event.respondWith(page(req));
  if (isApiRead(req, url)) return event.respondWith(networkFirst(req));
  if (req.method === "GET" && (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/media/") || PRECACHE.includes(url.pathname))) {
    return event.respondWith(shellFirst(req));
  }
});

/* ───────── Notifications (Web Push) ───────── */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "CaddieMagic", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "CaddieMagic", {
      body: data.body || "", tag: data.tag || undefined, icon: "/favicon.svg", badge: "/favicon.svg", data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.location.origin));
      if (open) return open.navigate(url).then((w) => (w || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
