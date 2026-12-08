import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate, authenticateMember, authorize } from "../middleware/auth.js";
import { loginLimiter, refreshLimiter, registerLimiter } from "../middleware/rateLimit.js";
import { ROLES } from "../config/constants.js";
import { idParam } from "../validators/common.js";
import { loginRules, memberChangePasswordRules, refreshTokenRules } from "../validators/auth.validator.js";
import { deleteMeRules, listMemberRules, registerRules, updateMeRules, updateMemberRules } from "../validators/member.validator.js";
import * as c from "../controllers/member.controller.js";

// Comptes des membres du site public (docs/MEMBERS.md) : /api/members (le membre lui-même) et /api/admin/members (Super Admin).
export const publicMembers = Router();
publicMembers.post("/register", registerLimiter, registerRules, validate, asyncHandler(c.register));
publicMembers.post("/login", loginLimiter, loginRules, validate, asyncHandler(c.login));
publicMembers.post("/refresh", refreshLimiter, refreshTokenRules, validate, asyncHandler(c.refresh));
publicMembers.post("/logout", refreshLimiter, refreshTokenRules, validate, asyncHandler(c.logout));
publicMembers.get("/me", authenticateMember, asyncHandler(c.me));
// Changer d'email vérifie le mot de passe : limiteur de la connexion dans ce cas seulement.
const limitEmailChange = (req, res, next) => (req.body?.email !== undefined ? loginLimiter(req, res, next) : next());
publicMembers.patch("/me", authenticateMember, limitEmailChange, updateMeRules, validate, asyncHandler(c.updateMe));
publicMembers.patch("/me/password", authenticateMember, loginLimiter, memberChangePasswordRules, validate, asyncHandler(c.changePassword));
publicMembers.delete("/me", authenticateMember, loginLimiter, deleteMeRules, validate, asyncHandler(c.deleteMe));

export const adminMembers = Router();
adminMembers.use(authenticate, authorize(ROLES.SUPER_ADMIN));
adminMembers.get("/", listMemberRules, validate, asyncHandler(c.list));
adminMembers.get("/counts", asyncHandler(c.counts));
adminMembers.patch("/:id", idParam(), updateMemberRules, validate, asyncHandler(c.update));
