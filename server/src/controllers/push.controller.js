import { matchedData } from "express-validator";
import * as push from "../services/push/push.service.js";
import { sendSuccess } from "../utils/response.js";

// Notifications push du navigateur (docs/NOTIFICATIONS.md) : abonnement d'un appareil depuis le site ou l'administration.
const data = (req) => matchedData(req, { locations: ["body"] });

export const subscribe = async (req, res) => sendSuccess(res, await push.subscribe(data(req), { memberId: req.member?.id ?? null }), "Appareil abonné");
export const subscribeAdmin = async (req, res) => sendSuccess(res, await push.subscribe(data(req), { adminId: req.user.id }), "Appareil abonné");
export const unsubscribe = async (req, res) => sendSuccess(res, await push.unsubscribe(data(req).endpoint), "Appareil désabonné");
export const counts = async (req, res) => sendSuccess(res, await push.counts());
