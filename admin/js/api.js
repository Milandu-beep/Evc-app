// Client d'API. Jeton d'accès en mémoire ; jeton de rafraîchissement dans sessionStorage (AUTH.md, « Côté frontend »).
// Un seul rafraîchissement à la fois : présenter deux fois le même jeton ferme la session côté serveur.
const BASE = window.EVC_ADMIN.apiBase;
const RT_KEY = "evc.rt";

let accessToken = null;
let refreshing = null;
const listeners = { logout: [] };

export const onLogout = (fn) => listeners.logout.push(fn);
export const hasRefreshToken = () => !!sessionStorage.getItem(RT_KEY);

export class ApiError extends Error {
  constructor(status, message, errors) { super(message); this.status = status; this.errors = errors || []; }
}

function setSession(d) {
  accessToken = d.token;
  sessionStorage.setItem(RT_KEY, d.refreshToken);
}
function clearSession() {
  accessToken = null;
  sessionStorage.removeItem(RT_KEY);
}

async function raw(path, { method = "GET", body, auth = true, query } = {}) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== "" && v != null) url.searchParams.set(k, v);
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let res;
  try {
    res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, "Serveur injoignable. Vérifiez votre connexion.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.message || `Erreur ${res.status}`, json?.errors);
  return json?.data;
}

// Rafraîchissement sérialisé : les appels concurrents partagent la même promesse.
export function refresh() {
  if (refreshing) return refreshing;
  const refreshToken = sessionStorage.getItem(RT_KEY);
  if (!refreshToken) return Promise.reject(new ApiError(401, "Session expirée, reconnectez-vous"));
  refreshing = raw("/auth/refresh", { method: "POST", body: { refreshToken }, auth: false })
    .then((d) => { setSession(d); return d; })
    .catch((e) => { if (e.status === 401) clearSession(); throw e; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function request(path, opts = {}) {
  try {
    return await raw(path, opts);
  } catch (e) {
    if (e.status !== 401 || opts.auth === false || opts._retried) throw e;
    try { await refresh(); } catch (re) {
      if (re.status === 401) listeners.logout.forEach((fn) => fn());
      throw re;
    }
    return request(path, { ...opts, _retried: true });
  }
}

export const api = {
  get: (p, query) => request(p, { query }),
  post: (p, body) => request(p, { method: "POST", body }),
  patch: (p, body) => request(p, { method: "PATCH", body }),
  del: (p) => request(p, { method: "DELETE" }),
};

export async function login(email, password) {
  const d = await raw("/auth/login", { method: "POST", body: { email, password }, auth: false });
  setSession(d);
  return d.admin;
}
export async function restore() {
  const d = await refresh();
  return d.admin;
}
export async function logout() {
  const refreshToken = sessionStorage.getItem(RT_KEY);
  clearSession();
  if (refreshToken) await raw("/auth/logout", { method: "POST", body: { refreshToken }, auth: false }).catch(() => {});
}
