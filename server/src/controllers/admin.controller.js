import { matchedData } from "express-validator";
import * as adminService from "../services/admins/admin.service.js";
import { ALL_PERMISSIONS } from "../config/constants.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/response.js";

// Gestion des administrateurs (Super Admin) : voir docs/AUTH.md §4.
// includeOptionals : garde les champs envoyés à null (ex. téléphone ou photo retirés).
const body = (req) => matchedData(req, { locations: ["body"], includeOptionals: true });

export const list = async (req, res) => {
  const q = matchedData(req, { locations: ["query"] });
  const { items, meta } = await adminService.list({ page: q.page ?? 1, limit: q.limit ?? 20, q: q.q, role: q.role, active: q.active, deleted: q.deleted ?? false });
  sendPaginated(res, items, meta);
};

export const permissions = async (req, res) => sendSuccess(res, ALL_PERMISSIONS);
export const get = async (req, res) => sendSuccess(res, await adminService.getById(req.params.id));
export const create = async (req, res) => sendCreated(res, await adminService.create(body(req), req), "Administrateur créé");
export const update = async (req, res) => sendSuccess(res, await adminService.update(req.params.id, body(req), req), "Administrateur modifié");
export const setPassword = async (req, res) =>
  sendSuccess(res, await adminService.setPassword(req.params.id, req.body.password, req), "Mot de passe modifié");
export const revokeSessions = async (req, res) =>
  sendSuccess(res, await adminService.revokeSessions(req.params.id, req), "Sessions fermées");
export const remove = async (req, res) => {
  await adminService.remove(req.params.id, req);
  sendSuccess(res, null, "Administrateur supprimé");
};
export const restore = async (req, res) => sendSuccess(res, await adminService.restore(req.params.id, req), "Administrateur restauré (désactivé)");
