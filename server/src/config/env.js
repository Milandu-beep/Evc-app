import dotenv from "dotenv";
import { isValidTimeZone } from "../utils/timezone.js";

dotenv.config();

const required = ["DATABASE_URL", "JWT_SECRET"];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  throw new Error(`Variables d'environnement manquantes : ${missing.join(", ")}`);
}

// Racine des fichiers chez le fournisseur : séparée par environnement pour ne jamais
// mélanger les fichiers de test et de production.
const storageRoot = process.env.STORAGE_ROOT || (process.env.NODE_ENV === "production" ? "EVC" : "EVC-dev");
if (!/^[A-Za-z0-9_-]+$/.test(storageRoot)) {
  throw new Error("STORAGE_ROOT invalide (lettres, chiffres, - et _ uniquement)");
}

// Fuseau horaire de l'église : définit où commence et finit un « jour » (fin automatique des événements).
const timeZone = process.env.APP_TIMEZONE || "Africa/Kinshasa";
if (!isValidTimeZone(timeZone)) throw new Error(`APP_TIMEZONE invalide : ${timeZone}`);

// --- Notifications (voir docs/NOTIFICATIONS.md) ---
// Fournisseur : « webpush » (notifications push du navigateur, sans compte extérieur : clés VAPID créées au premier
// démarrage), « onesignal » (clés requises), « fake » (développement et tests) ou « none » (désactivé : les notifications
// sont créées et planifiées mais pas envoyées). Par défaut : onesignal si ses clés sont présentes, sinon webpush.
const oneSignalKeys = Boolean(process.env.ONESIGNAL_APP_ID && process.env.ONESIGNAL_API_KEY);
const notificationsProvider = process.env.NOTIFICATIONS_PROVIDER || (oneSignalKeys ? "onesignal" : "webpush");
if (!["webpush", "onesignal", "fake", "none"].includes(notificationsProvider)) {
  throw new Error(`NOTIFICATIONS_PROVIDER invalide : ${notificationsProvider} (webpush, onesignal, fake ou none)`);
}
// Clés VAPID facultatives (les deux ou aucune) : sans elles, le serveur crée les siennes et les garde en base (table push_keys).
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || "";
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || "";
if (Boolean(vapidPublicKey) !== Boolean(vapidPrivateKey)) throw new Error("VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY vont ensemble");
const vapidSubject = process.env.VAPID_SUBJECT || "";
if (vapidSubject && !/^(mailto:|https:\/\/)/.test(vapidSubject)) throw new Error("VAPID_SUBJECT invalide (mailto:… ou https://…)");
if (notificationsProvider === "onesignal" && !oneSignalKeys) {
  throw new Error("NOTIFICATIONS_PROVIDER=onesignal exige ONESIGNAL_APP_ID et ONESIGNAL_API_KEY");
}
if (notificationsProvider === "fake" && process.env.NODE_ENV === "production") {
  throw new Error("NOTIFICATIONS_PROVIDER=fake est interdit en production");
}
const dailyMessageTime = process.env.DAILY_MESSAGE_NOTIFY_TIME || "07:00";
if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dailyMessageTime)) throw new Error("DAILY_MESSAGE_NOTIFY_TIME invalide (format HH:MM)");

