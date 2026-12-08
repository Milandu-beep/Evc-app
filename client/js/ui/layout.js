import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { t, getLang, setLang, LANGUAGES } from "../core/i18n.js";
import { navigate } from "../core/router.js";
import { getTheme, toggleTheme } from "../core/theme.js";
import { onConnectivity } from "../core/pwa.js";
import { currentMember, hasAccount, onMemberChange } from "../core/member.js";
import { unreadCount, onNotificationsChange } from "../core/notifications.js";
import { openSheet } from "./sheet.js";

// Coquille du site, façon application mobile (docs/PUBLIC_SITE.md §1) : en-tête (logo, cloche, menu), contenu en cartes,
// barre de navigation en bas de l'écran (à portée du pouce), comme Facebook sur téléphone.
const TABS = [
  { path: "/", icon: "home", label: "nav.home", match: (p) => p === "/" || p.startsWith("/news") || p.startsWith("/messages") },
  { path: "/events", icon: "calendar", label: "nav.events", match: (p) => p.startsWith("/events") },
  { path: "/sermons", icon: "mic", label: "nav.sermons", match: (p) => p.startsWith("/sermons") },
  { path: "/gallery", icon: "image", label: "nav.gallery", match: (p) => p.startsWith("/gallery") },
  { path: "/church", icon: "church", label: "nav.church", match: (p) => p.startsWith("/church") },
];

let shell = null;
let alternates = null; // { base: "/news/", map: { fr: "slug-fr", en: "slug-en" } }

const initials = (m) => `${m.firstName[0] ?? ""}${m.lastName[0] ?? ""}`.toUpperCase();

// Menu (bouton de droite) : initiales du membre une fois connecté, sinon l'icône du menu.
let menuBtn = null;
function paintMenu() {
  if (!menuBtn) return;
  const m = currentMember();
  menuBtn.replaceChildren(m ? h("span", { class: "account-btn__initials" }, initials(m)) : icon("menu", { size: 22 }));
  menuBtn.classList.toggle("is-member", Boolean(m));
}
onMemberChange(paintMenu);

// Panneau du menu : compte, thème, langue.
function openMenu(opener) {
  const m = currentMember();
  const signedIn = Boolean(m) || hasAccount();
  const sheet = openSheet({ title: t("nav.menu"), opener });
  const item = (href, iconName, label, sub = null) => h("a", { href, class: "menu-item", onClick: () => sheet.close() },
    h("span", { class: "menu-item__icon" }, iconName), h("span", { class: "menu-item__text" }, h("strong", {}, label), sub ? h("small", {}, sub) : null), icon("chevronRight", { size: 18 }));
  const themeRow = h("button", { type: "button", class: "menu-item", "aria-pressed": String(getTheme() === "dark") });
  const paintTheme = () => {
    const dark = getTheme() === "dark";
    themeRow.setAttribute("aria-pressed", String(dark));
    themeRow.replaceChildren(h("span", { class: "menu-item__icon" }, icon(dark ? "moon" : "sun", { size: 20 })),
      h("span", { class: "menu-item__text" }, h("strong", {}, t("nav.darkModeLabel")), h("small", {}, t(dark ? "nav.on" : "nav.off"))),
      h("span", { class: ["menu-switch", dark && "is-on"], "aria-hidden": "true" }));
  };
  themeRow.addEventListener("click", () => {
    toggleTheme();
    paintTheme();
  });
  paintTheme();
  const lang = h("div", { class: "menu-item menu-item--static" },
    h("span", { class: "menu-item__icon" }, icon("globe", { size: 20 })),
    h("span", { class: "menu-item__text" }, h("strong", {}, t("nav.language"))),
    h("div", { class: "lang", role: "group", "aria-label": t("nav.language") }, LANGUAGES.map((l) =>
      h("button", { type: "button", class: ["lang__btn", l === getLang() && "is-active"], "aria-pressed": String(l === getLang()), onClick: () => {
        sheet.close();
        setLang(l);
      } }, l.toUpperCase()))));
  sheet.body.append(h("nav", { class: "menu" },
    m ? item("#/me", h("span", { class: "account-btn__initials" }, initials(m)), `${m.firstName} ${m.lastName}`, t("member.account"))
      : item(signedIn ? "#/me" : "#/join", icon(signedIn ? "user" : "userPlus", { size: 20 }), t(signedIn ? "member.account" : "member.join"), signedIn ? null : t("member.joinShort")),
    item("#/notifications", icon("bell", { size: 20 }), t("notifications.title")),
    item("#/church", icon("church", { size: 20 }), t("app.church"), t("app.slogan")),
    themeRow, lang));
}

