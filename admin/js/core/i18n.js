import fr from "../locales/fr.js";
import en from "../locales/en.js";

// Textes de l'interface (charte §9). Langue : choix mémorisé, sinon celle du navigateur, sinon le français.
const DICTS = { fr, en };
const KEY = "evc.admin.lang";
const listeners = new Set();

let lang = localStorage.getItem(KEY) ?? (navigator.language?.toLowerCase().startsWith("en") ? "en" : "fr");
if (!DICTS[lang]) lang = "fr";
document.documentElement.lang = lang;

const lookup = (dict, key) => key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), dict);

// t("nav.home"), t("list.total", { count: 3 }). Repli : français, puis la clé elle-même (visible, jamais silencieux).
export function t(key, params = {}) {
  let text = lookup(DICTS[lang], key) ?? lookup(DICTS.fr, key);
  if (typeof text !== "string") return key;
  if (typeof params.count === "number" && text.includes("|")) {
    const [one, many] = text.split("|");
    // Français : singulier pour 0 et 1 ; anglais : singulier pour 1 seulement.
    text = (lang === "en" ? params.count !== 1 : params.count > 1) ? many : one;
  }
  // {n} reprend count quand il n'est pas fourni (« {n} médias ajoutés »).
  const values = { n: params.count, ...params };
  return text.replace(/\{(\w+)\}/g, (match, name) => (values[name] ?? match).toString());
}

// Traduction d'un code de l'API (état, type…) ; le code brut si aucune traduction n'existe.
export const code = (group, value) => (value === null || value === undefined ? "" : lookup(DICTS[lang], `codes.${group}.${value}`) ?? lookup(DICTS.fr, `codes.${group}.${value}`) ?? String(value));

export const getLang = () => lang;
export const LANGUAGES = Object.freeze(["fr", "en"]);

export function setLang(next) {
  if (!DICTS[next] || next === lang) return;
  lang = next;
  localStorage.setItem(KEY, next);
  document.documentElement.lang = next;
  for (const fn of listeners) fn(next);
}

export const onLangChange = (fn) => listeners.add(fn);