// --- Sessions (voir docs/AUTH.md) ---
// Jeton d'accès court (24 h au plus) ; jeton de rafraîchissement (1 à 90 jours) ; durée absolue d'une session.
const accessTtl = process.env.JWT_EXPIRES_IN || "15m";
const accessMatch = /^(\d+)([smhd])$/.exec(accessTtl);
const accessSeconds = accessMatch ? Number(accessMatch[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[accessMatch[2]] : NaN;
if (!(accessSeconds >= 60 && accessSeconds <= 86400)) {
  throw new Error(`JWT_EXPIRES_IN invalide : ${accessTtl} (ex. 15m ; entre 1 minute et 24 heures)`);
}
const intInRange = (name, fallback, min, max) => {
  const raw = process.env[name];
  const value = raw === undefined || raw === "" ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} invalide : ${raw} (entier de ${min} à ${max})`);
  return value;
};
const refreshTtlDays = intInRange("REFRESH_TOKEN_TTL_DAYS", 30, 1, 90);
const sessionMaxDays = intInRange("SESSION_MAX_DAYS", 90, 1, 365);
if (sessionMaxDays < refreshTtlDays) throw new Error("SESSION_MAX_DAYS doit être supérieur ou égal à REFRESH_TOKEN_TTL_DAYS");

// --- Sécurité (production uniquement : le développement garde ses valeurs souples) ---
if (process.env.NODE_ENV === "production") {
  if (process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET trop court en production (32 caractères minimum, ex. : openssl rand -base64 48)");
  }
  if (!process.env.CORS_ORIGIN) {
    throw new Error("CORS_ORIGIN est obligatoire en production (origines autorisées, séparées par des virgules)");
  }
}

// Proxy inverse : nombre de proxys de confiance devant l'API (ex. 1 chez un hébergeur), « loopback » ou une plage CIDR.
// Sans cela, derrière un proxy, req.ip est l'adresse du proxy (limiteurs de débit et journal d'audit faussés).
// Désactivé par défaut : une valeur trop large permettrait de falsifier l'adresse IP (X-Forwarded-For).
const trustProxyRaw = (process.env.TRUST_PROXY ?? "").trim();
if (/^(true|\*)$/i.test(trustProxyRaw)) {
  throw new Error("TRUST_PROXY=true est refusé (adresse IP falsifiable) : indiquez le nombre de proxys (ex. 1), « loopback » ou une plage CIDR");
}
const trustProxy = trustProxyRaw === "" || /^false$/i.test(trustProxyRaw) ? false : /^\d+$/.test(trustProxyRaw) ? Number(trustProxyRaw) : trustProxyRaw;

const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT) || 3000,
  trustProxy,
  corsOrigin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim())
    : "*",
  databaseUrl: process.env.DATABASE_URL,
  storageRoot,
  timeZone,
  // Facultatif au démarrage : le module de stockage échoue proprement s'il est absent.
  cloudinary: Object.freeze({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  }),
  notifications: Object.freeze({
    provider: notificationsProvider,
    publicSiteUrl: (process.env.PUBLIC_SITE_URL || "").replace(/\/+$/, ""), // préfixe des liens ouverts au toucher
    dailyMessageTime, // heure locale d'envoi de la notification du message du jour
    maxAgeHours: Number(process.env.NOTIFICATION_MAX_AGE_HOURS) || 24,
    webpush: Object.freeze({ publicKey: vapidPublicKey, privateKey: vapidPrivateKey, subject: vapidSubject }),
    onesignal: Object.freeze({
      appId: process.env.ONESIGNAL_APP_ID,
      apiKey: process.env.ONESIGNAL_API_KEY,
      baseUrl: process.env.ONESIGNAL_BASE_URL || "https://api.onesignal.com",
      // Segments OneSignal correspondant aux audiences (à créer dans le tableau de bord OneSignal)
      segments: Object.freeze({
        ALL: process.env.ONESIGNAL_SEGMENT_ALL || "Total Subscriptions",
        ADMINS: process.env.ONESIGNAL_SEGMENT_ADMINS || "Admins",
        MEMBERS: process.env.ONESIGNAL_SEGMENT_MEMBERS || "Members",
        VISITORS: process.env.ONESIGNAL_SEGMENT_VISITORS || "Visitors",
      }),
    }),
  }),
  jwt: Object.freeze({
    secret: process.env.JWT_SECRET,
    expiresIn: accessSeconds, // secondes
    refreshTtlDays,
    sessionMaxDays,
  }),
});

export default env;
