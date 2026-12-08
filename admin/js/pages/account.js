import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { page } from "../ui/layout.js";
import { createForm } from "../ui/form.js";
import { confirm } from "../ui/modal.js";
import { spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as session from "../core/session.js";
import * as api from "../core/api.js";

// Mon compte (docs/AUTH.md §2) : profil et permissions, sessions ouvertes, changement de mot de passe, déconnexion partout.
const browserOf = (ua) => {
  if (!ua) return "—";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  return [browser, os].filter(Boolean).join(" · ") || ua.slice(0, 60);
};

export function renderAccount({ onLoggedOutEverywhere }) {
  const admin = session.admin();
  const sessionsHost = h("div", {}, spinner());

  async function loadSessions() {
    try {
      const sessions = await api.get("/auth/sessions");
      mount(sessionsHost, h("ul", { class: "session-list" }, sessions.map((s) => h("li", { class: ["session-list__item", s.current && "is-current"] },
        icon("monitor"),
        h("div", { class: "session-list__text" },
          h("p", {}, h("strong", {}, browserOf(s.userAgent)), s.current ? h("span", { class: "badge badge--gold" }, t("account.thisSession")) : null),
          h("p", { class: "muted" }, t("account.sessionMeta", { created: fmt.dateTime(s.createdAt), used: fmt.dateTime(s.lastUsedAt) }), s.ipAddress ? ` · ${s.ipAddress}` : "")),
        s.current ? null : h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: async (e) => {
          e.currentTarget.disabled = true;
          try {
            await api.del(`/auth/sessions/${s.id}`);
            toast(t("account.sessionClosed"));
          } catch (err) {
            toastError(err);
          }
          loadSessions();
        } }, icon("x", { size: 16 }), t("account.closeSession"))))));
    } catch (err) {
      mount(sessionsHost, h("p", { class: "empty--error" }, err.message));
    }
  }

  const pwd = createForm({ sections: [{ fields: [
    { name: "currentPassword", type: "password", label: "fields.currentPassword", required: true, autocomplete: "current-password" },
    { name: "newPassword", type: "password", label: "fields.newPassword", required: true, minLength: 10, autocomplete: "new-password", help: "help.password" },
    { name: "confirmPassword", type: "password", label: "fields.confirmPassword", required: true, autocomplete: "new-password" },
  ] }] });
  const pwdButton = h("button", { type: "submit", class: "btn btn--primary", form: pwd.id }, icon("key", { size: 18 }), t("account.changePassword"));
  pwd.onSubmit(async (v) => {
    if (v.newPassword !== v.confirmPassword) return pwd.setErrors([{ field: "confirmPassword", message: t("errors.passwordMismatch") }]);
    let sessionsClosed;
    try {
      ({ sessionsClosed } = await api.patch("/auth/password", { currentPassword: v.currentPassword, newPassword: v.newPassword }));
    } catch (err) {
      // 403 : mot de passe actuel incorrect, affiché sous le champ concerné.
      if (err?.status === 403) return pwd.setErrors([{ field: "currentPassword", message: err.message }], err.message);
      throw err;
    }
    pwd.set({});
    toast(t("account.passwordChanged", { count: sessionsClosed }));
    loadSessions();
  }, pwdButton);

  const logoutAll = h("button", { type: "button", class: "btn btn--danger-outline" }, icon("logout", { size: 18 }), t("account.logoutAll"));
  logoutAll.addEventListener("click", async () => {
    if (!(await confirm({ title: t("account.logoutAll"), message: t("account.logoutAllHelp"), confirmLabel: t("account.logoutAll"), danger: true }))) return;
    try {
      await api.post("/auth/logout-all");
      onLoggedOutEverywhere();
    } catch (err) {
      toastError(err);
    }
  });

  page({
    title: t("nav.account"),
    breadcrumb: [{ label: t("nav.account") }],
    content: h("div", { class: "account" },
      h("section", { class: "card" },
        h("h2", { class: "card__title" }, icon("user", { size: 18 }), t("account.profile")),
        h("dl", { class: "meta" },
          h("dt", {}, t("fields.name")), h("dd", {}, `${admin.firstName} ${admin.lastName}`),
          h("dt", {}, t("fields.email")), h("dd", {}, admin.email),
          h("dt", {}, t("fields.role")), h("dd", {}, badge(admin.role, "role")),
          h("dt", {}, t("fields.permissions")), h("dd", { class: "cell-badges" }, admin.permissions.length ? admin.permissions.map((p) => h("span", { class: "badge badge--neutral" }, code("permission", p))) : t("account.noPermission")))),
      h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("key", { size: 18 }), t("account.password")), pwd.el, h("div", { class: "form__footer" }, pwdButton)),
      h("section", { class: "card account__sessions" },
        h("div", { class: "card__header" }, h("h2", { class: "card__title" }, icon("monitor", { size: 18 }), t("account.sessions")), logoutAll),
        h("p", { class: "muted" }, t("account.sessionsHelp")),
        sessionsHost)),
  });
  loadSessions();
}
