import { matchedData } from "express-validator";
import * as churchService from "../services/church/church.service.js";
import { resolveLanguage } from "../services/events/event.public.service.js";
import { sendSuccess } from "../utils/response.js";

// Page Église : lecture publique (GET /church) et paramètres du Super Admin (GET / PATCH /admin/church). Voir docs/CHURCH.md.
export const publicGet = async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  sendSuccess(res, await churchService.getPublic(resolveLanguage(req)));
};
export const adminGet = async (req, res) => sendSuccess(res, await churchService.getAdmin());
export const adminUpdate = async (req, res) =>
  sendSuccess(res, await churchService.update(matchedData(req, { locations: ["body"], includeOptionals: true }), req), "Paramètres enregistrés");
