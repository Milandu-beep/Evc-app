// Service worker du site public (docs/PUBLIC_SITE.md §6, Sprint 14). Trois réserves :
// - coquille : fichiers du site, mis en réserve à l'installation, servis tout de suite puis rafraîchis en arrière-plan ;
// - api : lectures GET publiques de l'API (ni /api/admin, ni /api/members, ni /api/social), réseau d'abord et réserve si la connexion manque ;
// - images : photos (Cloudinary), réserve d'abord, limitée aux IMAGE_LIMIT plus récentes.
// Changer VERSION vide les anciennes réserves au prochain passage. La liste SHELL est vérifiée par tests/pwa.test.mjs.
const VERSION = "v1";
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
  "js/core/pwa.js",
  "js/core/router.js",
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
  "js/pages/sermons.js",
  "js/ui/components.js",
  "js/ui/dom.js",
  "js/ui/form.js",
  "js/ui/icons.js",
  "js/ui/layout.js",
  "js/ui/social.js",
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
