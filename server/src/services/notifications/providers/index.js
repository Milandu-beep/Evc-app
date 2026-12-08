import env from "../../../config/env.js";
import FakeProvider from "./fake.provider.js";
import NotificationProvider from "./provider.js";
import OneSignalProvider from "./onesignal.provider.js";
import WebPushProvider from "./webpush.provider.js";

// Fournisseur « aucun » : désactivé. Les notifications sont créées et planifiées, mais rien n'est envoyé.
class NoneProvider extends NotificationProvider {
  get name() {
    return "none";
  }
}

function buildFromEnv() {
  const { provider, onesignal, webpush, publicSiteUrl } = env.notifications;
  if (provider === "webpush") return new WebPushProvider({ ...webpush, publicSiteUrl });
  if (provider === "onesignal") return new OneSignalProvider({ ...onesignal, publicSiteUrl });
  if (provider === "fake") return new FakeProvider();
  return new NoneProvider();
}

let current = null;

export const getProvider = () => (current ??= buildFromEnv());

// Remplace le fournisseur (tests : FakeProvider ; réinitialisation : setProvider(null)).
export const setProvider = (provider) => {
  current = provider;
};

// Au démarrage du serveur : le fournisseur Web Push charge (ou crée) ses clés VAPID.
export const initProvider = async () => {
  const p = getProvider();
  if (typeof p.init === "function") await p.init();
  return p;
};

export { FakeProvider, NoneProvider, OneSignalProvider, WebPushProvider };
