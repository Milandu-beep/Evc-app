import { h } from "./ui/dom.js";
import { icon } from "./ui/icons.js";
import { configure, page } from "./ui/layout.js";
import { spinner } from "./ui/table.js";
import { toast } from "./ui/toast.js";
import { t, onLangChange } from "./core/i18n.js";
import { route, setGuard, setNotFound, start, resolve, navigate, current } from "./core/router.js";
import * as session from "./core/session.js";
import { followSystem } from "./core/theme.js";
import * as api from "./core/api.js";
import { CONTENT_MODULES } from "./modules/content.js";
import { notifications } from "./modules/notifications.js";
import { renderLogin } from "./pages/login.js";
import { renderDashboard } from "./pages/dashboard.js";
import { renderList } from "./pages/resourceList.js";
import { renderEdit } from "./pages/resourceEdit.js";
import { renderAccount } from "./pages/account.js";
import { renderAdminList, renderAdminEdit } from "./pages/admins.js";
import { renderSettings } from "./pages/settings.js";
import { renderMembers } from "./pages/members.js";
import { renderComments } from "./pages/comments.js";
import { formModal } from "./ui/modal.js";
import { createForm } from "./ui/form.js";

// Démarrage de l'interface d'administration (docs/ADMIN_FRONTEND.md).
const MODULES = [...CONTENT_MODULES, notifications];
let returnTo = null; // page demandée avant la connexion
let pendingNotice = null; // message à afficher sur le prochain écran de connexion (session expirée)

configure({
  nav: [
    { path: "/", label: "dashboard.title", icon: "dashboard" },
    ...MODULES.map((m) => ({ path: `/${m.route}`, label: `modules.${m.key}.title`, icon: m.icon, permission: m.permission })),
    { path: "/admins", label: "modules.admins.title", icon: "shield", superAdmin: true },
    { path: "/members", label: "members.title", icon: "users", superAdmin: true },
    { path: "/comments", label: "comments.title", icon: "chat", superAdmin: true },
    { path: "/settings", label: "settings.title", icon: "church", superAdmin: true },
    { path: "/account", label: "nav.account", icon: "user" },
  ],
  logout: async () => {
    await api.logout();
    showLogin({ type: "success", text: t("auth.loggedOut") });
  },
});

function showLogin(notice = null) {
  notice ??= pendingNotice;
  pendingNotice = null;
  renderLogin({
    notice,
    onSuccess: () => {
      const target = returnTo && returnTo !== "/login" ? returnTo : "/";
      returnTo = null;
      navigate(target, { replace: true });
    },
  });
  if (current().path !== "/login") window.history.replaceState(null, "", "#/login");
}

// Garde : connexion requise ; permission du module ; Super Admin pour la gestion des comptes.
setGuard(async (r) => {
  if (r.meta.public) return true;
  if (!session.isAuthenticated()) {
    returnTo = `${current().path}${window.location.hash.includes("?") ? `?${window.location.hash.split("?")[1]}` : ""}`;
    showLogin();
    return false;
  }
  if ((r.meta.permission && !session.can(r.meta.permission)) || (r.meta.superAdmin && !session.isSuperAdmin())) {
    page({ title: t("errors.forbiddenTitle"), content: h("div", { class: "card empty empty--error" }, icon("ban", { size: 32 }), h("p", {}, t("errors.forbidden")), h("a", { href: "#/", class: "btn btn--outline" }, t("nav.home"))) });
    return false;
  }
  return true;
});

route("/login", () => (session.isAuthenticated() ? navigate("/", { replace: true }) : showLogin()), { public: true });
route("/", renderDashboard);
route("/account", () => renderAccount({ onLoggedOutEverywhere: () => { session.close("logout"); showLogin({ type: "success", text: t("account.loggedOutEverywhere") }); } }));
route("/admins", (p, q) => renderAdminList(q), { superAdmin: true });
route("/admins/:id", ({ id }) => renderAdminEdit(id), { superAdmin: true });
route("/settings", () => renderSettings(), { superAdmin: true });
route("/members", (p, q) => renderMembers(q), { superAdmin: true });
route("/comments", (p, q) => renderComments(q), { superAdmin: true });

for (const mod of MODULES) {
  route(`/${mod.route}`, (p, q) => renderList(mod, q, mod === notifications ? [testNotificationButton()] : []), { permission: mod.permission });
  route(`/${mod.route}/:id`, ({ id }) => renderEdit(mod, id), { permission: mod.permission });
}

setNotFound(() => {
  if (!session.isAuthenticated()) return showLogin();
  page({ title: t("errors.notFoundTitle"), content: h("div", { class: "card empty" }, icon("search", { size: 32 }), h("p", {}, t("errors.notFound")), h("a", { href: "#/", class: "btn btn--outline" }, t("nav.home"))) });
});

// Notification de test (API : POST /admin/notifications/test), envoyée tout de suite aux administrateurs.
function testNotificationButton() {
  const button = h("button", { type: "button", class: "btn btn--outline" }, icon("send", { size: 18 }), t("notifications.test"));
  button.addEventListener("click", async () => {
    const form = createForm({ sections: [{ fields: [
      { name: "language", type: "select", label: "fields.language", options: [{ value: "fr", labelKey: "languages.fr" }, { value: "en", labelKey: "languages.en" }], emptyLabel: "notifications.bothLanguages" },
      { name: "title", type: "text", label: "fields.title", max: 80, wide: true, help: "help.testDefault" },
      { name: "message", type: "text", label: "fields.message", max: 240, wide: true },
    ] }] });
    const sent = await formModal({
      title: t("notifications.test"),
      description: t("notifications.testHelp"),
      form,
      submitLabel: t("actions.send"),
      submit: (v) => api.post("/admin/notifications/test", Object.fromEntries(Object.entries(v).filter(([, x]) => x))),
    });
    if (sent?.id) {
      toast(t("notifications.testSent"));
      navigate(`/notifications/${sent.id}`);
    }
  });
  return button;
}

// Session fermée côté serveur (expirée, déconnectée ailleurs, compte désactivé) : retour à la connexion.
session.onChange((type, reason) => {
  if (type === "close" && reason === "expired") {
    returnTo = current().path;
    pendingNotice = { type: "warning", text: t("auth.expired") };
    if (document.querySelector(".app")) showLogin();
  }
});

// Changement de langue : la page courante est redessinée dans la nouvelle langue.
onLangChange(() => (current().path === "/login" || !session.isAuthenticated() ? null : resolve()));

// Démarrage : une session de l'onglet est reprise grâce au jeton de rafraîchissement.
async function boot() {
  const app = document.getElementById("app");
  app.replaceChildren(h("div", { class: "boot" }, h("img", { src: "assets/icon-96.png", alt: "", width: 72, height: 72, class: "boot__logo" }), spinner()));
  if (session.refreshToken()) {
    try {
      await api.refreshSession();
    } catch {
      /* session expirée : écran de connexion */
    }
  }
  followSystem();
  start();
}

boot();
