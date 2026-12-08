import * as api from "./api.js";

// Compte du membre connecté (docs/MEMBERS.md). Jeton d'accès en mémoire seulement ; jeton de rafraîchissement dans le
// stockage local (l'application installée reste connectée). Les rafraîchissements sont sérialisés, entre onglets aussi
// (navigator.locks) : présenter deux fois le même jeton fermerait la session.
const KEY = "evc.site.member";
const listeners = new Set();
let token = null;
let profile = null;
let refreshing = null;

const stored = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY))?.refreshToken ?? null;
  } catch {
    return null;
  }
};
const changed = () => listeners.forEach((fn) => fn(profile));

function save(data) {
  token = data.token;
  profile = data.member;
  localStorage.setItem(KEY, JSON.stringify({ refreshToken: data.refreshToken }));
  changed();
  return profile;
}

function clear() {
  token = null;
  profile = null;
  localStorage.removeItem(KEY);
  changed();
}

const withLock = (fn) => (navigator.locks ? navigator.locks.request("evc-member-refresh", fn) : fn());

// Nouveau jeton d'accès à partir du jeton de rafraîchissement (relu dans le verrou : un autre onglet a pu le renouveler).
function refresh() {
  refreshing ??= withLock(async () => {
    const refreshToken = stored();
    if (!refreshToken) return clear();
    try {
      return save((await api.send("POST", "/members/refresh", { body: { refreshToken } })).data);
    } catch (err) {
      if (err.status === 401) clear();
      throw err;
    }
  }).finally(() => (refreshing = null));
  return refreshing;
}

export const onMemberChange = (fn) => listeners.add(fn);
export const currentMember = () => profile;
export const hasAccount = () => Boolean(stored());

// Profil du membre connecté (rafraîchit la session au besoin) ; null si personne n'est connecté ou hors connexion.
export async function loadMember() {
  if (profile) return profile;
  if (!stored()) return null;
  try {
    return await refresh();
  } catch {
    return null;
  }
}

// Requête authentifiée : un 401 déclenche un seul rafraîchissement puis la requête est rejouée.
export async function request(method, path, body) {
  if (!token) await refresh();
  try {
    return await api.send(method, path, { body, token });
  } catch (err) {
    if (err.status !== 401 || !stored()) throw err;
    await refresh();
    return api.send(method, path, { body, token });
  }
}

export const register = async (data) => save((await api.send("POST", "/members/register", { body: data })).data);
export const login = async (email, password) => save((await api.send("POST", "/members/login", { body: { email, password } })).data);

export async function logout() {
  const refreshToken = stored();
  clear();
  if (refreshToken) await api.send("POST", "/members/logout", { body: { refreshToken } }).catch(() => null);
}

export async function updateMe(patch) {
  profile = (await request("PATCH", "/members/me", patch)).data;
  changed();
  return profile;
}

export const changePassword = (currentPassword, newPassword) => request("PATCH", "/members/me/password", { currentPassword, newPassword });

export async function deleteAccount(password) {
  await request("DELETE", "/members/me", { password });
  clear();
}
