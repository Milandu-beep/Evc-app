import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { loginLimiter, refreshLimiter } from "../middleware/rateLimit.js";
import { changePasswordRules, loginRules, refreshTokenRules } from "../validators/auth.validator.js";
import { idParam } from "../validators/common.js";
import * as authController from "../controllers/auth.controller.js";

// Authentification et sessions. Voir docs/AUTH.md.
const router = Router();

router.post("/login", loginLimiter, loginRules, validate, asyncHandler(authController.login));
router.post("/refresh", refreshLimiter, refreshTokenRules, validate, asyncHandler(authController.refresh));
router.post("/logout", refreshLimiter, refreshTokenRules, validate, asyncHandler(authController.logout));
router.post("/logout-all", authenticate, asyncHandler(authController.logoutAll));
router.get("/me", authenticate, asyncHandler(authController.me));
router.get("/sessions", authenticate, asyncHandler(authController.sessions));
router.delete("/sessions/:id", authenticate, idParam(), validate, asyncHandler(authController.revokeSession));
// Vérifier le mot de passe actuel expose au même risque de force brute que la connexion : même limiteur.
router.patch("/password", authenticate, loginLimiter, changePasswordRules, validate, asyncHandler(authController.changePassword));

export default router;
