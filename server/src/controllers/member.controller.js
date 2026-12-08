import { matchedData } from "express-validator";
import * as memberService from "../services/members/member.service.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/response.js";

// Comptes des membres du site (docs/MEMBERS.md). includeOptionals : garde un téléphone envoyé à null (effacé).
const body = (req) => matchedData(req, { locations: ["body"], includeOptionals: true });
// Les réponses contenant des jetons ne doivent jamais être mises en cache.
const noStore = (res) => res.set("Cache-Control", "no-store");

export const register = async (req, res) => {
  noStore(res);
  sendCreated(res, await memberService.register(body(req), req), "Bienvenue dans la communauté Vie Céleste");
};
export const login = async (req, res) => {
  noStore(res);
  sendSuccess(res, await memberService.login(req.body.email, req.body.password, req), "Connexion réussie");
};
export const refresh = async (req, res) => {
  noStore(res);
  sendSuccess(res, await memberService.refresh(req.body.refreshToken, req), "Session prolongée");
};
export const logout = async (req, res) => {
  await memberService.logout(req.body.refreshToken, req);
  sendSuccess(res, null, "Déconnexion réussie");
};
export const me = async (req, res) => sendSuccess(res, await memberService.getProfile(req.member.id));
export const updateMe = async (req, res) => sendSuccess(res, await memberService.updateProfile(req.member.id, body(req)), "Profil mis à jour");
export const changePassword = async (req, res) =>
  sendSuccess(res, await memberService.changePassword(req.member, req.body.currentPassword, req.body.newPassword), "Mot de passe modifié");
export const deleteMe = async (req, res) => {
  await memberService.deleteAccount(req.member.id, req.body.password);
  sendSuccess(res, null, "Compte supprimé");
};

// Administration (Super Admin)
export const list = async (req, res) => {
  const q = matchedData(req, { locations: ["query"] });
  const { items, meta } = await memberService.list({ page: q.page ?? 1, limit: q.limit ?? 20, q: q.q, membership: q.membership });
  sendPaginated(res, items, meta);
};
export const counts = async (req, res) => sendSuccess(res, await memberService.counts());
export const update = async (req, res) => sendSuccess(res, await memberService.update(req.params.id, body(req), req), "Membre modifié");
