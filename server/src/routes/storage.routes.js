import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import upload from "../middleware/upload.js";
import { authenticate, requireAnyPermission } from "../middleware/auth.js";
import { uploadLimiter } from "../middleware/rateLimit.js";
import { idParam } from "../validators/common.js";
import * as storageController from "../controllers/storage.controller.js";

const router = Router();

// Super Admin et Admin ayant au moins une permission de module (les couvertures servent à tous les modules). L'authentification passe AVANT la réception du fichier.
router.use(authenticate, requireAnyPermission);

router.post("/upload", uploadLimiter, upload.single("file"), asyncHandler(storageController.upload));
router.delete("/:id", idParam(), validate, asyncHandler(storageController.remove));

export default router;
