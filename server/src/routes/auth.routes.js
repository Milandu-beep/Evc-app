import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { loginLimiter, refreshLimiter, uploadLimiter } from "../middleware/rateLimit.js";
import upload from "../middleware/upload.js";
import { changePasswordRules, loginRules, refreshTokenRules } from "../validators/auth.validator.js";
import { idParam } from "../validators/common.js";
import { updateProfileRules } from "../validators/admin.validator.js";
import * as authController from "../controllers/auth.controller.js";

// Authentification et sessions. Voir docs/AUTH.md.
const router = Router();

router.post("/login", loginLimiter, loginRules, validate, asyncHandler(authController.login));
router.post("/refresh", refreshLimiter, refreshTokenRules, validate, asyncHandler(authController.refresh));
router.post("/logout", refreshLimiter, refreshTokenRules, validate, asyncHandler(authController.logout));
router.post("/logout-all", authenticate, asyncHandler(authController.logoutAll));
router.get("/me", authenticate, asyncHandler(authController.me));
// Son propre profil (tous les rôles). Changer d'email vérifie le mot de passe : limiteur de la connexion dans ce cas seulement.
const limitEmailChange = (req, res, next) => (req.body?.email !== undefined ? loginLimiter(req, res, next) : next());
router.patch("/me", authenticate, limitEmailChange, updateProfileRules, validate, asyncHandler(authController.updateProfile));
// Sa photo de profil : envoi dans « profiles/admins » puis association, même sans permission de module.
router.post("/me/photo", authenticate, uploadLimiter, upload.single("file"), asyncHandler(authController.updatePhoto));
router.get("/sessions", authenticate, asyncHandler(authController.sessions));
router.delete("/sessions/:id", authenticate, idParam(), validate, asyncHandler(authController.revokeSession));
// Vérifier le mot de passe actuel expose au même risque de force brute que la connexion : même limiteur.
router.patch("/password", authenticate, loginLimiter, changePasswordRules, validate, asyncHandler(authController.changePassword));

export default router;
