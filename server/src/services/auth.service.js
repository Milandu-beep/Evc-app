import prisma from "../config/prisma.js";
import AppError from "../utils/AppError.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import { effectivePermissions } from "../utils/permissions.js";
import { HTTP_STATUS } from "../config/constants.js";
import * as sessionService from "./session.service.js";
import * as auditService from "./audit.service.js";
import { coverDto } from "./content/dto.js";
import { assertProfilePhoto } from "./admins/profile.js";

// Hash factice : on compare toujours un mot de passe, même si l'email n'existe pas,
// pour ne pas révéler par le temps de réponse quels emails sont valides.
const DUMMY_HASH = "$2b$12$2L4ZcSpvlPridB6JR3SxZOw60FLTpeTkL9rAIcBVgevNS1xJSyaZi";

// Profil public : jamais le mot de passe ; permissions effectives (toutes pour un Super Admin) ; photo en URL calculées.
// Les requêtes qui renvoient un profil incluent la photo (ADMIN_INCLUDE).
export const ADMIN_INCLUDE = Object.freeze({ photo: true });
// eslint-disable-next-line no-unused-vars
export const toPublic = ({ password, deletedAt, sessions, photoId, photo, ...admin }) => ({
  ...admin,
  photo: coverDto(photo),
  permissions: effectivePermissions(admin),
});

// Connexion : ouvre une session (jeton d'accès + jeton de rafraîchissement). Voir docs/AUTH.md §2.
export async function login(email, plainPassword, req) {
  const admin = await prisma.admin.findUnique({ where: { email }, include: ADMIN_INCLUDE });

  const valid = await comparePassword(plainPassword, admin?.password ?? DUMMY_HASH);
  if (!admin || !valid || !admin.isActive) {
    throw new AppError("Email ou mot de passe incorrect", HTTP_STATUS.UNAUTHORIZED);
  }

  const session = await sessionService.open(admin.id, req);
  return { ...session, admin: toPublic(admin) };
}

// Rafraîchissement : rotation du jeton, profil relu (rôle et permissions à jour).
export async function refresh(refreshToken, req) {
  const session = await sessionService.rotate(refreshToken, req);
  const admin = await prisma.admin.findUnique({ where: { id: session.adminId }, include: ADMIN_INCLUDE });
  // eslint-disable-next-line no-unused-vars
  const { adminId, ...tokens } = session;
  return { ...tokens, admin: toPublic(admin) };
}

export async function getProfile(id) {
  const admin = await prisma.admin.findUnique({ where: { id }, include: ADMIN_INCLUDE });
  if (!admin || !admin.isActive) {
    throw new AppError("Compte introuvable ou désactivé", HTTP_STATUS.UNAUTHORIZED);
  }
  return toPublic(admin);
}

// Modification de son propre profil (tous les rôles) : nom, prénom, téléphone, photo, email.
// Changer d'email (identifiant de connexion) exige le mot de passe actuel. Rôle et permissions : jamais ici.
export async function updateProfile(user, input, req) {
  const current = await prisma.admin.findUnique({ where: { id: user.id } });
  if (!current || !current.isActive) throw new AppError("Compte introuvable ou désactivé", HTTP_STATUS.UNAUTHORIZED);

  const data = {};
  for (const key of ["firstName", "lastName", "phone", "photoId"]) {
    if (key in input && input[key] !== current[key]) data[key] = input[key];
  }
  if ("photoId" in data) await assertProfilePhoto(data.photoId);

  if ("email" in input && input.email !== current.email) {
    if (!input.currentPassword || !(await comparePassword(input.currentPassword, current.password))) {
      throw new AppError("Mot de passe actuel incorrect", HTTP_STATUS.FORBIDDEN);
    }
    const taken = await prisma.admin.findUnique({ where: { email: input.email }, select: { id: true } });
    if (taken) throw new AppError("Cet email est déjà utilisé", HTTP_STATUS.CONFLICT, [{ field: "email", message: "Cet email est déjà utilisé" }]);
    data.email = input.email;
  }

  if (Object.keys(data).length) {
    await prisma.admin.update({ where: { id: user.id }, data });
    await auditService.record({ action: "UPDATE", entity: "admins", entityId: user.id, changes: { by: "self", fields: Object.keys(data) }, req });
  }
  return getProfile(user.id);
}

// Changement de son mot de passe : les AUTRES sessions sont fermées, la session courante reste ouverte.
export async function changePassword(user, currentPassword, newPassword, req) {
  const admin = await prisma.admin.findUnique({ where: { id: user.id }, select: { password: true } });
  if (!admin || !(await comparePassword(currentPassword, admin.password))) {
    throw new AppError("Mot de passe actuel incorrect", HTTP_STATUS.FORBIDDEN);
  }
  if (await comparePassword(newPassword, admin.password)) {
    throw new AppError("Données invalides", HTTP_STATUS.UNPROCESSABLE, [
      { field: "newPassword", message: "Le nouveau mot de passe doit être différent de l'actuel" },
    ]);
  }
  await prisma.admin.update({ where: { id: user.id }, data: { password: await hashPassword(newPassword) } });
  const revoked = await sessionService.revokeAll(user.id, "PASSWORD_CHANGED", { exceptSessionId: user.sessionId });
  await auditService.record({ action: "PASSWORD_CHANGE", entity: "admins", entityId: user.id, changes: { by: "self", sessionsClosed: revoked }, req });
  return { sessionsClosed: revoked };
}

export async function logoutAll(user, req) {
  const revoked = await sessionService.revokeAll(user.id, "LOGOUT_ALL");
  await auditService.record({ action: "LOGOUT", entity: "admin_sessions", changes: { all: true, sessionsClosed: revoked }, req });
  return { revoked };
}

export async function revokeOwnSession(user, sessionId, req) {
  const closed = await sessionService.revoke(sessionId, "REVOKED", { adminId: user.id, expiresAt: { gt: new Date() } });
  if (!closed) throw new AppError("Session introuvable", HTTP_STATUS.NOT_FOUND);
  await auditService.record({ action: "SESSION_REVOKE", entity: "admin_sessions", entityId: sessionId, req });
}
