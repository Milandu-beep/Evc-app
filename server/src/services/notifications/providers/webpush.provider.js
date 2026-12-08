import { generateVAPIDKeys, sendNotification } from "web-push";
import { prismaRaw } from "../../../config/prisma.js";
import NotificationProvider, { ProviderError } from "./provider.js";

const PAGE = 500; // abonnements lus par page
const PARALLEL = 20; // envois simultanés
const TTL_SECONDS = 24 * 3600; // un téléphone éteint reçoit encore la notification dans les 24 h
const GONE = new Set([404, 410]); // abonnement expiré ou retiré par le navigateur : supprimé

// Appareils visés par chaque audience (docs/NOTIFICATIONS.md §4).
const AUDIENCE_WHERE = Object.freeze({
  ALL: { adminId: null },
  MEMBERS: { memberId: { not: null } },
  VISITORS: { memberId: null, adminId: null },
  ADMINS: { adminId: { not: null } },
});

/**
 * Notifications push du navigateur (norme Web Push, clés VAPID) : aucun compte extérieur. Chaque appareil abonné
 * (table push_subscriptions) reçoit la notification dans sa langue. Les clés viennent de VAPID_PUBLIC_KEY /
 * VAPID_PRIVATE_KEY, ou sont créées au premier démarrage et gardées en base (table push_keys) : init() les charge.
 * Idempotent : chaque appareil retient la dernière notification reçue, une reprise ne la lui renvoie pas.
 */
export default class WebPushProvider extends NotificationProvider {
  constructor({ publicKey = "", privateKey = "", subject = "", publicSiteUrl = "", db = prismaRaw, sendImpl = sendNotification } = {}) {
    super();
    this.keys = publicKey && privateKey ? { publicKey, privateKey } : null;
    this.subject = subject || (publicSiteUrl.startsWith("https://") ? publicSiteUrl : "https://eglisevieceleste.vercel.app");
    this.db = db;
    this.sendImpl = sendImpl;
  }

  get name() {
    return "webpush";
  }

  get enabled() {
    return Boolean(this.keys);
  }

  /** Clé publique transmise aux navigateurs (applicationServerKey). */
  get publicKey() {
    return this.keys?.publicKey ?? null;
  }

  /** Charge les clés gardées en base, ou les crée (une seule fois, même avec plusieurs serveurs démarrant ensemble). */
  async init() {
    if (this.keys) return this;
    const stored = await this.db.pushKey.findUnique({ where: { id: 1 } });
    if (stored) {
      this.keys = { publicKey: stored.publicKey, privateKey: stored.privateKey };
      return this;
    }
    const fresh = generateVAPIDKeys();
    await this.db.pushKey.createMany({ data: [{ id: 1, ...fresh }], skipDuplicates: true });
    const kept = await this.db.pushKey.findUnique({ where: { id: 1 } });
    this.keys = { publicKey: kept.publicKey, privateKey: kept.privateKey };
    return this;
  }

  /** Contenu chiffré envoyé à un appareil : texte dans sa langue, chemin de la page à ouvrir au toucher. */
  payloadFor(message, language) {
    const c = message.contents[language] ?? message.contents[message.defaultLanguage];
    return JSON.stringify({ title: c.title, body: c.body, path: c.path ?? null, tag: message.notificationId, data: message.data });
  }

  async deliver(sub, message) {
    try {
      await this.sendImpl({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, this.payloadFor(message, sub.language), {
        vapidDetails: { subject: this.subject, ...this.keys },
        TTL: TTL_SECONDS,
        urgency: message.type === "TEST" ? "high" : "normal",
        topic: message.notificationId.replace(/-/g, "").slice(0, 32), // remplace une version non encore remise
      });
      await this.db.pushSubscription.update({ where: { id: sub.id }, data: { lastNotificationId: message.notificationId, lastSuccessAt: new Date(), failures: 0 } });
      return "sent";
    } catch (err) {
      if (GONE.has(err.statusCode)) {
        await this.db.pushSubscription.deleteMany({ where: { id: sub.id } });
        return "gone";
      }
      await this.db.pushSubscription.updateMany({ where: { id: sub.id }, data: { failures: { increment: 1 } } });
      // Réseau, 429, 5xx : passager ; autre refus (400, 403, 413) : propre à cet appareil
      const transient = !err.statusCode || err.statusCode === 429 || err.statusCode >= 500;
      return transient ? "transient" : "refused";
    }
  }

  async send(message) {
    if (!this.enabled) throw new ProviderError("Notifications push : clés VAPID non chargées", { retryable: false });
    const where = { ...(AUDIENCE_WHERE[message.audience] ?? AUDIENCE_WHERE.ALL), OR: [{ lastNotificationId: null }, { lastNotificationId: { not: message.notificationId } }] };
    const counts = { sent: 0, gone: 0, transient: 0, refused: 0 };
    let cursor = null;
    for (;;) {
      const page = await this.db.pushSubscription.findMany({ where: { ...where, ...(cursor && { id: { gt: cursor } }) }, orderBy: { id: "asc" }, take: PAGE });
      for (let i = 0; i < page.length; i += PARALLEL) {
        const results = await Promise.all(page.slice(i, i + PARALLEL).map((sub) => this.deliver(sub, message)));
        for (const r of results) counts[r] += 1;
      }
      if (page.length < PAGE) break;
      cursor = page.at(-1).id;
    }
    // Rien n'est arrivé à cause d'incidents passagers : nouvelle tentative (les appareils déjà servis sont sautés)
    if (counts.transient && !counts.sent) {
      throw new ProviderError(`Service push injoignable (${counts.transient} appareil(s))`, { retryable: true, details: counts });
    }
    return { providerMessageId: `webpush:${message.notificationId}`, recipients: counts.sent };
  }
}