// Cloche : nombre de notifications non vues, mis à jour en direct.
function bellButton() {
  const count = h("span", { class: "bell__count", hidden: true });
  const bell = h("a", { href: "#/notifications", class: "theme-btn bell", "aria-label": t("notifications.title"), title: t("notifications.title") }, icon("bell", { size: 22 }), count);
  let last = 0;
  const paint = () => {
    const n = unreadCount();
    count.hidden = n === 0;
    count.textContent = n > 9 ? "9+" : String(n);
    bell.setAttribute("aria-label", n ? `${t("notifications.title")} (${t("notifications.unreadCount", { count: n })})` : t("notifications.title"));
    if (n > last) {
      bell.classList.remove("is-ringing");
      void bell.offsetWidth;
      bell.classList.add("is-ringing");
    }
    last = n;
  };
  onNotificationsChange(paint);
  paint();
  return bell;
}

function build() {
  menuBtn = h("button", { type: "button", class: "theme-btn account-btn", "aria-label": t("nav.menu"), title: t("nav.menu"), onClick: (e) => openMenu(e.currentTarget) });
  paintMenu();
  const header = h("header", { class: "topbar" },
    h("a", { href: "#/", class: "brand", "aria-label": t("app.church") },
      h("span", { class: "brand__logo" }, h("img", { src: "assets/icon-96.png", alt: "", width: 36, height: 36 })),
      h("span", { class: "brand__text" }, h("strong", {}, t("app.church")), h("small", {}, t("app.slogan")))),
    h("div", { class: "topbar__end" }, bellButton(), menuBtn));
  const tabs = h("nav", { class: "tabs", "aria-label": t("nav.main") });
  const main = h("main", { class: "main", id: "main", tabindex: "-1" });
  // Hors connexion : bandeau discret ; le service worker sert les pages déjà ouvertes (docs/PUBLIC_SITE.md §6).
  const offline = h("p", { class: "offline-bar", role: "status", hidden: true }, icon("wifiOff", { size: 18 }), t("pwa.offline"));
  onConnectivity((online) => (offline.hidden = online));
  const root = h("div", { class: "app" }, h("a", { href: "#main", class: "skip-link", onClick: (e) => { e.preventDefault(); main.focus(); } }, t("nav.skip")), header, offline, main, tabs);
  return { root, tabs, main };
}

function renderTabs(path) {
  mount(shell.tabs, h("ul", {}, TABS.map((tab) => {
    const active = tab.match(path);
    return h("li", {}, h("a", { href: `#${tab.path}`, class: ["tabs__link", active && "is-active"], "aria-current": active ? "page" : null,
      // Toucher l'onglet de l'écran déjà ouvert remonte en haut, comme dans les applications.
      onClick: (e) => {
        if (!active) return;
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } },
    h("span", { class: "tabs__icon" }, icon(tab.icon, { size: 24 })), h("span", { class: "tabs__label" }, t(tab.label))));
  })));
}

// Affiche un écran. title : titre de l'onglet du navigateur (null = accueil).
export function show(title, ...content) {
  const app = document.getElementById("app");
  if (!shell || !app.contains(shell.root)) {
    shell = build();
    mount(app, shell.root);
  }
  const path = (window.location.hash.replace(/^#/, "").split("?")[0] || "/");
  renderTabs(path);
  document.title = title ? `${title} · ${t("app.short")}` : `${t("app.church")} (${t("app.short")}) · ${t("app.slogan")}`;
  mount(shell.main, h("div", { class: "page" }, content));
  if (shell.path !== path) {
    shell.path = path;
    shell.main.classList.remove("is-entering");
    void shell.main.offsetWidth; // rejoue l'entrée douce de l'écran
    shell.main.classList.add("is-entering");
  }
  return shell.main;
}

// Reconstruit la coquille (changement de langue).
export const reset = () => {
  shell = null;
};

// Page de détail : slugs de chaque langue, pour rester sur le même contenu après un changement de langue.
export const setAlternates = (base, map) => (alternates = map ? { base, map } : null);
// Contenu reçu dans une autre langue alors qu'il existe dans la langue choisie : on passe à son slug (vrai si redirigé).
export function redirectToLanguage(base, item) {
  const slug = item.language !== getLang() ? item.alternates?.[getLang()] : null;
  if (!slug) return false;
  navigate(`${base}${slug}`, { replace: true });
  return true;
}

export const takeAlternate = (lang) => {
  const target = alternates?.map?.[lang] ? `${alternates.base}${alternates.map[lang]}` : null;
  alternates = null;
  return target;
};
