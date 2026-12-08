import { getLang, t, LANGUAGES } from "./i18n.js";

// Lecture de l'API publique (docs/API.md). Aucune authentification. La langue est envoyée à chaque requête (?lang=).
const BASE = (window.EVC_CONFIG?.apiBaseUrl ?? "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const url = (path, query = {}) => {
  const u = new URL(BASE + path, window.location.href);
  for (const [key, value] of Object.entries({ lang: getLang(), ...query })) {
    if (value !== undefined && value !== null && value !== "") u.searchParams.set(key, String(value));
  }
  return u;
};

// Renvoie le corps complet : { data, meta? }.
export async function get(path, query) {
  let res;
  try {
    res = await fetch(url(path, query), { headers: { Accept: "application/json" }, credentials: "omit" });
  } catch {
    throw new ApiError(0, t("errors.network"));
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, res.status === 404 ? t("errors.notFound") : (json?.message ?? t("errors.generic")));
  return json ?? { data: null };
}

// Détail par slug. Un slug appartient à une langue : un lien partagé dans l'autre langue (ou un contenu non traduit)
// est retrouvé en essayant les autres langues ; le contenu arrive alors dans sa langue d'origine.
export async function getBySlug(path, query = {}) {
  try {
    return await get(path, query);
  } catch (err) {
    if (err.status !== 404) throw err;
    for (const lang of LANGUAGES.filter((l) => l !== getLang())) {
      try {
        return await get(path, { ...query, lang });
      } catch (other) {
        if (other.status !== 404) throw other;
      }
    }
    throw err;
  }
}

// Compteurs publics (vues, écoutes, téléchargements) : envoyés sans attendre, une erreur est sans conséquence.
export function count(path) {
  fetch(new URL(BASE + path, window.location.href), { method: "POST", credentials: "omit", keepalive: true }).catch(() => {});
}
