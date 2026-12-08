import { prismaRaw } from "../../config/prisma.js";

// Appareils abonnés aux notifications push du navigateur (docs/NOTIFICATIONS.md §1). Un appareil = un endpoint (URL unique
// donnée par le navigateur). Réabonner le même appareil met à jour ses clés, sa langue et son lien (membre, administrateur).
const LIMIT_PER_OWNER = 20; // appareils gardés par membre ou administrateur : les plus anciens partent au-delà

export async function subscribe({ endpoint, keys, language = "fr" }, { memberId = null, adminId = null } = {}) {
  const data = { p256dh: keys.p256dh, auth: keys.auth, language, memberId, adminId };
  const sub = await prismaRaw.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  const owner = memberId ? { memberId } : adminId ? { adminId } : null;
  if (owner) {
    const extra = await prismaRaw.pushSubscription.findMany({ where: owner, orderBy: { updatedAt: "desc" }, skip: LIMIT_PER_OWNER, select: { id: true } });
    if (extra.length) await prismaRaw.pushSubscription.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
  }
  return { id: sub.id, language: sub.language, linked: memberId ? "member" : adminId ? "admin" : "visitor" };
}

// Désabonnement : connaître l'endpoint suffit (il n'est connu que du navigateur qui l'a reçu).
export async function unsubscribe(endpoint) {
  const { count } = await prismaRaw.pushSubscription.deleteMany({ where: { endpoint } });
  return { removed: count };
}

// Compteurs pour l'administration (page Notifications).
export async function counts() {
  const [total, members, admins] = await Promise.all([
    prismaRaw.pushSubscription.count({ where: { adminId: null } }),
    prismaRaw.pushSubscription.count({ where: { memberId: { not: null } } }),
    prismaRaw.pushSubscription.count({ where: { adminId: { not: null } } }),
  ]);
  return { devices: total, members, visitors: total - members, admins };
}
