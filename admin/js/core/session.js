// Session de l'onglet (docs/ADMIN_FRONTEND.md §3) : jeton d'accès en mémoire uniquement ; jeton de rafraîchissement dans
// sessionStorage (propre à l'onglet, effacé à sa fermeture). Rôle et permissions viennent toujours de l'API.
const KEY = "evc.admin.refresh";
const listeners = new Set();

let state = { token: null, admin: null, sessionId: null };

export const refreshToken = () => sessionStorage.getItem(KEY);
export const accessToken = () => state.token;
export const admin = () => state.admin;
export const sessionId = () => state.sessionId;
export const isAuthenticated = () => Boolean(state.token && state.admin);
export const isSuperAdmin = () => state.admin?.role === "SUPER_ADMIN";
export const can = (permission) => Boolean(permission === null || permission === undefined || state.admin?.permissions?.includes(permission));

// Réponse de /auth/login ou /auth/refresh
export function open({ token, refreshToken: refresh, sessionId, admin: profile }) {
  state = { token, admin: profile, sessionId };
  sessionStorage.setItem(KEY, refresh);
  for (const fn of listeners) fn("open");
}

export function updateProfile(profile) {
  state = { ...state, admin: profile };
  for (const fn of listeners) fn("profile");
}

// reason : "logout" (volontaire) ou "expired" (session fermée ou expirée côté serveur)
export function close(reason = "logout") {
  const wasOpen = Boolean(state.token || refreshToken());
  state = { token: null, admin: null, sessionId: null };
  sessionStorage.removeItem(KEY);
  if (wasOpen) for (const fn of listeners) fn("close", reason);
}

export const onChange = (fn) => listeners.add(fn);
