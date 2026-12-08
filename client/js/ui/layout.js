import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { t, getLang, setLang, LANGUAGES } from "../core/i18n.js";
import { navigate } from "../core/router.js";
import { getTheme, toggleTheme } from "../core/theme.js";
import { onConnectivity } from "../core/pwa.js";
import { currentMember, hasAccount, onMemberChange } from "../core/member.js";

// Coquille du site, façon Facebook Lite (docs/PUBLIC_SITE.md §1) : en-tête bleu, barre d'onglets, contenu en cartes.
const TABS = [
  { path: "/", icon: "home", label: "nav.home", match: (p) => p === "/" || p.startsWith("/news") || p.startsWith("/messages") },
  { path: "/events", icon: "calendar", label: "nav.events", match: (p) => p.startsWith("/events") },
  { path: "/sermons", icon: "mic", label: "nav.sermons", match: (p) => p.startsWith("/sermons") },
  { path: "/gallery", icon: "image", label: "nav.gallery", match: (p) => p.startsWith("/gallery") },
  { path: "/church", icon: "church", label: "nav.church", match: (p) => p.startsWith("/church") },
];

let shell = null;
let alternates = null; // { base: "/news/", map: { fr: "slug-fr", en: "slug-en" } }

// Compte du membre : « Rejoindre » pour un visiteur, ses initiales une fois connecté (docs/MEMBERS.md).
let accountBtn = null;
function paintAccount() {
  if (!accountBtn) return;
  const m = currentMember();
  const signedIn = Boolean(m) || hasAccount();
  accountBtn.href = signedIn ? "#/me" : "#/join";
  const label = t(signedIn ? "member.account" : "member.join");
  accountBtn.setAttribute("aria-label", label);
  accountBtn.title = label;
  accountBtn.replaceChildren(m ? h("span", { class: "account-btn__initials" }, `${m.firstName[0] ?? ""}${m.lastName[0] ?? ""}`.toUpperCase()) : icon(signedIn ? "user" : "userPlus", { size: 20 }));
}
function accountButton() {
  accountBtn = h("a", { class: "theme-btn account-btn" });
  paintAccount();
  return accountBtn;
}
onMemberChange(paintAccount);

function build() {
  const lang = h("div", { class: "lang", role: "group", "aria-label": t("nav.language") }, LANGUAGES.map((l) =>
    h("button", { type: "button", class: ["lang__btn", l === getLang() && "is-active"], "aria-pressed": String(l === getLang()), onClick: () => setLang(l) }, l.toUpperCase())));
  const themeLabel = () => t(getTheme() === "dark" ? "nav.lightMode" : "nav.darkMode");
  const theme = h("button", { type: "button", class: "theme-btn", "aria-label": themeLabel(), title: themeLabel() }, icon(getTheme() === "dark" ? "sun" : "moon", { size: 20 }));
  theme.addEventListener("click", () => {
    toggleTheme();
    theme.replaceChildren(icon(getTheme() === "dark" ? "sun" : "moon", { size: 20 }));
    theme.setAttribute("aria-label", themeLabel());
    theme.title = themeLabel();
  });
  const header = h("header", { class: "topbar" },
    h("a", { href: "#/", class: "brand", "aria-label": t("app.church") },
      h("span", { class: "brand__logo" }, h("img", { src: "assets/icon-96.png", alt: "", width: 36, height: 36 })),
      h("span", { class: "brand__text" }, h("strong", {}, t("app.church")), h("small", {}, t("app.slogan")))),
    h("div", { class: "topbar__end" }, theme, lang, accountButton()));
  const tabs = h("nav", { class: "tabs", "aria-label": t("nav.main") });
  const main = h("main", { class: "main", id: "main", tabindex: "-1" });
  // Hors connexion : bandeau discret ; le service worker sert les pages déjà ouvertes (docs/PUBLIC_SITE.md §6).
  const offline = h("p", { class: "offline-bar", role: "status", hidden: true }, icon("wifiOff", { size: 18 }), t("pwa.offline"));
  onConnectivity((online) => (offline.hidden = online));
  const root = h("div", { class: "app" }, h("a", { href: "#main", class: "skip-link", onClick: (e) => { e.preventDefault(); main.focus(); } }, t("nav.skip")), header, tabs, offline, main);
  return { root, tabs, main };
}

function renderTabs(path) {
  mount(shell.tabs, h("ul", {}, TABS.map((tab) => {
    const active = tab.match(path);
    return h("li", {}, h("a", { href: `#${tab.path}`, class: ["tabs__link", active && "is-active"], "aria-current": active ? "page" : null },
      icon(tab.icon, { size: 22 }), h("span", {}, t(tab.label))));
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
