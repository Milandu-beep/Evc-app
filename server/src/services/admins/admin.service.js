import prisma, { prismaRaw } from "../../config/prisma.js";
import { HTTP_STATUS, ROLES } from "../../config/constants.js";
import AppError from "../../utils/AppError.js";
import { hashPassword } from "../../utils/password.js";
import * as auditService from "../audit.service.js";
import * as sessionService from "../session.service.js";
import { ADMIN_INCLUDE, toPublic } from "../auth.service.js";
import { assertProfilePhoto } from "./profile.js";
import { pageMeta } from "../content/common.js";

// Gestion des administrateurs par le Super Admin (voir docs/AUTH.md §4).
const ENTITY = "admins";

const conflict = (message) => new AppError(message, HTTP_STATUS.CONFLICT);
const notFound = () => new AppError("Administrateur introuvable", HTTP_STATUS.NOT_FOUND);
const sameList = (a = [], b = []) => a.length === b.length && a.every((x) => b.includes(x));

// Le dernier Super Admin actif ne peut être ni rétrogradé, ni désactivé, ni supprimé. Vérifié dans la transaction
// de la modification : deux Super Admins qui se rétrogradent l'un l'autre en même temps ne peuvent pas tous deux réussir.
async function assertAnotherSuperAdmin(tx, excludeId) {
  await tx.$queryRaw`SELECT id FROM admins WHERE role = 'SUPER_ADMIN' FOR UPDATE`;
  const others = await tx.admin.count({ where: { role: ROLES.SUPER_ADMIN, isActive: true, deletedAt: null, NOT: { id: excludeId } } });
  if (others === 0) throw conflict("Impossible : c'est le dernier Super Admin actif");
}

const losesSuperAdmin = (admin, next) =>
  admin.role === ROLES.SUPER_ADMIN && admin.isActive && (next.role === ROLES.ADMIN || next.isActive === false || next.deleted);

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------
export async function list({ page, limit, q, role, active, deleted }) {
  const and = [];
  if (role) and.push({ role });
  if (active !== undefined) and.push({ isActive: active });
  if (q) {
    and.push({ OR: ["email", "firstName", "lastName"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) });
  }
  const where = { deletedAt: deleted ? { not: null } : null, ...(and.length && { AND: and }) };
  const [total, rows] = await Promise.all([
    prismaRaw.admin.count({ where }),
    prismaRaw.admin.findMany({ where, include: ADMIN_INCLUDE, orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }], skip: (page - 1) * limit, take: limit }),
  ]);
  return { items: rows.map((a) => ({ ...toPublic(a), deletedAt: a.deletedAt })), meta: pageMeta(page, limit, total) };
}

export async function getById(id) {
  const admin = await prismaRaw.admin.findUnique({ where: { id }, include: ADMIN_INCLUDE });
  if (!admin) throw notFound();
  return { ...toPublic(admin), deletedAt: admin.deletedAt, openSessions: await sessionService.countOpen(id) };
}

// ---------------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------------
export async function create({ email, firstName, lastName, password, phone = null, photoId = null, role = ROLES.ADMIN, permissions }, req) {
  // Email unique dans toute la table, comptes supprimés compris (les restaurer plutôt que les recréer).
  if (await prismaRaw.admin.findUnique({ where: { email }, select: { id: true } })) {
    throw new AppError("Email déjà utilisé (y compris par un compte supprimé)", HTTP_STATUS.CONFLICT, [{ field: "email", message: "Déjà utilisé" }]);
  }
  await assertProfilePhoto(photoId);
  let admin;
  try {
    admin = await prismaRaw.admin.create({
      data: { email, firstName, lastName, phone, photoId, role, password: await hashPassword(password), ...(permissions && { permissions }) },
    });
  } catch (err) {
    if (err.code === "P2002") throw conflict("Email déjà utilisé (y compris par un compte supprimé)");
    throw err;
  }
  await auditService.record({ action: "CREATE", entity: ENTITY, entityId: admin.id, changes: { role, permissions: admin.permissions }, req });
  return getById(admin.id);
}

