import { body, query } from "express-validator";
import { ALL_PERMISSIONS, ROLES } from "../config/constants.js";
import { passwordRule } from "./auth.validator.js";

// Gestion des administrateurs (docs/AUTH.md §4)
const ROLE_LIST = Object.values(ROLES);

const nameField = (field, required) => {
  const chain = required ? body(field) : body(field).optional();
  return chain.isString().trim().isLength({ min: 1, max: 80 }).withMessage(`${field} : 1 à 80 caractères`);
};
// Téléphone : facultatif ; chaîne vide ou null = effacé. Chiffres, espaces, +, (, ), ., - (6 à 30 caractères).
export const phoneField = body("phone").optional({ values: "null" })
  .isString().withMessage("phone : texte").bail().trim()
  .customSanitizer((v) => (v === "" ? null : v))
  .custom((v) => v === null || /^[+0-9 ().-]{6,30}$/.test(v)).withMessage("Numéro de téléphone invalide : chiffres, espaces et + uniquement (exemple : +243 81 000 0000)");
// Photo de profil : identifiant d'un fichier envoyé dans « profiles/admins » ; null = retirée.
export const photoField = body("photoId").optional({ values: "null" }).isUUID().withMessage("photoId : identifiant invalide");
export const emailField = (required) =>
  (required ? body("email") : body("email").optional())
    .isString().withMessage("L'adresse email est obligatoire").bail().trim()
    .notEmpty().withMessage("L'adresse email est obligatoire").bail()
    .isEmail().withMessage("Adresse email invalide : vérifiez son orthographe (exemple : nom@gmail.com)").bail().isLength({ max: 254 }).toLowerCase();

const roleField = body("role").optional().isIn(ROLE_LIST).withMessage(`role : ${ROLE_LIST.join(", ")}`);
// Liste de permissions : sans doublon (dédoublonnée), valeurs connues ; vide permis.
const permissionsField = [
  body("permissions").optional().isArray({ max: ALL_PERMISSIONS.length * 2 }).withMessage("permissions : tableau")
    .bail().customSanitizer((list) => ALL_PERMISSIONS.filter((p) => list.includes(p)).concat(list.filter((p) => !ALL_PERMISSIONS.includes(p)))),
  body("permissions.*").isIn(ALL_PERMISSIONS).withMessage(`permissions : ${ALL_PERMISSIONS.join(", ")}`),
];

export const createAdminRules = [
  emailField(true),
  nameField("firstName", true),
  nameField("lastName", true),
  passwordRule("password"),
  phoneField,
  photoField,
  roleField,
  ...permissionsField,
];

export const updateAdminRules = [
  emailField(false),
  nameField("firstName", false),
  nameField("lastName", false),
  phoneField,
  photoField,
  roleField,
  body("isActive").optional().isBoolean({ strict: true }).withMessage("isActive : booléen"),
  ...permissionsField,
];

// Son propre profil (PATCH /auth/me) : identité et coordonnées ; changer d'email exige currentPassword.
export const updateProfileRules = [
  emailField(false),
  body("currentPassword").optional().isString().withMessage("currentPassword : texte"),
  nameField("firstName", false),
  nameField("lastName", false),
  phoneField,
  photoField,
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
