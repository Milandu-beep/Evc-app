import * as api from "./api.js";
import * as member from "./member.js";
import { getLang, onLangChange } from "./i18n.js";

// Cloche de l'application (docs/NOTIFICATIONS.md) : les notifications déjà envoyées par l'église, lues sur l'API
// (/notifications/feed, selon le profil : membre connecté ou visiteur). Une notification est « vue » quand on la touche ;
// cet état reste sur l'appareil (localStorage), sans compte ni donnée personnelle.
const SEEN_KEY = "evc.site.notificationsSeen";
const SEEN_MAX = 300;
const REFRESH_MS = 5 * 60 * 1000;

let items = [];
let loaded = false;
let pending = null;
const listeners = new Set();

const readSeen = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
};
let seen = readSeen();
const saveSeen = () => localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-SEEN_MAX)));

const emit = () => listeners.forEach((fn) => fn());
export const onNotificationsChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const list = () => items;
export const isLoaded = () => loaded;
export const isSeen = (id) => seen.has(id);
export const unreadCount = () => items.filter((n) => !seen.has(n.id)).length;

// Relit la liste (au démarrage, toutes les 5 minutes, au retour sur l'application, après connexion ou changement de langue).
export function refresh() {
  pending ??= (async () => {
    try {
      const path = `/notifications/feed?lang=${getLang()}&limit=30`;
      const { data } = member.hasAccount() ? await member.request("GET", path) : await api.send("GET", path);
      items = data ?? [];
      loaded = true;
      emit();
    } catch (err) {
      loaded = true;
      emit();
      throw err;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export function markSeen(id) {
  if (seen.has(id)) return;
  seen.add(id);
  saveSeen();
  emit();
}

export function markAllSeen() {
  items.forEach((n) => seen.add(n.id));
  saveSeen();
  emit();
}

// Une autre fenêtre de l'application a marqué des notifications : même compteur partout.
window.addEventListener("storage", (e) => {
  if (e.key !== SEEN_KEY) return;
  seen = readSeen();
  emit();
});

export function startNotifications() {
  const quiet = () => refresh().catch(() => {});
  quiet();
  setInterval(() => document.visibilityState === "visible" && quiet(), REFRESH_MS);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && quiet());
  member.onMemberChange(quiet);
  onLangChange(quiet);
  // Une notification push reçue pendant que l'application est ouverte : la cloche se met à jour.
  navigator.serviceWorker?.addEventListener?.("message", (e) => e.data?.type === "push" && quiet());
}
