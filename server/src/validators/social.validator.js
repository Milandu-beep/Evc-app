import { body, param, query } from "express-validator";
import { TARGET_TYPES } from "../services/social/social.service.js";
import { paginationQuery } from "./common.js";

// Interactions sociales (docs/SOCIAL.md)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_SUMMARY_TARGETS = 60;
export const COMMENT_MAX = 1000;

export const targetParams = [
  param("type").isIn(TARGET_TYPES).withMessage(`type : ${TARGET_TYPES.join(", ")}`),
  param("id").isUUID().withMessage("id doit être un UUID valide"),
];

// ?targets=NEWS:<uuid>,PHOTO:<uuid>… (60 au plus, doublons retirés)
export const summaryRules = [
  query("targets").isString().withMessage("targets requis").bail()
    .customSanitizer((v) => [...new Set(v.split(",").map((x) => x.trim()).filter(Boolean))])
    .custom((list) => list.length <= MAX_SUMMARY_TARGETS).withMessage(`${MAX_SUMMARY_TARGETS} cibles au plus`).bail()
    .custom((list) => list.every((x) => {
      const [type, id] = x.split(":");
      return TARGET_TYPES.includes(type) && UUID.test(id ?? "");
    })).withMessage("Cible invalide (TYPE:uuid)")
    .customSanitizer((list) => list.map((x) => ({ type: x.split(":")[0], id: x.split(":")[1].toLowerCase() }))),
];

export const commentRules = [
  body("body").isString().withMessage("Texte requis").bail().trim()
    .isLength({ min: 1, max: COMMENT_MAX }).withMessage(`1 à ${COMMENT_MAX} caractères`),
];

export const listCommentsRules = [...targetParams, ...paginationQuery];

export const moderationListRules = [
  ...paginationQuery,
  query("status").optional().isIn(["VISIBLE", "HIDDEN"]).withMessage("status : VISIBLE, HIDDEN"),
  query("q").optional().isString().trim().isLength({ max: 100 }).withMessage("q : 100 caractères maximum"),
];

export const moderateRules = [body("status").isIn(["VISIBLE", "HIDDEN"]).withMessage("status : VISIBLE, HIDDEN")];
