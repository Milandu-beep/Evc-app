import { createHash, randomBytes } from "node:crypto";
import prisma from "../config/prisma.js";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import { signToken } from "../utils/jwt.js";
import { HTTP_STATUS } from "../config/constants.js";
import * as auditService from "./audit.service.js";

// Sessions : jeton d'accès court + jeton de rafraîchissement à rotation (voir docs/AUTH.md). Un même mécanisme sert aux
// administrateurs (tables admin_sessions / refresh_tokens) et aux membres du site (member_sessions / member_refresh_tokens,
// docs/MEMBERS.md) : createSessionStore() reçoit les tables à utiliser. Seule l'empreinte SHA-256 d'un jeton de
// rafraîchissement est conservée en base.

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

// sessions / tokens : délégués Prisma ; ownerKey : colonne du propriétaire ("adminId") ; owner : relation ("admin") ;
// claims : revendications ajoutées au jeton d'accès (typ des membres) ; entity : table pour le journal d'audit ;
// state : champs du compte qui disent s'il peut encore se servir de sa session (isActive, deletedAt pour les administrateurs).
function createSessionStore({ sessions, tokens, ownerKey, owner, claims = {}, entity, state = { isActive: true } }) {
  async function createRefreshToken(tx, session, now) {
    const refreshToken = newRefreshToken();
    const expiresAt = minDate(addDays(now, env.jwt.refreshTtlDays), session.expiresAt);
    await tx[tokens].create({ data: { sessionId: session.id, tokenHash: hashToken(refreshToken), expiresAt } });
    return { refreshToken, refreshExpiresAt: expiresAt };
  }

  // Jeton d'accès : { id, sid } (+ typ pour un membre) ; rôle, permissions et état du compte sont relus en base.
  const issueAccessToken = (ownerId, sessionId) => ({
    token: signToken({ ...claims, id: ownerId, sid: sessionId }),
    tokenType: "Bearer",
    expiresIn: env.jwt.expiresIn,
  });

  // Ouvre une session à la connexion. Purge au passage les vieilles sessions de ce compte.
  async function open(ownerId, req) {
    const now = new Date();
    const purgeBefore = addDays(now, -PURGE_AFTER_DAYS);
    return prisma.$transaction(async (tx) => {
      await tx[sessions].deleteMany({
        where: { [ownerKey]: ownerId, OR: [{ expiresAt: { lt: purgeBefore } }, { revokedAt: { lt: purgeBefore } }] },
      });
      const session = await tx[sessions].create({
        data: { [ownerKey]: ownerId, expiresAt: addDays(now, env.jwt.sessionMaxDays), ...clientInfo(req) },
      });
      const refresh = await createRefreshToken(tx, session, now);
      return { sessionId: session.id, ...issueAccessToken(ownerId, session.id), ...refresh };
    });
  }

  // Ferme une session (sans effet si elle l'est déjà). Retourne true si elle vient d'être fermée.
  async function revoke(sessionId, reason, where = {}) {
    const { count } = await prisma[sessions].updateMany({
      where: { id: sessionId, revokedAt: null, ...where },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return count > 0;
  }

  // Ferme toutes les sessions ouvertes d'un compte, sauf éventuellement une. Retourne le nombre fermé.
  async function revokeAll(ownerId, reason, { exceptSessionId = null } = {}) {
    const { count } = await prisma[sessions].updateMany({
      where: { [ownerKey]: ownerId, revokedAt: null, ...(exceptSessionId && { id: { not: exceptSessionId } }) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return count;
  }

  // Réutilisation d'un jeton déjà consommé : vol probable, la session entière est fermée et l'événement tracé.
  async function handleReuse(session, req) {
    const closed = await revoke(session.id, "REUSE_DETECTED");
    await auditService.record({
      action: "TOKEN_REUSE",
      entity,
      entityId: session.id,
      adminId: ownerKey === "adminId" ? session.adminId : null,
      changes: { sessionClosed: closed, ...(ownerKey !== "adminId" && { [ownerKey]: session[ownerKey] }) },
      req,
    });
  }

  // Rotation : consomme le jeton présenté et en émet un nouveau dans la même session.
  async function rotate(refreshToken, req) {
    const now = new Date();
    const row = await prisma[tokens].findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { session: { include: { [owner]: { select: state } } } },
    });
    if (!row) throw sessionExpired();
    const { session } = row;

    if (row.usedAt) {
      await handleReuse(session, req);
      throw sessionExpired();
    }
    const account = session[owner];
    const usable = row.expiresAt > now && !session.revokedAt && session.expiresAt > now && account.isActive && !account.deletedAt;
    if (!usable) throw sessionExpired();

    const result = await prisma.$transaction(async (tx) => {
      // Consommation atomique : deux rafraîchissements simultanés avec le même jeton -> un seul réussit.
      const { count } = await tx[tokens].updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
      if (count === 0) return null;
      await tx[sessions].update({ where: { id: session.id }, data: { lastUsedAt: now } });
      return createRefreshToken(tx, session, now);
    });
    if (!result) {
      await handleReuse(session, req);
      throw sessionExpired();
    }
    const ownerId = session[ownerKey];
    return { [ownerKey]: ownerId, sessionId: session.id, ...issueAccessToken(ownerId, session.id), ...result };
  }

  // Déconnexion par le jeton de rafraîchissement : silencieuse si le jeton est inconnu ou la session déjà fermée.
  async function logout(refreshToken, req) {
    const row = await prisma[tokens].findUnique({ where: { tokenHash: hashToken(refreshToken) }, select: { session: { select: { id: true, [ownerKey]: true } } } });
    if (!row) return;
    if ((await revoke(row.session.id, "LOGOUT")) && ownerKey === "adminId") {
      await auditService.record({ action: "LOGOUT", entity, entityId: row.session.id, adminId: row.session.adminId, req });
    }
  }

  const openWhere = (ownerId, now) => ({
    [ownerKey]: ownerId, revokedAt: null, expiresAt: { gt: now }, refreshTokens: { some: { usedAt: null, expiresAt: { gt: now } } },
  });

  // Sessions ouvertes d'un compte : non fermées, non expirées, avec un jeton de rafraîchissement encore utilisable.
  async function listOpen(ownerId, currentSessionId) {
    const rows = await prisma[sessions].findMany({
      where: openWhere(ownerId, new Date()),
      select: { id: true, createdAt: true, lastUsedAt: true, expiresAt: true, userAgent: true, ipAddress: true },
      orderBy: { lastUsedAt: "desc" },
    });
    return rows.map((s) => ({ ...s, current: s.id === currentSessionId }));
  }

  const countOpen = (ownerId) => prisma[sessions].count({ where: openWhere(ownerId, new Date()) });

  // Session courante d'une requête authentifiée (middlewares authenticate / authenticateMember) ; ownerSelect : champs du compte.
  const findForAccess = (sessionId, ownerSelect) =>
    prisma[sessions].findUnique({
      where: { id: sessionId },
      select: { [ownerKey]: true, revokedAt: true, expiresAt: true, [owner]: { select: ownerSelect } },
    });

  return { issueAccessToken, open, revoke, revokeAll, rotate, logout, listOpen, countOpen, findForAccess };
}

// Administrateurs : API inchangée depuis le Sprint 11.
const admins = createSessionStore({
  sessions: "adminSession", tokens: "refreshToken", ownerKey: "adminId", owner: "admin", entity: "admin_sessions",
  state: { isActive: true, deletedAt: true },
});
export const { issueAccessToken, open, revoke, revokeAll, rotate, logout, listOpen, countOpen } = admins;
export const findForAccess = (sessionId) =>
  admins.findForAccess(sessionId, { id: true, role: true, permissions: true, isActive: true, deletedAt: true });

// Membres du site (docs/MEMBERS.md) : jeton d'accès marqué typ « member », refusé par l'authentification des administrateurs.
export const MEMBER_TOKEN_TYPE = "member";
export const members = createSessionStore({
  sessions: "memberSession", tokens: "memberRefreshToken", ownerKey: "memberId", owner: "member",
  claims: { typ: MEMBER_TOKEN_TYPE }, entity: "member_sessions",
});
