import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { publicLimiter } from "../middleware/rateLimit.js";
import { ROLES } from "../config/constants.js";
import { updateChurchRules } from "../validators/church.validator.js";
import * as c from "../controllers/church.controller.js";

// Page Église : lecture publique ; paramètres réservés au Super Admin (charte §4 « paramètres »).
export const publicChurch = Router();
publicChurch.get("/", publicLimiter, asyncHandler(c.publicGet));

export const adminChurch = Router();
adminChurch.use(authenticate, authorize(ROLES.SUPER_ADMIN));
adminChurch.get("/", asyncHandler(c.adminGet));
adminChurch.patch("/", updateChurchRules, validate, asyncHandler(c.adminUpdate));
