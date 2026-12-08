// Service worker du site public (docs/PUBLIC_SITE.md §6, Sprint 14). Trois réserves :
// - coquille : fichiers du site, mis en réserve à l'installation, servis tout de suite puis rafraîchis en arrière-plan ;
// - api : lectures GET publiques de l'API (ni /api/admin, ni /api/members, ni /api/social), réseau d'abord et réserve si la connexion manque ;
// - images : photos (Cloudinary), réserve d'abord, limitée aux IMAGE_LIMIT plus récentes.
// Changer VERSION vide les anciennes réserves au prochain passage. La liste SHELL est vérifiée par tests/pwa.test.mjs.
// Il reçoit aussi les notifications push (docs/NOTIFICATIONS.md) : affichage, puis ouverture de la page au toucher.
const VERSION = "v3";
const SHELL_CACHE = `evc-shell-${VERSION}`;
const API_CACHE = `evc-api-${VERSION}`;
const IMAGE_CACHE = `evc-images-${VERSION}`;
const IMAGE_LIMIT = 80;

const SHELL = [
  "./",
  "index.html",
  "config.js",
  "manifest.webmanifest",
  "css/site.css",
  "assets/apple-touch-icon.png",
  "assets/badge-96.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-96.png",
  "assets/icon-maskable-512.png",
  "assets/logo-light.png",
  "js/app.js",
  "js/theme-init.js",
  "js/core/api.js",
  "js/core/format.js",
  "js/core/i18n.js",
  "js/core/member.js",
  "js/core/notifications.js",
  "js/core/push.js",
  "js/core/pwa.js",
  "js/core/router.js",
  "js/core/seo.js",
  "js/core/social.js",
  "js/core/theme.js",
  "js/locales/en.js",
  "js/locales/fr.js",
  "js/pages/account.js",
  "js/pages/cards.js",
  "js/pages/church.js",
  "js/pages/events.js",
  "js/pages/gallery.js",
  "js/pages/home.js",
  "js/pages/messages.js",
  "js/pages/news.js",
  "js/pages/notifications.js",
  "js/pages/sermons.js",
  "js/ui/components.js",
  "js/ui/dom.js",
  "js/ui/form.js",
  "js/ui/icons.js",
  "js/ui/layout.js",
  "js/ui/push.js",
  "js/ui/sheet.js",
  "js/ui/social.js",
  "js/ui/tint.js",
  "js/ui/viewer.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = [SHELL_CACHE, API_CACHE, IMAGE_CACHE];
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("evc-") && !keep.includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function shellFirst(event) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const network = fetch(event.request).then((res) => {
    if (res.ok) cache.put(event.request, res.clone());
    return res;
  });
  if (cached) {
    event.waitUntil(network.catch(() => null));
    return cached;
  }
  return network.catch(async () => (event.request.mode === "navigate" ? cache.match("index.html") : Response.error()));
}

async function networkFirst(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function imageFirst(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") {
    await cache.put(request, res.clone());
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - IMAGE_LIMIT)).map((k) => cache.delete(k)));
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (!url.pathname.includes("/api/")) event.respondWith(shellFirst(event));
    return;
  }
  // Jamais en réserve : l'administration, les comptes des membres (données personnelles) et les compteurs sociaux (en direct).
  if (url.pathname.includes("/api/") && !/\/api\/(admin|members|social)(\/|$)/.test(url.pathname)) event.respondWith(networkFirst(request));
  else if (request.destination === "image") event.respondWith(imageFirst(request));
});

// --- Notifications push ---
// Contenu envoyé par l'API (providers/webpush.provider.js) : { title, body, path, tag }.
// En-tête aux couleurs de l'église : son logo en grande icône, sa silhouette en petite icône de la barre d'état (Android),
// son nom devant le titre. L'application ouverte est prévenue (la cloche se met à jour).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() ?? "" };
  }
  const church = "Église Vie Céleste";
  const title = data.title ? `${church} · ${data.title}` : church;
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "assets/icon-192.png",
      badge: "assets/badge-96.png",
      tag: data.tag || undefined,
      timestamp: Date.now(),
      data: { path: data.path || "/" },
    }),
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => tabs.forEach((c) => c.postMessage({ type: "push" }))),
  ]));
});

// Toucher : la page de la publication s'ouvre dans l'onglet du site déjà ouvert, sinon dans un nouveau.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(`./#${event.notification.data?.path || "/"}`, self.registration.scope).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = tabs.find((c) => c.url.startsWith(self.registration.scope));
    if (tab) {
      await tab.focus();
      return tab.navigate(url).catch(() => null);
    }
    return self.clients.openWindow(url);
  })());
});
