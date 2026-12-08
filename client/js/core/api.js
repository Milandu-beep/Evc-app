import { getLang, t, LANGUAGES } from "./i18n.js";

// Lecture de l'API publique (docs/API.md). Aucune authentification. La langue est envoyée à chaque requête (?lang=).
const BASE = (window.EVC_CONFIG?.apiBaseUrl ?? "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, message, errors = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors; // [{ field, message }] : erreurs de saisie renvoyées par l'API (422, 409…)
  }
}

const url = (path, query = {}) => {
  const u = new URL(BASE + path, window.location.href);
  for (const [key, value] of Object.entries({ lang: getLang(), ...query })) {
    if (value !== undefined && value !== null && value !== "") u.searchParams.set(key, String(value));
  }
  return u;
};

// Message d'erreur explicite : le serveur ne répond pas (5xx), trop d'essais (429), sinon le message de l'API.
function failure(status, json, page = false) {
  if (status === 404 && (page || !json?.message)) return new ApiError(status, t("errors.notFound"));
  if (status === 429) return new ApiError(status, json?.message ?? t("errors.tooMany"));
  if (status >= 500) return new ApiError(status, t("errors.server"));
  return new ApiError(status, json?.message ?? t("errors.generic"), json?.errors ?? []);
}

// Réponses récentes gardées en mémoire 60 s : revenir sur un écran (onglet, retour) l'affiche tout de suite,
// et deux écrans qui demandent la même chose ne font qu'une requête.
const FRESH_MS = 60 * 1000;
const memory = new Map(); // url -> { at, promise }
const MEMORY_MAX = 80;

// Renvoie le corps complet : { data, meta? }.
export function get(path, query) {
  const key = url(path, query).href;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise;
  const promise = fetchJson(path, query);
  memory.set(key, { at: Date.now(), promise });
  promise.catch(() => memory.delete(key));
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
  return promise;
}

async function fetchJson(path, query) {
  let res;
  try {
    res = await fetch(url(path, query), { headers: { Accept: "application/json" }, credentials: "omit" });
  } catch {
    throw new ApiError(0, t("errors.network"));
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw failure(res.status, json, true);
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

// Écriture (comptes des membres, docs/MEMBERS.md) : JSON, jeton Bearer facultatif. Renvoie le corps complet.
export async function send(method, path, { body, token } = {}) {
  let res;
  try {
    res = await fetch(new URL(BASE + path, window.location.href), {
      method,
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, t("errors.network"));
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw failure(res.status, json);
  return json ?? { data: null };
}

// Compteurs publics (vues, écoutes, téléchargements) : envoyés sans attendre, une erreur est sans conséquence.
export function count(path) {
  fetch(new URL(BASE + path, window.location.href), { method: "POST", credentials: "omit", keepalive: true }).catch(() => {});
}
