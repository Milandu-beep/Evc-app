import { Router } from "express";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import { authenticate, authenticateMember, authorize, optionalMember } from "../middleware/auth.js";
import { commentLimiter, counterLimiter, publicLimiter } from "../middleware/rateLimit.js";
import { ROLES } from "../config/constants.js";
import { idParam } from "../validators/common.js";
import { commentRules, listCommentsRules, moderateRules, moderationListRules, summaryRules, targetParams } from "../validators/social.validator.js";
import * as c from "../controllers/social.controller.js";

// Interactions sociales (docs/SOCIAL.md) : /api/social (site) et /api/admin/comments (modération, Super Admin).
export const publicSocial = Router();
publicSocial.get("/summary", publicLimiter, optionalMember, summaryRules, validate, asyncHandler(c.summary));
publicSocial.put("/likes/:type/:id", counterLimiter, authenticateMember, targetParams, validate, asyncHandler(c.like));
publicSocial.delete("/likes/:type/:id", counterLimiter, authenticateMember, targetParams, validate, asyncHandler(c.unlike));
publicSocial.post("/shares/:type/:id", counterLimiter, targetParams, validate, asyncHandler(c.share));
publicSocial.get("/comments/:type/:id", publicLimiter, optionalMember, listCommentsRules, validate, asyncHandler(c.comments));
publicSocial.post("/comments/:type/:id", commentLimiter, authenticateMember, targetParams, commentRules, validate, asyncHandler(c.addComment));
publicSocial.delete("/comments/:id", authenticateMember, idParam(), validate, asyncHandler(c.deleteComment));

export const adminComments = Router();
adminComments.use(authenticate, authorize(ROLES.SUPER_ADMIN));
adminComments.get("/", moderationListRules, validate, asyncHandler(c.moderationList));
adminComments.get("/counts", asyncHandler(c.moderationCounts));
adminComments.patch("/:id", idParam(), moderateRules, validate, asyncHandler(c.moderate));
adminComments.delete("/:id", idParam(), validate, asyncHandler(c.remove));
