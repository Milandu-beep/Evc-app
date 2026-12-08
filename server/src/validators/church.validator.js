import { body } from "express-validator";

// Paramètres de l'église (PATCH /admin/church). Tous les champs sont facultatifs ; "" ou null efface un champ texte.
const blankToNull = (v) => (typeof v === "string" && v.trim() === "" ? null : v);
// Champ facultatif dont "" devient null ; les règles suivantes ne s'appliquent qu'à une valeur non nulle.
const nullable = (path) => body(path).optional().customSanitizer(blankToNull).if((v) => v !== null);
const text = (path, max) => nullable(path)
  .isString().withMessage(`${path} : texte`).bail().trim().isLength({ max }).withMessage(`${path} : ${max} caractères au plus`);
const url = (path, hosts) => nullable(path)
  .isURL({ protocols: ["https"], require_protocol: true }).withMessage(`${path} : adresse https:// valide`).bail()
  .custom((v) => hosts.some((h) => new URL(v).hostname === h || new URL(v).hostname.endsWith(`.${h}`))).withMessage(`${path} : lien ${hosts[0]} attendu`);
const phone = (path) => nullable(path)
  .isString().bail().trim().matches(/^[+0-9 ().-]{6,30}$/).withMessage(`${path} : numéro invalide`);
const image = (path) => body(path).optional({ values: "null" }).isUUID().withMessage(`${path} : identifiant invalide`);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

const translation = (lang) => [
  body(`translations.${lang}`).optional().isObject().withMessage(`translations.${lang} : objet`),
  text(`translations.${lang}.slogan`, 150),
  text(`translations.${lang}.about`, 3000),
  text(`translations.${lang}.mission`, 500),
  text(`translations.${lang}.address`, 200),
  text(`translations.${lang}.addressReference`, 300),
];

export const updateChurchRules = [
  body("name").optional().isString().bail().trim().isLength({ min: 2, max: 120 }).withMessage("name : 2 à 120 caractères"),
  nullable("email").isEmail().withMessage("Email invalide").bail().toLowerCase(),
  phone("phone"),
  phone("whatsapp"),
  url("facebookUrl", ["facebook.com", "fb.com", "fb.me"]),
  url("youtubeUrl", ["youtube.com", "youtu.be"]),
  url("tiktokUrl", ["tiktok.com"]),
  image("logoId"),
  image("coverId"),
  ...translation("fr"),
  ...translation("en"),
  body("schedules").optional().isArray({ max: 21 }).withMessage("schedules : liste (21 au plus)"),
  body("schedules.*.dayOfWeek").isIn(DAYS).withMessage(`dayOfWeek : ${DAYS.join(", ")}`),
  body("schedules.*.startTime").matches(TIME).withMessage("startTime : HH:mm"),
  body("schedules.*.endTime").matches(TIME).withMessage("endTime : HH:mm")
    .custom((end, { req, path }) => end > req.body.schedules[Number(path.match(/\[(\d+)\]/)[1])].startTime).withMessage("La fin doit suivre le début"),
  body("schedules.*.isActive").optional().isBoolean({ strict: true }).withMessage("isActive : booléen"),
  body("schedules.*.label.fr").optional({ values: "null" }).isString().trim().isLength({ max: 60 }).withMessage("label : 60 caractères au plus"),
  body("schedules.*.label.en").optional({ values: "null" }).isString().trim().isLength({ max: 60 }).withMessage("label : 60 caractères au plus"),
];
