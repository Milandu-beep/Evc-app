import { body } from "express-validator";

// L'email est comparé tel quel (espaces retirés, minuscules) : normalizeEmail() est volontairement évité,
// car il supprime les points et le « +tag » des adresses Gmail et ne correspondrait plus à l'email enregistré
// (le seed, lui, ne fait que mettre en minuscules).
export const loginRules = [
  body("email").isString().trim().isEmail().withMessage("Email invalide").bail().toLowerCase(),
  body("password").isString().notEmpty().withMessage("Mot de passe requis"),
];

// Jeton de rafraîchissement : 64 octets en base64url = 86 caractères (longueur bornée avant tout calcul).
export const refreshTokenRules = [
  body("refreshToken").isString().withMessage("refreshToken requis").bail().matches(/^[A-Za-z0-9_-]{86}$/).withMessage("refreshToken invalide"),
];

// Politique des mots de passe (docs/AUTH.md) : 10 caractères au moins, 72 octets au plus (au-delà, bcrypt ignore la suite).
export const passwordRule = (field) =>
  body(field)
    .isString().withMessage(`${field} requis`).bail()
    .isLength({ min: 10 }).withMessage("10 caractères minimum").bail()
    .custom((value) => Buffer.byteLength(value, "utf8") <= 72).withMessage("72 octets maximum");

export const changePasswordRules = [
  body("currentPassword").isString().notEmpty().withMessage("Mot de passe actuel requis"),
  passwordRule("newPassword"),
];
