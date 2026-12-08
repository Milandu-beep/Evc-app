import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { avatar } from "../ui/avatar.js";
import { page } from "../ui/layout.js";
import { createForm } from "../ui/form.js";
import { confirm } from "../ui/modal.js";
import { spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as session from "../core/session.js";
import * as api from "../core/api.js";
import * as push from "../core/push.js";

// Mon compte (docs/AUTH.md §2) : informations personnelles (nom, téléphone, email, photo), rôle et permissions, sessions ouvertes, changement de mot de passe, déconnexion partout.
const browserOf = (ua) => {
  if (!ua) return "—";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  return [browser, os].filter(Boolean).join(" · ") || ua.slice(0, 60);
};

// Notifications push sur cet appareil (notifications de test, audience ADMINS) : état, puis Activer / Désactiver.
function pushCard() {
  const host = h("div", { class: "push-device" });
  const render = async () => {
    mount(host, spinner());
    const state = await push.status();
    const action = state === "on"
      ? h("button", { type: "button", class: "btn btn--ghost", onClick: () => run(push.disable, "account.pushOff") }, icon("bell", { size: 18 }), t("account.pushDisable"))
      : state === "off" ? h("button", { type: "button", class: "btn btn--primary", onClick: () => run(push.enable, "account.pushOn") }, icon("bell", { size: 18 }), t("account.pushEnable")) : null;
    mount(host, h("p", { class: "muted" }, t(`account.push.${state}`)), action ? h("div", { class: "form__footer" }, action) : null);
  };
  const run = async (fn, done) => {
    try {
      if ((await fn()) === false) toast(t("account.push.denied"));
      else toast(t(done));
    } catch (err) {
      toastError(err);
    }
    render();
  };
  render();
  return h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("bell", { size: 18 }), t("account.pushTitle")), host);
}

export function renderAccount({ onLoggedOutEverywhere }) {
  const admin = session.admin();
  const sessionsHost = h("div", {}, spinner());

  async function loadSessions() {
    try {
      const sessions = await api.get("/auth/sessions");
      mount(sessionsHost, h("ul", { class: "session-list" }, sessions.map((s) => h("li", { class: ["session-list__item", s.current && "is-current"] },
        icon("monitor"),
        h("div", { class: "session-list__text" },
          h("p", {}, h("strong", {}, browserOf(s.userAgent)), s.current ? h("span", { class: "badge badge--primary" }, t("account.thisSession")) : null),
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

  // Photo de profil : envoyée et associée en un seul appel (POST /auth/me/photo), même sans permission de module.
  const photoInput = h("input", { id: "account-photo", type: "file", class: "visually-hidden", accept: "image/jpeg,image/png,image/webp" });
  const photoStatus = h("span", { class: "upload__status", "aria-live": "polite" });
  const photoActions = h("div", { class: "profile-photo__actions" },
    h("label", { class: "btn btn--outline btn--small", for: "account-photo" }, icon("upload", { size: 16 }), t("account.changePhoto")),
    admin.photo ? h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: async (e) => {
      e.currentTarget.disabled = true;
      try {
        session.updateProfile(await api.patch("/auth/me", { photoId: null }));
        toast(t("account.photoRemoved"));
        rerender();
      } catch (err) {
        toastError(err);
        e.currentTarget.disabled = false;
      }
    } }, icon("trash", { size: 16 }), t("account.removePhoto")) : null,
    photoStatus);
  photoInput.addEventListener("change", async () => {
    const file = photoInput.files?.[0];
    photoInput.value = "";
    if (!file) return;
    const data = new FormData();
    data.append("file", file);
    photoStatus.textContent = t("account.uploading");
    try {
      session.updateProfile(await api.upload("/auth/me/photo", data));
      toast(t("account.photoSaved"));
      rerender();
    } catch (err) {
      photoStatus.textContent = "";
      toastError(err);
    }
  });
  const photoBlock = h("div", { class: "profile-photo" }, avatar(admin, { size: "xl" }),
    h("div", {}, h("p", { class: "field__label" }, t("fields.profilePhoto")), photoActions, h("p", { class: "field__help" }, t("help.profilePhoto"))), photoInput);

  const profile = createForm({ sections: [{ fields: [
    { name: "firstName", type: "text", label: "fields.firstName", required: true, max: 80, autocomplete: "given-name" },
    { name: "lastName", type: "text", label: "fields.lastName", required: true, max: 80, autocomplete: "family-name" },
    { name: "phone", type: "tel", label: "fields.phone", max: 30, help: "help.phone", autocomplete: "tel" },
    { name: "email", type: "email", label: "fields.email", required: true, max: 254, autocomplete: "email" },
    { name: "emailPassword", type: "password", label: "fields.currentPassword", help: "help.emailChange", autocomplete: "current-password", wide: true },
  ] }] });
  profile.set(admin);
  const profileButton = h("button", { type: "submit", class: "btn btn--primary", form: profile.id }, icon("check", { size: 18 }), t("account.saveProfile"));
  profile.onSubmit(async (v) => {
    const body = {};
    for (const key of ["firstName", "lastName", "phone"]) if (v[key] !== (admin[key] ?? null)) body[key] = v[key];
    if (v.email && v.email.toLowerCase() !== admin.email) Object.assign(body, { email: v.email, currentPassword: v.emailPassword ?? "" });
    if (!Object.keys(body).length) return toast(t("messages.noChanges"), "info");
    let updated;
    try {
      updated = await api.patch("/auth/me", body);
    } catch (err) {
      // 403 : mot de passe actuel absent ou incorrect pour changer d'email.
      if (err?.status === 403) return profile.setErrors([{ field: "emailPassword", message: err.message }], err.message);
      if (err?.errors?.length) return profile.setErrors(err.errors.map((e) => (e.field === "currentPassword" ? { ...e, field: "emailPassword" } : e)), err.message);
      throw err;
    }
    session.updateProfile(updated);
    toast(t("account.profileSaved"));
    rerender();
  }, profileButton);
  const rerender = () => renderAccount({ onLoggedOutEverywhere });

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
        h("h2", { class: "card__title" }, icon("user", { size: 18 }), t("account.personal")),
        photoBlock, profile.el, h("div", { class: "form__footer" }, profileButton)),
      h("section", { class: "card" },
        h("h2", { class: "card__title" }, icon("shield", { size: 18 }), t("account.access")),
        h("dl", { class: "meta" },
          h("dt", {}, t("fields.role")), h("dd", {}, badge(admin.role, "role")),
          h("dt", {}, t("fields.permissions")), h("dd", { class: "cell-badges" }, admin.permissions.length ? admin.permissions.map((p) => h("span", { class: "badge badge--neutral" }, code("permission", p))) : t("account.noPermission")))),
      h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("key", { size: 18 }), t("account.password")), pwd.el, h("div", { class: "form__footer" }, pwdButton)),
      pushCard(),
      h("section", { class: "card account__sessions" },
        h("div", { class: "card__header" }, h("h2", { class: "card__title" }, icon("monitor", { size: 18 }), t("account.sessions")), logoutAll),
        h("p", { class: "muted" }, t("account.sessionsHelp")),
        sessionsHost)),
  });
  loadSessions();
}
