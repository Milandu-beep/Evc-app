// Routeur par fragment d'URL (#/events/123). Une route : { path: "/events/:id", render(params, query) }.
const routes = [];
let notFound = null;
let beforeEach = null;
let currentToken = 0;

const compile = (path) => {
  const names = [];
  const pattern = path.replace(/:(\w+)/g, (match, name) => {
    names.push(name);
    return "([^/]+)";
  });
  return { regex: new RegExp(`^${pattern}/?$`), names };
};

export function route(path, render, meta = {}) {
  routes.push({ ...compile(path), path, render, meta });
}

export const setNotFound = (render) => (notFound = render);
export const setGuard = (fn) => (beforeEach = fn);

export function current() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path, search = ""] = raw.split("?");
  return { path: path.startsWith("/") ? path : `/${path}`, query: Object.fromEntries(new URLSearchParams(search)) };
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (window.location.hash === target) return resolve();
  if (replace) window.location.replace(target);
  else window.location.hash = target;
}

// Met à jour la requête (filtres, page) sans ajouter d'entrée à l'historique à chaque frappe.
export function setQuery(query) {
  const { path } = current();
  const search = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
  window.history.replaceState(null, "", `#${path}${search ? `?${search}` : ""}`);
}

export async function resolve() {
  const token = ++currentToken;
  const { path, query } = current();
  for (const r of routes) {
    const match = r.regex.exec(path);
    if (!match) continue;
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));
    if (beforeEach && !(await beforeEach(r, params, query))) return;
    if (token !== currentToken) return; // une navigation plus récente a pris le relais
    return r.render(params, query, () => token === currentToken);
  }
  return notFound?.(path);
}

export function start() {
  window.addEventListener("hashchange", resolve);
  return resolve();
}
