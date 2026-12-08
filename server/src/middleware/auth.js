import AppError from "../utils/AppError.js";
import { verifyToken } from "../utils/jwt.js";
import { findForAccess } from "../services/session.service.js";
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
  if (typeof payload.sid !== "string" || !UUID.test(payload.sid)) {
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
