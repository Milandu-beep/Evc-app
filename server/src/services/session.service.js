import { createHash, randomBytes } from "node:crypto";
import prisma from "../config/prisma.js";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import { signToken } from "../utils/jwt.js";
import { HTTP_STATUS } from "../config/constants.js";
import * as auditService from "./audit.service.js";

// Sessions des administrateurs : jeton d'accès court + jeton de rafraîchissement à rotation (voir docs/AUTH.md).
// Seule l'empreinte SHA-256 d'un jeton de rafraîchissement est conservée en base.

const DAY_MS = 24 * 60 * 60 * 1000;
const PURGE_AFTER_DAYS = 30; // sessions expirées ou fermées depuis plus longtemps : supprimées à la connexion suivante

const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const newRefreshToken = () => randomBytes(64).toString("base64url");
const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);
const minDate = (a, b) => (a < b ? a : b);

// Réponse unique, sans détail, pour tout échec de rafraîchissement : n'aide pas un attaquant à trier ses jetons.
const sessionExpired = () => new AppError("Session expirée, reconnectez-vous", HTTP_STATUS.UNAUTHORIZED);

const clientInfo = (req) => ({
  userAgent: req?.headers?.["user-agent"]?.slice(0, 255) ?? null,
  ipAddress: req?.ip ?? null,
});

// Crée un jeton de rafraîchissement pour une session (jamais au-delà de la limite absolue de la session).
async function createRefreshToken(tx, session, now) {
  const refreshToken = newRefreshToken();
  const expiresAt = minDate(addDays(now, env.jwt.refreshTtlDays), session.expiresAt);
  await tx.refreshToken.create({ data: { sessionId: session.id, tokenHash: hashToken(refreshToken), expiresAt } });
  return { refreshToken, refreshExpiresAt: expiresAt };
}

// Jeton d'accès : { id, sid } uniquement ; rôle et permissions sont relus en base à chaque requête.
export const issueAccessToken = (adminId, sessionId) => ({
  token: signToken({ id: adminId, sid: sessionId }),
  tokenType: "Bearer",
  expiresIn: env.jwt.expiresIn,
});

// Ouvre une session à la connexion. Purge au passage les vieilles sessions de ce compte.
export async function open(adminId, req) {
  const now = new Date();
  const purgeBefore = addDays(now, -PURGE_AFTER_DAYS);
  return prisma.$transaction(async (tx) => {
    await tx.adminSession.deleteMany({
      where: { adminId, OR: [{ expiresAt: { lt: purgeBefore } }, { revokedAt: { lt: purgeBefore } }] },
    });
    const session = await tx.adminSession.create({
      data: { adminId, expiresAt: addDays(now, env.jwt.sessionMaxDays), ...clientInfo(req) },
    });
    const refresh = await createRefreshToken(tx, session, now);
    return { sessionId: session.id, ...issueAccessToken(adminId, session.id), ...refresh };
  });
}

// Ferme une session (sans effet si elle l'est déjà). Retourne true si elle vient d'être fermée.
export async function revoke(sessionId, reason, where = {}) {
  const { count } = await prisma.adminSession.updateMany({
    where: { id: sessionId, revokedAt: null, ...where },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return count > 0;
}

// Ferme toutes les sessions ouvertes d'un compte, sauf éventuellement une. Retourne le nombre fermé.
export async function revokeAll(adminId, reason, { exceptSessionId = null } = {}) {
  const { count } = await prisma.adminSession.updateMany({
    where: { adminId, revokedAt: null, ...(exceptSessionId && { id: { not: exceptSessionId } }) },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return count;
}

// Réutilisation d'un jeton déjà consommé : vol probable, la session entière est fermée et l'événement tracé.
async function handleReuse(session, req) {
  const closed = await revoke(session.id, "REUSE_DETECTED");
  await auditService.record({
    action: "TOKEN_REUSE",
    entity: "admin_sessions",
    entityId: session.id,
    adminId: session.adminId,
    changes: { sessionClosed: closed },
    req,
  });
}

// Rotation : consomme le jeton présenté et en émet un nouveau dans la même session.
export async function rotate(refreshToken, req) {
  const now = new Date();
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    include: { session: { include: { admin: { select: { isActive: true, deletedAt: true } } } } },
  });
  if (!row) throw sessionExpired();
  const { session } = row;

  if (row.usedAt) {
    await handleReuse(session, req);
    throw sessionExpired();
  }
  const usable =
    row.expiresAt > now && !session.revokedAt && session.expiresAt > now && session.admin.isActive && !session.admin.deletedAt;
  if (!usable) throw sessionExpired();

  const result = await prisma.$transaction(async (tx) => {
    // Consommation atomique : deux rafraîchissements simultanés avec le même jeton -> un seul réussit.
    const { count } = await tx.refreshToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
    if (count === 0) return null;
    await tx.adminSession.update({ where: { id: session.id }, data: { lastUsedAt: now } });
    return createRefreshToken(tx, session, now);
  });
  if (!result) {
    await handleReuse(session, req);
    throw sessionExpired();
  }
  return { adminId: session.adminId, sessionId: session.id, ...issueAccessToken(session.adminId, session.id), ...result };
}

// Déconnexion par le jeton de rafraîchissement : silencieuse si le jeton est inconnu ou la session déjà fermée.
export async function logout(refreshToken, req) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, select: { session: { select: { id: true, adminId: true } } } });
  if (!row) return;
  if (await revoke(row.session.id, "LOGOUT")) {
    await auditService.record({ action: "LOGOUT", entity: "admin_sessions", entityId: row.session.id, adminId: row.session.adminId, req });
  }
}

// Sessions ouvertes d'un compte : non fermées, non expirées, avec un jeton de rafraîchissement encore utilisable.
export async function listOpen(adminId, currentSessionId) {
  const now = new Date();
  const sessions = await prisma.adminSession.findMany({
    where: { adminId, revokedAt: null, expiresAt: { gt: now }, refreshTokens: { some: { usedAt: null, expiresAt: { gt: now } } } },
    select: { id: true, createdAt: true, lastUsedAt: true, expiresAt: true, userAgent: true, ipAddress: true },
    orderBy: { lastUsedAt: "desc" },
  });
  return sessions.map((s) => ({ ...s, current: s.id === currentSessionId }));
}

export const countOpen = (adminId) => {
  const now = new Date();
  return prisma.adminSession.count({
    where: { adminId, revokedAt: null, expiresAt: { gt: now }, refreshTokens: { some: { usedAt: null, expiresAt: { gt: now } } } },
  });
};

// Session courante d'une requête authentifiée (utilisée par le middleware authenticate).
export const findForAccess = (sessionId) =>
  prisma.adminSession.findUnique({
    where: { id: sessionId },
    select: {
      adminId: true,
      revokedAt: true,
      expiresAt: true,
      admin: { select: { id: true, role: true, permissions: true, isActive: true, deletedAt: true } },
    },
  });
