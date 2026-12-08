import { body } from "express-validator";

// L'email est comparé tel quel (espaces retirés, minuscules) : normalizeEmail() est volontairement évité,
// car il supprime les points et le « +tag » des adresses Gmail et ne correspondrait plus à l'email enregistré
// (le seed, lui, ne fait que mettre en minuscules).
export const loginRules = [
  body("email").isString().trim().isEmail().withMessage("Adresse email invalide : vérifiez son orthographe (exemple : nom@gmail.com)").bail().toLowerCase(),
  body("password").isString().notEmpty().withMessage("Saisissez votre mot de passe"),
];

// Jeton de rafraîchissement : 64 octets en base64url = 86 caractères (longueur bornée avant tout calcul).
export const refreshTokenRules = [
  body("refreshToken").isString().withMessage("refreshToken requis").bail().matches(/^[A-Za-z0-9_-]{86}$/).withMessage("refreshToken invalide"),
];

// Politique des mots de passe (docs/AUTH.md) : 10 caractères au moins pour les administrateurs, 6 pour les membres
// du site, 72 octets au plus (au-delà, bcrypt ignore la suite).
export const ADMIN_PASSWORD_MIN = 10;
export const MEMBER_PASSWORD_MIN = 6;

export const passwordRule = (field, min = ADMIN_PASSWORD_MIN) =>
  body(field)
    .isString().withMessage("Le mot de passe est obligatoire").bail()
    .isLength({ min }).withMessage(`Le mot de passe doit contenir au moins ${min} caractères`).bail()
    .custom((value) => Buffer.byteLength(value, "utf8") <= 72).withMessage("Le mot de passe est trop long (72 octets au plus)");

const changePassword = (min) => [
  body("currentPassword").isString().notEmpty().withMessage("Saisissez votre mot de passe actuel"),
  passwordRule("newPassword", min),
];

export const changePasswordRules = changePassword(ADMIN_PASSWORD_MIN);
export const memberChangePasswordRules = changePassword(MEMBER_PASSWORD_MIN);
