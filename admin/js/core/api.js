import * as session from "./session.js";
import { getLang, t } from "./i18n.js";

// Client HTTP de l'API (docs/ADMIN_FRONTEND.md §3).
// - Jeton d'accès dans l'en-tête Authorization.
// - Sur 401 : UN seul rafraîchissement à la fois (les requêtes simultanées l'attendent), puis la requête est rejouée une fois.
// - Erreurs : ApiError { status, message, errors } (errors = détail par champ pour les 422).
const BASE = (window.EVC_CONFIG?.apiBaseUrl ?? "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, message, errors = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

const buildUrl = (path, query) => {
  const url = new URL(BASE + path, window.location.href);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  return url;
};

async function send(method, path, { query, body, form, auth = true, signal } = {}) {
  const headers = { "Accept-Language": getLang() };
  if (auth && session.accessToken()) headers.Authorization = `Bearer ${session.accessToken()}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  try {
    return await fetch(buildUrl(path, query), { method, headers, body: payload, signal, credentials: "omit", cache: "no-store" });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiError(0, t("errors.network"));
  }
}

async function parse(res) {
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    // Message explicite : serveur en panne (5xx) ou fichier trop lourd (413) ; sinon le message de l'API.
    const message = res.status >= 500 ? t("errors.server") : res.status === 413 ? t("errors.tooLarge") : json?.message ?? t("errors.generic", { status: res.status });
    throw new ApiError(res.status, message, json?.errors ?? null);
  }
  return json ?? { data: null };
}

let refreshing = null;

// Prolonge la session (rotation du jeton). Ferme la session locale si le serveur la refuse.
export function refreshSession() {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = session.refreshToken();
      if (!refreshToken) throw new ApiError(401, t("auth.expired"));
      const res = await send("POST", "/auth/refresh", { body: { refreshToken }, auth: false });
      if (res.status === 401 || res.status === 422) {
        session.close("expired");
        throw new ApiError(401, t("auth.expired"));
      }
      const { data } = await parse(res);
      session.open(data);
      return data;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

// Requête authentifiée : renvoie le corps JSON complet ({ success, message, data, meta? }).
export async function request(method, path, options = {}) {
  const usedToken = session.accessToken();
  let res = await send(method, path, options);
  if (res.status === 401 && options.auth !== false && session.refreshToken()) {
    // Une requête partie avec l'ancien jeton peut échouer après un rafraîchissement déjà terminé :
    // on rejoue alors avec le nouveau jeton, sans faire tourner le jeton de rafraîchissement une 2e fois.
    if (session.accessToken() === usedToken) await refreshSession();
    res = await send(method, path, options);
    if (res.status === 401) session.close("expired");
  }
  return parse(res);
}

export const get = async (path, query) => (await request("GET", path, { query })).data;
export const list = async (path, query) => {
  const body = await request("GET", path, { query });
  return { items: body.data ?? [], meta: body.meta ?? null };
};
export const post = async (path, body) => (await request("POST", path, { body: body ?? {} })).data;
export const patch = async (path, body) => (await request("PATCH", path, { body })).data;
export const put = async (path, body) => (await request("PUT", path, { body })).data;
export const del = async (path) => (await request("DELETE", path)).data;
export const upload = async (path, form) => (await request("POST", path, { form })).data;

// Connexion et déconnexion (sans jeton d'accès)
export async function login(email, password) {
  const { data } = await parse(await send("POST", "/auth/login", { body: { email, password }, auth: false }));
  session.open(data);
  return data;
}

export async function logout() {
  const refreshToken = session.refreshToken();
  session.close("logout");
  if (refreshToken) await send("POST", "/auth/logout", { body: { refreshToken }, auth: false }).catch(() => {});
}
