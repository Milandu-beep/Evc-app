import { body, query } from "express-validator";
import { LANGUAGES } from "../config/constants.js";
import { MEMBER_PASSWORD_MIN, passwordRule } from "./auth.validator.js";
import { emailField, phoneField } from "./admin.validator.js";
import { paginationQuery } from "./common.js";

// Comptes des membres du site (docs/MEMBERS.md).
export const MEMBERSHIP = Object.freeze(["NONE", "REQUESTED", "MEMBER"]);

const NAME_LABELS = { firstName: "Le prénom", lastName: "Le nom" };
const nameField = (field, required) =>
  (required ? body(field) : body(field).optional())
    .isString().withMessage(`${NAME_LABELS[field]} est obligatoire`).bail().trim()
    .notEmpty().withMessage(`${NAME_LABELS[field]} est obligatoire`).bail()
    .isLength({ max: 80 }).withMessage(`${NAME_LABELS[field]} ne doit pas dépasser 80 caractères`);
const flag = (field) => body(field).optional().isBoolean({ strict: true }).withMessage(`${field} : vrai ou faux`);
const LANGUAGE_LIST = Object.values(LANGUAGES);
const languageField = body("language").optional().isIn(LANGUAGE_LIST).withMessage(`language : ${LANGUAGE_LIST.join(", ")}`);

// Inscription : « Rejoindre la communauté » (requestMembership absent ou faux) ou « Devenir membre » (vrai).
export const registerRules = [
  nameField("firstName", true),
  nameField("lastName", true),
  emailField(true),
  passwordRule("password", MEMBER_PASSWORD_MIN),
  phoneField,
  languageField,
  flag("requestMembership"),
  flag("newsOptIn"),
];

export const updateMeRules = [
  nameField("firstName", false),
  nameField("lastName", false),
  emailField(false),
  body("currentPassword").optional().isString().withMessage("currentPassword : texte"),
  phoneField,
  languageField,
  flag("requestMembership"),
  flag("followsChurch"),
  flag("newsOptIn"),
];

export const deleteMeRules = [body("password").isString().notEmpty().withMessage("Saisissez votre mot de passe pour confirmer")];

// Administration (Super Admin)
export const listMemberRules = [
  ...paginationQuery,
  query("q").optional().isString().trim().isLength({ max: 100 }).withMessage("q : 100 caractères maximum"),
  query("membership").optional().isIn(MEMBERSHIP).withMessage(`membership : ${MEMBERSHIP.join(", ")}`),
];

export const updateMemberRules = [
  body("membership").optional().isIn(MEMBERSHIP).withMessage(`membership : ${MEMBERSHIP.join(", ")}`),
  body("isActive").optional().isBoolean({ strict: true }).withMessage("isActive : vrai ou faux"),
];
