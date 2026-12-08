import * as api from "./api.js";
import * as member from "./member.js";

// Interactions sociales (docs/SOCIAL.md) : compteurs en direct (j'aime, commentaires, partages). Les cartes affichées dans la même
// boucle d'événements sont regroupées en une seule requête /social/summary (60 cibles au plus par requête).
const BATCH = 60;
const cache = new Map(); // "TYPE:id" -> { likes, comments, shares, liked }
const watchers = new Map(); // "TYPE:id" -> Set<{ fn, el, seen }>
let pending = new Set();
let timer = null;

export const keyOf = (type, id) => `${type}:${id}`;
const EMPTY = Object.freeze({ likes: 0, comments: 0, shares: 0, liked: false });

// Un abonné dont l'élément a quitté la page (après y avoir été) est oublié : pas de fuite au fil de la navigation.
function notify(w, value) {
  if (w.el.isConnected) w.seen = true;
  else if (w.seen) return false;
  w.fn(value);
  return true;
}

function publish(key, value) {
  cache.set(key, value);
  const set = watchers.get(key);
  set?.forEach((w) => notify(w, value) || set.delete(w));
}

async function flush() {
  timer = null;
  const keys = [...pending];
  pending = new Set();
  for (let i = 0; i < keys.length; i += BATCH) {
    const targets = keys.slice(i, i + BATCH).join(",");
    try {
      const { data } = member.hasAccount()
        ? await member.request("GET", `/social/summary?targets=${targets}`)
        : await api.send("GET", `/social/summary?targets=${targets}`);
      for (const [key, value] of Object.entries(data)) publish(key, value);
    } catch {
      /* hors connexion : les compteurs restent masqués, les boutons fonctionnent au retour du réseau */
    }
  }
}

// Abonne fn(summary) aux compteurs d'une cible, tant que l'élément el est affiché.
export function watch(type, id, el, fn) {
  const key = keyOf(type, id);
  if (!watchers.has(key)) watchers.set(key, new Set());
  const w = { fn, el, seen: false };
  watchers.get(key).add(w);
  if (cache.has(key)) fn(cache.get(key));
  else {
    pending.add(key);
    timer ??= setTimeout(flush, 0);
  }
}

// Changement de compte (connexion, déconnexion) : les « j'aime » affichés sont relus.
member.onMemberChange(() => {
  for (const key of cache.keys()) pending.add(key);
  cache.clear();
  if (pending.size) timer ??= setTimeout(flush, 0);
});

export const current = (type, id) => cache.get(keyOf(type, id)) ?? EMPTY;

export async function toggleLike(type, id) {
  const before = current(type, id);
  // Affichage immédiat, corrigé par la réponse (ou annulé en cas d'erreur).
  publish(keyOf(type, id), { ...before, liked: !before.liked, likes: before.likes + (before.liked ? -1 : 1) });
  try {
    const { data } = await member.request(before.liked ? "DELETE" : "PUT", `/social/likes/${type}/${id}`);
    publish(keyOf(type, id), data);
  } catch (err) {
    publish(keyOf(type, id), before);
    throw err;
  }
}

export async function countShare(type, id) {
  try {
    publish(keyOf(type, id), (await api.send("POST", `/social/shares/${type}/${id}`)).data);
  } catch {
    /* un partage non compté n'empêche pas de partager */
  }
}

export async function comments(type, id, page = 1) {
  return member.hasAccount()
    ? member.request("GET", `/social/comments/${type}/${id}?page=${page}&limit=20`)
    : api.send("GET", `/social/comments/${type}/${id}?page=${page}&limit=20`);
}

export async function addComment(type, id, body) {
  const { data } = await member.request("POST", `/social/comments/${type}/${id}`, { body });
  const s = current(type, id);
  publish(keyOf(type, id), { ...s, comments: s.comments + 1 });
  return data;
}

export async function deleteComment(type, id, commentId) {
  await member.request("DELETE", `/social/comments/${commentId}`);
  const s = current(type, id);
  publish(keyOf(type, id), { ...s, comments: Math.max(0, s.comments - 1) });
}
