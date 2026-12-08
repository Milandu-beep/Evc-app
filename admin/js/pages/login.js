import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { bare } from "../ui/layout.js";
import { createForm } from "../ui/form.js";
import { t, getLang, setLang, LANGUAGES } from "../core/i18n.js";
import * as api from "../core/api.js";

// Écran de connexion. notice : message affiché au-dessus (session expirée, déconnexion).
export function renderLogin({ onSuccess, notice = null }) {
  const form = createForm({
    sections: [{ fields: [
      { name: "email", type: "email", label: "fields.email", required: true, autocomplete: "username", wide: true },
      { name: "password", type: "password", label: "fields.password", required: true, autocomplete: "current-password", wide: true },
    ] }],
  });
  const submit = h("button", { type: "submit", class: "btn btn--primary btn--block btn--large", form: form.id }, t("auth.signIn"));
  form.onSubmit(async ({ email, password }) => {
    if (!email || !password) return form.setErrors([...(!email ? [{ field: "email", message: t("errors.required") }] : []), ...(!password ? [{ field: "password", message: t("errors.required") }] : [])]);
    try {
      await api.login(email, password);
    } catch (err) {
      if (err.status === 401 || err.status === 429) return form.setErrors([], err.status === 401 ? t("auth.invalid") : err.message);
      throw err;
    }
    onSuccess();
  }, submit);

  const langs = h("div", { class: "login__langs", role: "group", "aria-label": t("nav.language") }, LANGUAGES.map((lang) =>
    h("button", { type: "button", class: ["chip", lang === getLang() && "is-active"], "aria-pressed": String(lang === getLang()), onClick: () => { setLang(lang); renderLogin({ onSuccess, notice }); } }, lang.toUpperCase())));

  document.title = `${t("auth.title")} · EVC Admin`;
  bare(h("main", { class: "login", id: "main" },
    h("div", { class: "login__panel" },
      h("div", { class: "login__brand" },
        h("img", { src: "assets/icon-96.png", alt: "Église Vie Céleste", class: "login__logo", width: 72, height: 72 }),
        h("img", { src: "assets/logo-slogan.png", alt: t("app.slogan"), class: "login__slogan", height: 72 })),
      h("h1", { class: "login__title" }, t("auth.title")),
      h("p", { class: "login__subtitle" }, t("auth.subtitle")),
      notice ? h("div", { class: `alert alert--${notice.type ?? "info"}`, role: "status" }, icon(notice.type === "warning" ? "alert" : "info"), h("p", {}, notice.text)) : null,
      form.el,
      submit,
      langs),
    h("p", { class: "login__footer" }, "Église Vie Céleste · ", t("app.slogan"))));
  form.fields.get("email").focus();
}
