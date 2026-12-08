import AppError from "../utils/AppError.js";
import { verifyToken } from "../utils/jwt.js";
import { findForAccess, members, MEMBER_TOKEN_TYPE } from "../services/session.service.js";
import { effectivePermissions } from "../utils/permissions.js";
import { HTTP_STATUS } from "../config/constants.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vérifie le jeton d'accès (en-tête Bearer) puis RELIT en base sa session et l'administrateur (une seule requête) :
// une session fermée (déconnexion, mot de passe changé, compte désactivé…) ou un compte désactivé, supprimé ou rétrogradé
// perd son accès immédiatement, sans attendre l'expiration du jeton. Rôle et permissions sont ceux de la base, jamais
// ceux d'un jeton. Place { id, role, permissions, sessionId } dans req.user. Voir docs/AUTH.md.
export const authenticate = async (req, res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) return next(new AppError("Authentification requise", HTTP_STATUS.UNAUTHORIZED));

  const payload = verifyToken(token); // les erreurs JWT sont traduites par errorHandler
  // Un jeton de membre du site (typ « member ») n'ouvre jamais l'administration.
  if (typeof payload.sid !== "string" || !UUID.test(payload.sid) || payload.typ !== undefined) {
    return next(new AppError("Token invalide ou expiré", HTTP_STATUS.UNAUTHORIZED));
  }

  const session = await findForAccess(payload.sid);
  if (!session || session.adminId !== payload.id || session.revokedAt || session.expiresAt <= new Date()) {
    return next(new AppError("Session expirée ou fermée", HTTP_STATUS.UNAUTHORIZED));
  }
  const { admin } = session;
  if (!admin.isActive || admin.deletedAt) {
    return next(new AppError("Compte introuvable ou désactivé", HTTP_STATUS.UNAUTHORIZED));
  }

  req.user = { id: admin.id, role: admin.role, permissions: effectivePermissions(admin), sessionId: payload.sid };
  return next();
};

// Restreint l'accès à certains rôles : authorize(ROLES.SUPER_ADMIN)
export const authorize =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : next(new AppError("Accès refusé", HTTP_STATUS.FORBIDDEN));

const missing = (permission) =>
  new AppError(`Permission requise : ${permission}`, HTTP_STATUS.FORBIDDEN, [{ field: "permission", message: permission }]);

// Exige une permission de module (le Super Admin les a toutes) : requirePermission(PERMISSIONS.NEWS)
export const requirePermission = (permission) => (req, res, next) =>
  req.user?.permissions?.includes(permission) ? next() : next(missing(permission));

// Exige au moins une permission de module (ex. stockage, partagé par tous les modules)
export const requireAnyPermission = (req, res, next) =>
  req.user?.permissions?.length ? next() : next(new AppError("Aucune permission de module", HTTP_STATUS.FORBIDDEN));

// Membres du site (docs/MEMBERS.md) : même vérification, sur les sessions des membres et pour un jeton typ « member » seulement.
// Place { id, sessionId } dans req.member (jamais req.user, réservé aux administrateurs et au journal d'audit).
const readMemberToken = async (req) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const payload = verifyToken(token);
  if (payload.typ !== MEMBER_TOKEN_TYPE || typeof payload.sid !== "string" || !UUID.test(payload.sid)) {
    throw new AppError("Token invalide ou expiré", HTTP_STATUS.UNAUTHORIZED);
  }
  const session = await members.findForAccess(payload.sid, { id: true, isActive: true });
  if (!session || session.memberId !== payload.id || session.revokedAt || session.expiresAt <= new Date() || !session.member.isActive) {
    throw new AppError("Session expirée ou fermée", HTTP_STATUS.UNAUTHORIZED);
  }
  return { id: session.member.id, sessionId: payload.sid };
};

export const authenticateMember = async (req, res, next) => {
  const member = await readMemberToken(req);
  if (!member) return next(new AppError("Connexion requise", HTTP_STATUS.UNAUTHORIZED));
  req.member = member;
  return next();
};

// Lecture publique enrichie pour un membre connecté (ex. « j'aime » déjà donné) : sans en-tête, la requête passe en visiteur ;
// avec un jeton, il doit être valide (401 sinon : le site rafraîchit sa session et rejoue).
export const optionalMember = async (req, res, next) => {
  const member = await readMemberToken(req);
  if (member) req.member = member;
  return next();
};