// ---------------------------------------------------------------------------
// Modification
// ---------------------------------------------------------------------------
export async function update(id, input, req) {
  const self = id === req.user.id;
  if (self && input.role !== undefined && input.role !== req.user.role) throw conflict("Impossible de changer son propre rôle");
  if (self && input.isActive === false) throw conflict("Impossible de désactiver son propre compte");

  const changes = await prisma.$transaction(async (tx) => {
    const admin = await tx.admin.findUnique({ where: { id } });
    if (!admin) throw notFound();
    if (losesSuperAdmin(admin, input)) await assertAnotherSuperAdmin(tx, id);

    const data = {};
    const diff = {};
    for (const field of ["firstName", "lastName", "phone", "photoId"]) {
      if (input[field] !== undefined && input[field] !== admin[field]) { data[field] = input[field]; diff[field] = true; }
    }
    if ("photoId" in data) await assertProfilePhoto(data.photoId);
    if (input.email !== undefined && input.email !== admin.email) {
      if (await tx.admin.findUnique({ where: { email: input.email }, select: { id: true } })) {
        throw new AppError("Email déjà utilisé (y compris par un compte supprimé)", HTTP_STATUS.CONFLICT, [{ field: "email", message: "Déjà utilisé" }]);
      }
      data.email = input.email;
      diff.email = { from: admin.email, to: input.email };
    }
    for (const field of ["role", "isActive"]) {
      if (input[field] !== undefined && input[field] !== admin[field]) { data[field] = input[field]; diff[field] = { from: admin[field], to: input[field] }; }
    }
    if (input.permissions !== undefined && !sameList(input.permissions, admin.permissions)) {
      data.permissions = input.permissions;
      diff.permissions = { from: admin.permissions, to: input.permissions };
    }
    if (Object.keys(data).length) await tx.admin.update({ where: { id }, data });
    return diff;
  });

  if (changes.isActive?.to === false) changes.sessionsClosed = await sessionService.revokeAll(id, "ACCOUNT_DISABLED");
  if (Object.keys(changes).length) await auditService.record({ action: "UPDATE", entity: ENTITY, entityId: id, changes, req });
  return getById(id);
}

// Nouveau mot de passe défini par le Super Admin : toutes les sessions du compte sont fermées.
export async function setPassword(id, password, req) {
  const admin = await prisma.admin.findUnique({ where: { id }, select: { id: true } });
  if (!admin) throw notFound();
  await prisma.admin.update({ where: { id }, data: { password: await hashPassword(password) } });
  const sessionsClosed = await sessionService.revokeAll(id, "PASSWORD_CHANGED", id === req.user.id ? { exceptSessionId: req.user.sessionId } : {});
  await auditService.record({ action: "PASSWORD_CHANGE", entity: ENTITY, entityId: id, changes: { by: id === req.user.id ? "self" : "superAdmin", sessionsClosed }, req });
  return { sessionsClosed };
}

export async function revokeSessions(id, req) {
  const admin = await prismaRaw.admin.findUnique({ where: { id }, select: { id: true } });
  if (!admin) throw notFound();
  const sessionsClosed = await sessionService.revokeAll(id, "REVOKED");
  await auditService.record({ action: "SESSION_REVOKE", entity: ENTITY, entityId: id, changes: { sessionsClosed }, req });
  return { sessionsClosed };
}

// ---------------------------------------------------------------------------
// Suppression logique et restauration
// ---------------------------------------------------------------------------
export async function remove(id, req) {
  if (id === req.user.id) throw conflict("Impossible de supprimer son propre compte");
  await prisma.$transaction(async (tx) => {
    const admin = await tx.admin.findUnique({ where: { id } });
    if (!admin) throw notFound();
    if (losesSuperAdmin(admin, { deleted: true })) await assertAnotherSuperAdmin(tx, id);
    await tx.admin.update({ where: { id }, data: { deletedAt: new Date() } });
  });
  const sessionsClosed = await sessionService.revokeAll(id, "ACCOUNT_DELETED");
  await auditService.record({ action: "DELETE", entity: ENTITY, entityId: id, changes: { sessionsClosed }, req });
}

// Restauré DÉSACTIVÉ : le Super Admin le réactive explicitement après vérification.
export async function restore(id, req) {
  const admin = await prismaRaw.admin.findUnique({ where: { id }, select: { deletedAt: true } });
  if (!admin) throw notFound();
  if (!admin.deletedAt) throw conflict("Ce compte n'est pas supprimé");
  await prismaRaw.admin.update({ where: { id }, data: { deletedAt: null, isActive: false } });
  await auditService.record({ action: "RESTORE", entity: ENTITY, entityId: id, req });
  return getById(id);
}
