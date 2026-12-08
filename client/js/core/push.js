import * as api from "./api.js";
import * as member from "./member.js";
import { getLang, onLangChange } from "./i18n.js";
import { isStandalone } from "./pwa.js";

// Notifications push du navigateur (docs/NOTIFICATIONS.md) : l'appareil s'abonne avec la clé publique de l'API, puis
// l'API lui envoie les nouvelles de l'église. Un membre connecté y est lié (audience MEMBERS) ; sinon visiteur.
const DISMISS_KEY = "evc.site.pushDismissed";
const listeners = new Set();
const changed = () => listeners.forEach((fn) => fn());
let config = null;

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;

async function serverKey() {
  config ??= api.get("/notifications/config").then((r) => r.data).catch(() => null);
  const c = await config;
  return c?.enabled && c.publicKey ? c.publicKey : null;
}

const registration = () => navigator.serviceWorker.ready;
async function currentSubscription() {
  if (!supported()) return null;
  return (await registration()).pushManager.getSubscription();
}

// Abonnement (ré)envoyé à l'API : met à jour la langue et le lien avec le membre connecté.
async function register(sub) {
  const body = { ...sub.toJSON(), language: getLang() };
  delete body.expirationTime;
  if (member.hasAccount()) await member.request("POST", "/push/subscriptions", body);
  else await api.send("POST", "/push/subscriptions", { body });
}

/**
 * "on" : cet appareil reçoit les notifications ; "off" : il peut les activer ; "denied" : refusées dans le navigateur ;
 * "install" : sur iPhone, il faut d'abord ajouter le site à l'écran d'accueil ; "unavailable" : navigateur ou API sans push.
 */
export async function status() {
  if (isIos() && !isStandalone() && !("PushManager" in window)) return "install";
  if (!supported() || !(await serverKey())) return "unavailable";
  if (Notification.permission === "denied") return "denied";
  return (await currentSubscription()) && Notification.permission === "granted" ? "on" : "off";
}

const toKey = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function enable() {
  const key = await serverKey();
  if (!key) throw new Error("unavailable");
  if ((await Notification.requestPermission()) !== "granted") {
    changed();
    return false;
  }
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  // Clé du serveur changée (base recréée) : l'ancien abonnement ne peut plus recevoir, il est remplacé
  const current = sub?.options?.applicationServerKey;
  if (sub && current && btoa(String.fromCharCode(...new Uint8Array(current))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
  await register(sub);
  changed();
  return true;
}

export async function disable() {
  const sub = await currentSubscription();
  if (sub) {
    await api.send("DELETE", "/push/subscriptions", { body: { endpoint: sub.endpoint } }).catch(() => null);
    await sub.unsubscribe();
  }
  changed();
}

// Invitation sur l'accueil : montrée tant que l'appareil peut s'abonner et que « Plus tard » n'a pas été choisi.
export const inviteDismissed = () => Boolean(localStorage.getItem(DISMISS_KEY));
export function dismissInvite() {
  localStorage.setItem(DISMISS_KEY, "1");
  changed();
}
export const onPushChange = (fn) => listeners.add(fn);

// Connexion, déconnexion ou changement de langue : l'abonnement existant est relié au bon compte et à la bonne langue.
async function resync() {
  try {
    const sub = await currentSubscription();
    if (sub && Notification.permission === "granted") await register(sub);
  } catch {
    /* hors connexion : resynchronisé au prochain changement */
  }
}
member.onMemberChange(resync);
onLangChange(resync);
