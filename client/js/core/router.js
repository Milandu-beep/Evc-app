// Routeur par fragment d'URL (#/events/mon-evenement). Une route : route("/events/:slug", render).
const routes = [];
let notFound = null;
let afterEach = null;
let token = 0;

const compile = (path) => {
  const names = [];
  const pattern = path.replace(/:(\w+)/g, (match, name) => {
    names.push(name);
    return "([^/]+)";
  });
  return { regex: new RegExp(`^${pattern}/?$`), names };
};

export const route = (path, render, meta = {}) => routes.push({ ...compile(path), path, render, meta });
export const setNotFound = (render) => (notFound = render);
export const onRoute = (fn) => (afterEach = fn);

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

// Vrai tant qu'aucune navigation plus récente n'a eu lieu (évite d'afficher une réponse arrivée trop tard).
export const isCurrent = (t) => t === token;

export async function resolve() {
  const mine = ++token;
  const { path, query } = current();
  for (const r of routes) {
    const match = r.regex.exec(path);
    if (!match) continue;
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));
    afterEach?.(r);
    return r.render(params, query, mine);
  }
  afterEach?.(null);
  return notFound?.(path);
}

export function start() {
  window.addEventListener("hashchange", resolve);
  return resolve();
}
