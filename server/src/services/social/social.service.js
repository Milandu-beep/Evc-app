import prisma, { prismaRaw } from "../../config/prisma.js";
import AppError from "../../utils/AppError.js";
import { HTTP_STATUS } from "../../config/constants.js";
import { publicVisibility } from "../content/lifecycle.js";
import { publicVisibility as eventVisibility } from "../events/event.state.js";
import { publicAlbumWhere } from "../gallery/gallery.common.js";
import { pageMeta } from "../content/common.js";
import * as auditService from "../audit.service.js";

// Interactions sociales (docs/SOCIAL.md) : « j'aime » et commentaires des membres connectés, partages comptés pour tous.
// Une cible est une publication visible sur le site ; sinon 404, comme si elle n'existait pas.
export const TARGET_TYPES = Object.freeze(["NEWS", "SERMON", "DAILY_MESSAGE", "EVENT", "ALBUM", "PHOTO"]);
const ENTITY = "comments";

const visibleWhere = {
  NEWS: (now) => ({ model: "news", where: publicVisibility(now) }),
  SERMON: (now) => ({ model: "sermon", where: publicVisibility(now) }),
  DAILY_MESSAGE: (now) => ({ model: "dailyMessage", where: publicVisibility(now) }),
  EVENT: (now) => ({ model: "event", where: eventVisibility(now) }),
  ALBUM: () => ({ model: "galleryAlbum", where: publicAlbumWhere }),
  PHOTO: () => ({ model: "galleryItem", where: { album: publicAlbumWhere } }),
};

const notFound = () => new AppError("Cette publication n'existe plus ou a été retirée", HTTP_STATUS.NOT_FOUND);
const key = (type, id) => `${type}:${id}`;

export async function assertTarget(type, id) {
  const { model, where } = visibleWhere[type](new Date());
  const found = await prisma[model].count({ where: { id, deletedAt: null, ...where } });
  if (!found) throw notFound();
}

// Auteur affiché : prénom et initiale du nom (jamais l'email ni le téléphone) ; badge « membre de l'église ».
const author = (m) => ({ name: `${m.firstName} ${m.lastName.charAt(0).toUpperCase()}.`, initials: `${m.firstName[0] ?? ""}${m.lastName[0] ?? ""}`.toUpperCase(), churchMember: m.membership === "MEMBER" });
const commentDto = (c, memberId) => ({ id: c.id, body: c.body, createdAt: c.createdAt, author: author(c.member), mine: c.memberId === memberId });
const AUTHOR_SELECT = { select: { firstName: true, lastName: true, membership: true } };

// Compteurs de plusieurs cibles en trois requêtes groupées ; liked : ce que le membre connecté aime déjà.
export async function summary(targets, memberId = null) {
  const out = Object.fromEntries(targets.map((t) => [key(t.type, t.id), { likes: 0, comments: 0, shares: 0, liked: false }]));
  if (!targets.length) return out;
  const or = targets.map((t) => ({ targetType: t.type, targetId: t.id }));
  const [likes, comments, shares, mine] = await Promise.all([
    prisma.reaction.groupBy({ by: ["targetType", "targetId"], where: { OR: or }, _count: { _all: true } }),
    prisma.comment.groupBy({ by: ["targetType", "targetId"], where: { OR: or, status: "VISIBLE" }, _count: { _all: true } }),
    prisma.shareCount.findMany({ where: { OR: or } }),
    memberId ? prisma.reaction.findMany({ where: { memberId, OR: or }, select: { targetType: true, targetId: true } }) : [],
  ]);
  for (const r of likes) out[key(r.targetType, r.targetId)].likes = r._count._all;
  for (const r of comments) out[key(r.targetType, r.targetId)].comments = r._count._all;
  for (const r of shares) out[key(r.targetType, r.targetId)].shares = r.count;
  for (const r of mine) out[key(r.targetType, r.targetId)].liked = true;
  return out;
}

const one = async (type, id, memberId) => (await summary([{ type, id }], memberId))[key(type, id)];

// « J'aime » idempotent : aimer deux fois ne compte qu'une fois ; retirer un « j'aime » absent ne fait rien.
export async function like(type, id, memberId) {
  await assertTarget(type, id);
  await prisma.reaction.upsert({
    where: { memberId_targetType_targetId: { memberId, targetType: type, targetId: id } },
    create: { memberId, targetType: type, targetId: id },
    update: {},
  });
  return one(type, id, memberId);
}

export async function unlike(type, id, memberId) {
  await prisma.reaction.deleteMany({ where: { memberId, targetType: type, targetId: id } });
  return one(type, id, memberId);
}

export async function share(type, id) {
  await assertTarget(type, id);
  await prisma.shareCount.upsert({
    where: { targetType_targetId: { targetType: type, targetId: id } },
    create: { targetType: type, targetId: id, count: 1 },
    update: { count: { increment: 1 } },
  });
  return one(type, id, null);
}

