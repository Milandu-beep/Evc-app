import * as authService from "../services/auth.service.js";
import * as sessionService from "../services/session.service.js";
import * as auditService from "../services/audit.service.js";
import { sendSuccess } from "../utils/response.js";

// Les réponses contenant des jetons ne doivent jamais être mises en cache.
const noStore = (res) => res.set("Cache-Control", "no-store");

export const login = async (req, res) => {
  noStore(res);
  const { email, password } = req.body;
  const result = await authService.login(email, password, req);
  await auditService.record({
    action: "LOGIN",
    entity: "admins",
    entityId: result.admin.id,
    adminId: result.admin.id,
    req,
  });
  sendSuccess(res, result, "Connexion réussie");
};

export const refresh = async (req, res) => {
  noStore(res);
  sendSuccess(res, await authService.refresh(req.body.refreshToken, req), "Session prolongée");
};

export const logout = async (req, res) => {
  await sessionService.logout(req.body.refreshToken, req);
  sendSuccess(res, null, "Déconnexion réussie");
};

export const logoutAll = async (req, res) => sendSuccess(res, await authService.logoutAll(req.user, req), "Toutes les sessions sont fermées");

export const me = async (req, res) => {
  const admin = await authService.getProfile(req.user.id);
  sendSuccess(res, admin);
};

export const sessions = async (req, res) => {
  noStore(res);
  sendSuccess(res, await sessionService.listOpen(req.user.id, req.user.sessionId));
};

export const revokeSession = async (req, res) => {
  await authService.revokeOwnSession(req.user, req.params.id, req);
  sendSuccess(res, null, "Session fermée");
};

export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  sendSuccess(res, await authService.changePassword(req.user, currentPassword, newPassword, req), "Mot de passe modifié");
};
