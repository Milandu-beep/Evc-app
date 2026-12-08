import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { t, getLang, setLang, LANGUAGES } from "../core/i18n.js";
import * as session from "../core/session.js";
import { avatar } from "./avatar.js";
import { getTheme, toggleTheme } from "../core/theme.js";

// Mise en page de l'administration (UI_SYSTEM « Dashboard ») : barre latérale repliable, barre du haut fixe, fil d'Ariane.
// nav : [{ path, label, icon, permission?, superAdmin? }] ; filtrée selon les permissions effectives.
let shell = null;
let navItems = [];
let onLogout = null;

const COLLAPSE_KEY = "evc.admin.sidebar";
const isMobile = () => window.matchMedia("(max-width: 959px)").matches;

export function configure({ nav, logout }) {
  navItems = nav;
  onLogout = logout;
}

const visible = (item) => (item.superAdmin ? session.isSuperAdmin() : session.can(item.permission));

function activePath() {
  const path = (window.location.hash.replace(/^#/, "").split("?")[0] || "/").replace(/\/$/, "") || "/";
  const match = navItems.filter((i) => (i.path === "/" ? path === "/" : path === i.path || path.startsWith(`${i.path}/`)));
  return match.sort((a, b) => b.path.length - a.path.length)[0]?.path ?? null;
}

function renderNav() {
  const active = activePath();
  return h("ul", { class: "nav" }, navItems.filter(visible).map((item) =>
    h("li", {}, h("a", { href: `#${item.path}`, class: ["nav__link", item.path === active && "is-active"], "aria-current": item.path === active ? "page" : null, title: t(item.label) },
      icon(item.icon), h("span", { class: "nav__text" }, t(item.label))))));
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  shell?.toggle.setAttribute("aria-expanded", "false");
}

function renderUser() {
  const admin = session.admin();
  if (!admin) return null;
  return h("div", { class: "topbar__user" },
    h("a", { href: "#/account", class: "user-chip", title: t("nav.account") },
      avatar(admin),
      h("span", { class: "user-chip__text" }, h("strong", {}, `${admin.firstName} ${admin.lastName}`), h("small", {}, t(`codes.role.${admin.role}`)))),
    h("button", { type: "button", class: "icon-btn", title: t("nav.logout"), "aria-label": t("nav.logout"), onClick: () => onLogout?.() }, icon("logout")));
}

function languageSelect() {
  const select = h("select", { class: "input select select--compact", "aria-label": t("nav.language") },
    LANGUAGES.map((lang) => h("option", { value: lang, selected: lang === getLang() }, lang.toUpperCase())));
  select.addEventListener("change", () => setLang(select.value));
  return h("div", { class: "topbar__lang" }, icon("globe", { size: 18 }), select);
}

// Bouton clair / sombre : l'icône montre le mode vers lequel on bascule.
function themeButton() {
  const label = () => t(getTheme() === "dark" ? "nav.lightMode" : "nav.darkMode");
  const btn = h("button", { type: "button", class: "icon-btn theme-btn", "aria-label": label(), title: label() }, icon(getTheme() === "dark" ? "sun" : "moon"));
  btn.addEventListener("click", () => {
    toggleTheme();
    btn.replaceChildren(icon(getTheme() === "dark" ? "sun" : "moon"));
    btn.setAttribute("aria-label", label());
    btn.title = label();
  });
  return btn;
}

function build() {
  const toggle = h("button", { type: "button", class: "icon-btn topbar__toggle", "aria-label": t("nav.menu"), "aria-expanded": "false", "aria-controls": "sidebar" }, icon("menu"));
  toggle.addEventListener("click", () => {
    if (isMobile()) {
      const open = !document.body.classList.contains("drawer-open");
      document.body.classList.toggle("drawer-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      if (open) shell.sidebar.querySelector("a")?.focus();
    } else {
      const collapsed = !document.body.classList.contains("sidebar-collapsed");
      document.body.classList.toggle("sidebar-collapsed", collapsed);
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    }
  });
  document.body.classList.toggle("sidebar-collapsed", localStorage.getItem(COLLAPSE_KEY) === "1");

  const navHost = h("nav", { class: "sidebar__nav", "aria-label": t("nav.main") });
  const sidebar = h("aside", { class: "sidebar", id: "sidebar" },
    h("a", { href: "#/", class: "brand" }, h("img", { src: "assets/icon-96.png", alt: "", class: "brand__icon", width: 40, height: 40 }),
      h("span", { class: "brand__text" }, h("strong", {}, "EVC"), h("small", {}, t("app.admin")))),
    navHost);
  sidebar.addEventListener("click", (e) => e.target.closest("a") && closeDrawer());
  const backdrop = h("div", { class: "drawer-backdrop", onClick: closeDrawer });
  const crumbs = h("nav", { class: "breadcrumb", "aria-label": t("nav.breadcrumb") });
  const userHost = h("div", { class: "topbar__end" });
  const topbar = h("header", { class: "topbar" }, toggle, crumbs, userHost);
  const main = h("main", { class: "main", id: "main", tabindex: "-1" });
  const skip = h("a", { href: "#main", class: "skip-link", onClick: (e) => { e.preventDefault(); main.focus(); } }, t("nav.skip"));
  const root = h("div", { class: "app" }, skip, sidebar, backdrop, h("div", { class: "app__body" }, topbar, main));
  document.addEventListener("keydown", (e) => e.key === "Escape" && document.body.classList.contains("drawer-open") && (closeDrawer(), toggle.focus()));
  return { root, sidebar, navHost, crumbs, userHost, main, toggle };
}

// Affiche une page dans la coquille. breadcrumb : [{ label, href? }] (textes déjà traduits).
export function page({ title, breadcrumb = [], actions = [], content, wide = false }) {
  const app = document.getElementById("app");
  if (!shell || !app.contains(shell.root)) {
    shell = build();
    mount(app, shell.root);
  }
  mount(shell.navHost, renderNav());
  mount(shell.userHost, themeButton(), languageSelect(), renderUser());
  const trail = [{ label: t("nav.home"), href: "#/" }, ...breadcrumb];
  mount(shell.crumbs, h("ol", {}, trail.map((c, i) =>
    h("li", {}, c.href && i < trail.length - 1 ? h("a", { href: c.href }, c.label) : h("span", { "aria-current": i === trail.length - 1 ? "page" : null }, c.label)))));
  document.title = `${title} · EVC Admin`;
  mount(shell.main, h("div", { class: ["page", wide && "page--wide"] },
    h("div", { class: "page__header" }, h("h1", { class: "page__title" }, title), actions.length ? h("div", { class: "page__actions" }, actions) : null),
    content));
  return shell.main;
}

// Écran sans coquille (connexion)
export function bare(content) {
  shell = null;
  document.body.classList.remove("drawer-open");
  mount(document.getElementById("app"), content);
}
