import { restore, logout, onLogout, hasRefreshToken, ApiError } from "./api.js";
import { renderLogin } from "./pages/login.js";
import { esc, toast, $ } from "./ui.js";

const app = $("#app");
let me = null;

// Pages : `perm` = permission requise (Super Admin : toutes) ; `superOnly` = réservé au Super Admin ; `load` absent = bientôt.
const ROUTES = [
  { path: "dashboard", label: "Tableau de bord", load: () => import("./pages/dashboard.js") },
  { path: "events", label: "Événements", perm: "EVENTS" },
  { path: "news", label: "Actualités", perm: "NEWS" },
  { path: "daily-messages", label: "Messages du jour", perm: "DAILY_MESSAGES" },
  { path: "sermons", label: "Prédications", perm: "SERMONS" },
  { path: "gallery", label: "Galerie", perm: "GALLERY" },
  { path: "people", label: "Personnes", perm: "PEOPLE" },
  { path: "notifications", label: "Notifications", perm: "NOTIFICATIONS" },
  { path: "admins", label: "Administrateurs", superOnly: true },
];
const allowed = (r) => r.superOnly ? me.role === "SUPER_ADMIN" : !r.perm || me.role === "SUPER_ADMIN" || me.permissions.includes(r.perm);

function showLogin(notice = "") {
  me = null;
  renderLogin(app, (admin) => { me = admin; showShell(); }, notice);
}

function showShell() {
  const nav = ROUTES.filter(allowed).map((r) =>
    `<a href="#/${r.path}" data-path="${r.path}"${r.load ? "" : ' aria-disabled="true" tabindex="-1"'}>${esc(r.label)}${r.load ? "" : '<span class="soon">bientôt</span>'}</a>`).join("");
  app.innerHTML = `
  <div class="shell">
    <aside class="sidebar" id="sidebar" aria-label="Navigation principale">
      <div class="brand"><img src="img/icon-192.png" alt=""><span>EVC Admin</span></div>
      <nav class="nav">${nav}</nav>
    </aside>
    <header class="topbar">
      <button class="icon-btn" id="menu-toggle" aria-label="Ouvrir le menu" aria-controls="sidebar" aria-expanded="false">☰</button>
      <div class="crumbs" id="crumbs"></div><div class="spacer"></div>
      <div class="me"><strong>${esc(me.firstName)} ${esc(me.lastName)}</strong><br><small>${me.role === "SUPER_ADMIN" ? "Super Admin" : "Admin"}</small></div>
      <button class="btn btn-outline" id="logout">Déconnexion</button>
    </header>
    <main id="view" tabindex="-1"></main>
  </div>`;
  const side = $("#sidebar"), toggle = $("#menu-toggle");
  toggle.onclick = () => { const o = side.classList.toggle("open"); toggle.setAttribute("aria-expanded", o); };
  $("#logout").onclick = async () => { await logout(); showLogin(); };
  route();
}

async function route() {
  if (!me) return;
  const path = (location.hash.replace(/^#\//, "") || "dashboard").split("?")[0];
  const r = ROUTES.find((x) => x.path === path && x.load && allowed(x)) || ROUTES[0];
  if (r.path !== path) { location.replace("#/" + r.path); return; }
  document.querySelectorAll(".nav a").forEach((a) => {
    if (a.dataset.path === r.path) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  $("#crumbs").innerHTML = `Administration / <strong>${esc(r.label)}</strong>`;
  $("#sidebar").classList.remove("open");
  const view = $("#view");
  try {
    const mod = await r.load();
    await mod.render(view, { me });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return; // le gestionnaire de déconnexion s'en charge
    view.innerHTML = `<div class="alert alert-error">${esc(e.message || "Erreur inattendue.")}</div>`;
    if (!(e instanceof ApiError)) console.error(e);
  }
}
window.addEventListener("hashchange", route);

onLogout(() => { if (me) showLogin("Votre session a expiré. Reconnectez-vous."); });

(async function boot() {
  if (!hasRefreshToken()) return showLogin();
  try { me = await restore(); showShell(); }
  catch (e) { showLogin(e.status === 401 ? "" : e.message); if (e.status !== 401) toast(e.message, "error"); }
})();
