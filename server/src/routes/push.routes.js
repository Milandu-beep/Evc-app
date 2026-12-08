import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate, optionalMember, requirePermission } from "../middleware/auth.js";
import { publicLimiter } from "../middleware/rateLimit.js";
import { PERMISSIONS } from "../config/constants.js";
import { subscribeRules, unsubscribeRules } from "../validators/push.validator.js";
import * as c from "../controllers/push.controller.js";

// Notifications push du navigateur (docs/NOTIFICATIONS.md) : /api/push (site) et /api/admin/push (administration).
// La clé publique VAPID est donnée par GET /api/notifications/config (publicKey).
export const publicPush = Router();
publicPush.post("/subscriptions", publicLimiter, optionalMember, subscribeRules, validate, asyncHandler(c.subscribe));
publicPush.delete("/subscriptions", publicLimiter, unsubscribeRules, validate, asyncHandler(c.unsubscribe));

export const adminPush = Router();
adminPush.use(authenticate);
adminPush.post("/subscriptions", subscribeRules, validate, asyncHandler(c.subscribeAdmin)); // tout administrateur : notifications de test
adminPush.delete("/subscriptions", unsubscribeRules, validate, asyncHandler(c.unsubscribe));
adminPush.get("/counts", requirePermission(PERMISSIONS.NOTIFICATIONS), asyncHandler(c.counts));
