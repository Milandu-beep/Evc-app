import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { ROLES } from "../config/constants.js";
import { idParam } from "../validators/common.js";
import { createAdminRules, listAdminRules, setPasswordRules, updateAdminRules } from "../validators/admin.validator.js";
import * as c from "../controllers/admin.controller.js";

// Gestion des administrateurs : Super Admin uniquement (charte §4). Voir docs/AUTH.md §4.
const router = Router();
router.use(authenticate, authorize(ROLES.SUPER_ADMIN));

router.get("/", listAdminRules, validate, asyncHandler(c.list));
router.post("/", createAdminRules, validate, asyncHandler(c.create));
router.get("/permissions", asyncHandler(c.permissions)); // avant /:id
router.get("/:id", idParam(), validate, asyncHandler(c.get));
router.patch("/:id", idParam(), updateAdminRules, validate, asyncHandler(c.update));
router.post("/:id/password", idParam(), setPasswordRules, validate, asyncHandler(c.setPassword));
router.post("/:id/revoke-sessions", idParam(), validate, asyncHandler(c.revokeSessions));
router.delete("/:id", idParam(), validate, asyncHandler(c.remove));
router.post("/:id/restore", idParam(), validate, asyncHandler(c.restore));

export default router;
