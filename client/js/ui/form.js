import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";

// Champs des écrans de compte (docs/MEMBERS.md) : libellé au-dessus, aide et erreur sous le champ, reliés par aria-describedby.
let seq = 0;

export function field({ name, label, type = "text", value = "", hint = null, ...attrs }) {
  const id = `f-${name}-${++seq}`;
  const error = h("p", { class: "field__error", id: `${id}-error`, hidden: true });
  const help = hint ? h("small", { class: "field__hint", id: `${id}-hint` }, hint) : null;
  const input = h("input", { id, name, type, value, class: "input", "aria-describedby": [help && `${id}-hint`, `${id}-error`].filter(Boolean).join(" "), ...attrs });
  return h("div", { class: "field", dataset: { field: name } }, h("label", { for: id, class: "field__label" }, label), type === "password" ? reveal(input) : input, help, error);
}

// Mot de passe : bouton « œil » pour afficher ou masquer ce qui est tapé.
export function reveal(input) {
  const button = h("button", { type: "button", class: "reveal__btn", "aria-label": t("form.showPassword"), "aria-pressed": "false" }, icon("eye", { size: 20 }));
  button.addEventListener("click", () => {
    const shown = input.type === "password";
    input.type = shown ? "text" : "password";
    button.setAttribute("aria-pressed", String(shown));
    button.setAttribute("aria-label", t(shown ? "form.hidePassword" : "form.showPassword"));
    button.replaceChildren(icon(shown ? "eyeOff" : "eye", { size: 20 }));
    input.focus();
  });
  return h("div", { class: "reveal" }, input, button);
}

// Interrupteur (case à cocher stylée) avec texte d'aide.
export function toggle({ name, label, checked, help = null, onChange = null }) {
  const input = h("input", { type: "checkbox", name, checked, class: "switch__input", onChange: onChange ? (e) => onChange(e.target.checked, e.target) : null });
  return h("label", { class: "switch" }, input, h("span", { class: "switch__track", "aria-hidden": "true" }),
    h("span", { class: "switch__text" }, h("strong", {}, label), help ? h("small", {}, help) : null));
}

export const values = (form) => Object.fromEntries(new FormData(form));

// Erreurs de l'API : sous chaque champ concerné ; sinon (ou en plus) un bandeau en tête du formulaire.
export function showErrors(form, err) {
  clearErrors(form);
  let placed = false;
  for (const { field: name, message } of err?.errors ?? []) {
    const box = form.querySelector(`[data-field="${name}"]`);
    if (!box) continue;
    const p = box.querySelector(".field__error");
    p.textContent = message;
    p.hidden = false;
    box.querySelector("input")?.setAttribute("aria-invalid", "true");
    if (!placed) box.querySelector("input")?.focus();
    placed = true;
  }
  if (!placed) {
    form.prepend(h("p", { class: "form__alert", role: "alert" }, icon("alert", { size: 18 }), err?.message ?? t("errors.generic")));
  }
}

export function clearErrors(form) {
  form.querySelectorAll(".form__alert").forEach((el) => el.remove());
  form.querySelectorAll(".field__error").forEach((el) => {
    el.hidden = true;
    el.textContent = "";
  });
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
}

// Envoi d'un formulaire : bouton occupé pendant l'appel, erreurs affichées, jamais deux envois à la fois.
export function onSubmit(form, action) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = form.querySelector("button[type=submit]");
    if (button?.classList.contains("is-loading")) return;
    clearErrors(form);
    button?.classList.add("is-loading");
    button && (button.disabled = true);
    try {
      await action(values(form));
    } catch (err) {
      showErrors(form, err);
    } finally {
      button?.classList.remove("is-loading");
      button && (button.disabled = false);
    }
  });
  return form;
}
