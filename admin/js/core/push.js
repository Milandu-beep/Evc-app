import * as api from "./api.js";
import { getLang } from "./i18n.js";

// Notifications push sur l'appareil de l'administrateur (docs/NOTIFICATIONS.md) : il reçoit les notifications de test
// (audience ADMINS). Le service worker (sw.js) n'est installé qu'à l'activation.
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;

async function publicKey() {
  const c = await api.get("/notifications/config").catch(() => null);
  return c?.enabled && c.publicKey ? c.publicKey : null;
}

const existing = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

// "on" | "off" | "denied" | "unavailable" (navigateur sans push, ou notifications désactivées sur le serveur)
export async function status() {
  if (!supported() || !(await publicKey())) return "unavailable";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && (await existing()) ? "on" : "off";
}

const toKey = (b64) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function enable() {
  const key = await publicKey();
  if (!key || (await Notification.requestPermission()) !== "granted") return false;
  await navigator.serviceWorker.register("sw.js");
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) }));
  const body = { ...sub.toJSON(), language: getLang() };
  delete body.expirationTime;
  await api.post("/admin/push/subscriptions", body);
  return true;
}

export async function disable() {
  const sub = await existing();
  if (!sub) return;
  await api.request("DELETE", "/admin/push/subscriptions", { body: { endpoint: sub.endpoint } }).catch(() => null);
  await sub.unsubscribe();
}
