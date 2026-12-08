import { matchedData } from "express-validator";
import * as social from "../services/social/social.service.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/response.js";

// Interactions sociales (docs/SOCIAL.md). req.member : membre connecté (optionalMember / authenticateMember).
const target = (req) => [req.params.type, req.params.id.toLowerCase()];
const memberId = (req) => req.member?.id ?? null;
const privateCache = (res) => res.set("Cache-Control", "private, no-store"); // dépend du membre connecté

export const summary = async (req, res) => {
  privateCache(res);
  sendSuccess(res, await social.summary(matchedData(req, { locations: ["query"] }).targets, memberId(req)));
};
export const like = async (req, res) => sendSuccess(res, await social.like(...target(req), req.member.id), "J'aime");
export const unlike = async (req, res) => sendSuccess(res, await social.unlike(...target(req), req.member.id), "J'aime retiré");
export const share = async (req, res) => sendSuccess(res, await social.share(...target(req)), "Partage compté");
export const comments = async (req, res) => {
  privateCache(res);
  const q = matchedData(req, { locations: ["query"] });
  const { items, meta } = await social.comments(...target(req), { page: q.page ?? 1, limit: q.limit ?? 20 }, memberId(req));
  sendPaginated(res, items, meta);
};
export const addComment = async (req, res) => sendCreated(res, await social.addComment(...target(req), req.member.id, req.body.body), "Commentaire publié");
export const deleteComment = async (req, res) => {
  await social.deleteOwnComment(req.params.id, req.member.id);
  sendSuccess(res, null, "Commentaire supprimé");
};

// Modération (Super Admin)
export const moderationList = async (req, res) => {
  const q = matchedData(req, { locations: ["query"] });
  const { items, meta } = await social.listForModeration({ page: q.page ?? 1, limit: q.limit ?? 20, status: q.status, q: q.q });
  sendPaginated(res, items, meta);
};
export const moderationCounts = async (req, res) => sendSuccess(res, await social.moderationCounts());
export const moderate = async (req, res) => sendSuccess(res, await social.moderate(req.params.id, req.body.status, req), "Commentaire modifié");
export const remove = async (req, res) => {
  await social.removeComment(req.params.id, req);
  sendSuccess(res, null, "Commentaire supprimé");
};
