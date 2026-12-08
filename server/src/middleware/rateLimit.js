import rateLimit from "express-rate-limit";
import { sendError } from "../utils/response.js";
import { HTTP_STATUS } from "../config/constants.js";

// Limite les tentatives de connexion (anti force brute) : 10 par 15 minutes et par IP.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Trop de tentatives en peu de temps : par sécurité, patientez 15 minutes avant de réessayer", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Inscriptions des membres du site : 10 comptes par heure et par IP (anti création en masse).
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Trop d'inscriptions depuis cette connexion, réessayez plus tard", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Commentaires des membres : 20 par 15 minutes et par IP (anti-spam).
export const commentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Vous avez envoyé beaucoup de commentaires d'un coup : patientez quelques minutes avant d'en écrire un autre", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Rafraîchissement des sessions : 60 par 15 minutes et par IP (un appel toutes les 15 minutes par onglet suffit).
export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Trop de requêtes, réessayez plus tard", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Limite les envois de fichiers : 100 par 15 minutes et par IP (galerie de photos comprise).
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Trop d'envois, réessayez plus tard", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Lecture publique : 1000 requêtes par 15 minutes et par IP (plusieurs visiteurs peuvent partager une IP).
export const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) =>
    sendError(res, "Trop de requêtes, réessayez plus tard", HTTP_STATUS.TOO_MANY_REQUESTS),
});

// Compteurs publics (vues, écoutes, téléchargements) : 120 par minute et par IP.
export const counterLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) => sendError(res, "Trop de requêtes, réessayez plus tard", HTTP_STATUS.TOO_MANY_REQUESTS),
});
