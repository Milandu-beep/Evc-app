// Application installable (docs/PUBLIC_SITE.md §6, Sprint 14) : service worker, invitation à installer, état de la connexion.
const DISMISS_KEY = "evc.site.installDismissed";
let deferred = null; // invitation d'installation gardée par le navigateur (Chrome, Edge, Samsung Internet…)
const listeners = new Set();
const changed = () => listeners.forEach((fn) => fn());

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => null));
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e;
  changed();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  changed();
});

export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

// "prompt" : bouton Installer ; "ios" : marche à suivre de Safari ; null : rien à proposer.
export function installMode() {
  if (isStandalone() || localStorage.getItem(DISMISS_KEY)) return null;
  if (deferred) return "prompt";
  return isIos() ? "ios" : null;
}

export async function install() {
  if (!deferred) return false;
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  changed();
  return outcome === "accepted";
}

export function dismissInstall() {
  localStorage.setItem(DISMISS_KEY, "1");
  changed();
}

export const onInstallChange = (fn) => listeners.add(fn);

export function onConnectivity(fn) {
  window.addEventListener("online", () => fn(true));
  window.addEventListener("offline", () => fn(false));
  fn(navigator.onLine);
}
