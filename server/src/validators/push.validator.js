import { body } from "express-validator";
import { LANGUAGES } from "../config/constants.js";

// Abonnement Web Push tel que le donne le navigateur (PushSubscription.toJSON()) + la langue du site.
const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const endpoint = body("endpoint").isString().withMessage("endpoint requis").bail()
  .isLength({ max: 1000 }).withMessage("endpoint : 1000 caractères maximum").bail()
  .isURL({ protocols: ["https"], require_protocol: true, require_tld: true }).withMessage("endpoint : adresse https attendue");

export const subscribeRules = [
  endpoint,
  body("keys.p256dh").isString().matches(BASE64URL).isLength({ min: 80, max: 100 }).withMessage("keys.p256dh invalide"),
  body("keys.auth").isString().matches(BASE64URL).isLength({ min: 16, max: 32 }).withMessage("keys.auth invalide"),
  body("language").optional().isIn(Object.values(LANGUAGES)).withMessage("language : fr ou en"),
];

export const unsubscribeRules = [endpoint];
