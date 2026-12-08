import { prismaRaw } from "../../config/prisma.js";
import { DEFAULT_LANGUAGE } from "../../config/constants.js";
import { coverDto } from "../content/dto.js";

// Notifications de l'application (cloche du site, docs/NOTIFICATIONS.md) : celles déjà envoyées, des FEED_DAYS derniers jours,
// adressées à tout le monde ou au profil de la personne (membre connecté ou visiteur). Jamais celles des administrateurs.
// L'état « vue » reste sur l'appareil (aucune donnée personnelle côté serveur).
export const FEED_DAYS = 60;

const COVER = { select: { coverImage: true } };
const INCLUDE = { translations: true, event: COVER, news: COVER, sermon: COVER, dailyMessage: { select: { image: true } } };

export async function feed({ lang, isMember, limit }, now = new Date()) {
  const since = new Date(now.getTime() - FEED_DAYS * 24 * 3600e3);
  const rows = await prismaRaw.notification.findMany({
    where: {
      deletedAt: null,
      status: "SENT",
      type: { not: "TEST" },
      sentAt: { gte: since },
      audience: { in: ["ALL", isMember ? "MEMBERS" : "VISITORS"] },
    },
    include: INCLUDE,
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  return rows.map((n) => {
    const tr = n.translations.find((t) => t.language === lang) ?? n.translations.find((t) => t.language === DEFAULT_LANGUAGE) ?? n.translations[0];
    const cover = n.event?.coverImage ?? n.news?.coverImage ?? n.sermon?.coverImage ?? n.dailyMessage?.image ?? null;
    return {
      id: n.id,
      type: n.type,
      title: tr?.title ?? "",
      body: tr?.message ?? "",
      path: tr?.url ?? null,
      sentAt: n.sentAt,
      image: coverDto(cover),
    };
  });
}
