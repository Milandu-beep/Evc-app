import { body, query } from "express-validator";
import { ALL_PERMISSIONS, ROLES } from "../config/constants.js";
import { passwordRule } from "./auth.validator.js";

// Gestion des administrateurs (docs/AUTH.md §4)
const ROLE_LIST = Object.values(ROLES);

const nameField = (field, required) => {
  const chain = required ? body(field) : body(field).optional();
  return chain.isString().trim().isLength({ min: 1, max: 80 }).withMessage(`${field} : 1 à 80 caractères`);
};
const roleField = body("role").optional().isIn(ROLE_LIST).withMessage(`role : ${ROLE_LIST.join(", ")}`);
// Liste de permissions : sans doublon (dédoublonnée), valeurs connues ; vide permis.
const permissionsField = [
  body("permissions").optional().isArray({ max: ALL_PERMISSIONS.length * 2 }).withMessage("permissions : tableau")
    .bail().customSanitizer((list) => ALL_PERMISSIONS.filter((p) => list.includes(p)).concat(list.filter((p) => !ALL_PERMISSIONS.includes(p)))),
  body("permissions.*").isIn(ALL_PERMISSIONS).withMessage(`permissions : ${ALL_PERMISSIONS.join(", ")}`),
];

export const createAdminRules = [
  body("email").isString().trim().isEmail().withMessage("Email invalide").bail().isLength({ max: 254 }).toLowerCase(),
  nameField("firstName", true),
  nameField("lastName", true),
  passwordRule("password"),
  roleField,
  ...permissionsField,
];

export const updateAdminRules = [
  nameField("firstName", false),
  nameField("lastName", false),
  roleField,
  body("isActive").optional().isBoolean({ strict: true }).withMessage("isActive : booléen"),
  ...permissionsField,
];

export const setPasswordRules = [passwordRule("password")];

export const listAdminRules = [
  query("page").optional().isInt({ min: 1, max: 100000 }).withMessage("page invalide").toInt(),
  query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("limit : 1 à 100").toInt(),
  query("q").optional().isString().trim().isLength({ max: 100 }).withMessage("q : 100 caractères maximum"),
  query("role").optional().isIn(ROLE_LIST).withMessage(`role : ${ROLE_LIST.join(", ")}`),
  query("active").optional().isBoolean().withMessage("active : booléen").toBoolean(),
  query("deleted").optional().isBoolean().withMessage("deleted : booléen").toBoolean(),
];