// Commentaires visibles, du plus ancien au plus récent (lecture d'une conversation), par pages.
export async function comments(type, id, { page, limit }, memberId = null) {
  await assertTarget(type, id);
  const where = { targetType: type, targetId: id, status: "VISIBLE" };
  const [total, rows] = await Promise.all([
    prisma.comment.count({ where }),
    prisma.comment.findMany({ where, include: { member: AUTHOR_SELECT }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip: (page - 1) * limit, take: limit }),
  ]);
  return { items: rows.map((c) => commentDto(c, memberId)), meta: pageMeta(page, limit, total) };
}

export async function addComment(type, id, memberId, body) {
  await assertTarget(type, id);
  const c = await prisma.comment.create({ data: { memberId, targetType: type, targetId: id, body }, include: { member: AUTHOR_SELECT } });
  return commentDto(c, memberId);
}

// Le membre supprime son propre commentaire (effacé) ; celui d'un autre : 404, comme s'il n'existait pas.
export async function deleteOwnComment(commentId, memberId) {
  const { count } = await prisma.comment.deleteMany({ where: { id: commentId, memberId } });
  if (!count) throw new AppError("Commentaire introuvable", HTTP_STATUS.NOT_FOUND);
}

// ---------------------------------------------------------------------------
// Modération (Super Admin)
// ---------------------------------------------------------------------------
// Titre (français d'abord) et adresse sur le site de chaque cible, pour la liste de modération.
const TITLES = {
  NEWS: { model: "news", path: "news" },
  SERMON: { model: "sermon", path: "sermons" },
  DAILY_MESSAGE: { model: "dailyMessage", path: "messages" },
  EVENT: { model: "event", path: "events" },
  ALBUM: { model: "galleryAlbum", path: "gallery" },
};
const pick = (translations = []) => translations.find((t) => t.language === "fr") ?? translations[0] ?? null;

async function describe(rows) {
  const ids = (type) => [...new Set(rows.filter((r) => r.targetType === type).map((r) => r.targetId))];
  const out = {};
  for (const [type, { model, path }] of Object.entries(TITLES)) {
    const list = ids(type);
    if (!list.length) continue;
    const found = await prismaRaw[model].findMany({ where: { id: { in: list } }, select: type === "DAILY_MESSAGE"
      ? { id: true, date: true, translations: { select: { language: true, title: true } } }
      : { id: true, translations: { select: { language: true, title: true, slug: true } } } });
    for (const f of found) {
      const tr = pick(f.translations);
      const ref = type === "DAILY_MESSAGE" ? f.date?.toISOString().slice(0, 10) : tr?.slug;
      out[key(type, f.id)] = { title: tr?.title ?? null, path: ref ? `/${path}/${ref}` : null };
    }
  }
  const photos = ids("PHOTO");
  if (photos.length) {
    const items = await prismaRaw.galleryItem.findMany({ where: { id: { in: photos } }, select: { id: true, album: { select: { translations: { select: { language: true, title: true, slug: true } } } } } });
    for (const i of items) {
      const tr = pick(i.album.translations);
      out[key("PHOTO", i.id)] = { title: tr?.title ?? null, path: tr?.slug ? `/gallery/${tr.slug}` : null };
    }
  }
  return out;
}

export async function listForModeration({ page, limit, status, q }) {
  const where = { ...(status && { status }), ...(q && { body: { contains: q, mode: "insensitive" } }) };
  const [total, rows] = await Promise.all([
    prisma.comment.count({ where }),
    prisma.comment.findMany({ where, include: { member: { select: { id: true, firstName: true, lastName: true, email: true, membership: true } } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * limit, take: limit }),
  ]);
  const targets = await describe(rows);
  return {
    items: rows.map((c) => ({
      id: c.id, body: c.body, status: c.status, createdAt: c.createdAt, targetType: c.targetType, targetId: c.targetId,
      target: targets[key(c.targetType, c.targetId)] ?? null,
      member: { id: c.member.id, firstName: c.member.firstName, lastName: c.member.lastName, email: c.member.email, membership: c.member.membership },
    })),
    meta: pageMeta(page, limit, total),
  };
}

export async function moderate(id, status, req) {
  const current = await prisma.comment.findUnique({ where: { id } });
  if (!current) throw new AppError("Commentaire introuvable", HTTP_STATUS.NOT_FOUND);
  if (current.status === status) return { id, status };
  await prisma.comment.update({ where: { id }, data: { status } });
  await auditService.record({ action: "STATUS_CHANGE", entity: ENTITY, entityId: id, changes: { status: [current.status, status], memberId: current.memberId }, req });
  return { id, status };
}

export async function removeComment(id, req) {
  const current = await prisma.comment.findUnique({ where: { id } });
  if (!current) throw new AppError("Commentaire introuvable", HTTP_STATUS.NOT_FOUND);
  await prisma.comment.delete({ where: { id } });
  await auditService.record({ action: "DELETE", entity: ENTITY, entityId: id, changes: { memberId: current.memberId, targetType: current.targetType, targetId: current.targetId }, req });
}

export async function moderationCounts() {
  const [visible, hidden, today] = await Promise.all([
    prisma.comment.count({ where: { status: "VISIBLE" } }),
    prisma.comment.count({ where: { status: "HIDDEN" } }),
    prisma.comment.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }),
  ]);
  return { visible, hidden, last24h: today };
}
