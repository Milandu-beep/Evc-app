import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";

// Fenêtre modale accessible : focus piégé, Échap pour fermer, focus rendu à l'élément d'origine.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openModal({ title, description = null, body = null, actions = [], size = "md", onClose = null }) {
  const previous = document.activeElement;
  const titleId = `modal-title-${Date.now()}`;
  let closed = false;

  const close = (result) => {
    if (closed) return;
    closed = true;
    overlay.classList.add("modal-overlay--leaving");
    document.removeEventListener("keydown", onKey, true);
    setTimeout(() => overlay.remove(), 200);
    previous?.focus?.();
    onClose?.(result);
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close(null);
    } else if (e.key === "Tab") {
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const dialog = h(
    "div",
    { class: `modal modal--${size}`, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId },
    h("header", { class: "modal__header" },
      h("h2", { class: "modal__title", id: titleId }, title),
      h("button", { class: "icon-btn", type: "button", "aria-label": t("common.close"), onClick: () => close(null) }, icon("x"))),
    description ? h("p", { class: "modal__description" }, description) : null,
    body ? h("div", { class: "modal__body" }, body) : null,
    actions.length ? h("footer", { class: "modal__actions" }, actions) : null,
  );
  const overlay = h("div", { class: "modal-overlay", onMousedown: (e) => e.target === overlay && close(null) }, dialog);
  document.body.append(overlay);
  document.addEventListener("keydown", onKey, true);
  // Focus immédiat (et non différé, pour ne pas voler la saisie) : premier champ du formulaire, sinon bouton par défaut.
  (dialog.querySelector("[autofocus]") ?? dialog.querySelector(`.modal__body :is(${FOCUSABLE})`) ?? dialog.querySelector(FOCUSABLE))?.focus();
  return { close, dialog };
}

// Confirmation : résout true / false.
export function confirm({ title, message, confirmLabel = t("common.confirm"), danger = false }) {
  return new Promise((resolve) => {
    const { close } = openModal({
      title,
      description: message,
      size: "sm",
      onClose: (result) => resolve(result === true),
      actions: [
        h("button", { class: "btn btn--ghost", type: "button", onClick: () => close(false) }, t("common.cancel")),
        h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, type: "button", autofocus: true, onClick: () => close(true) }, confirmLabel),
      ],
    });
  });
}

// Formulaire en fenêtre : fields = composants de ui/form.js ; submit(values) peut lever une ApiError (affichée sur les champs).
export function formModal({ title, description = null, form, submitLabel = t("common.save"), danger = false, submit }) {
  return new Promise((resolve) => {
    const button = h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, type: "submit", form: form.id }, submitLabel);
    const { close } = openModal({
      title,
      description,
      body: form.el,
      onClose: (result) => resolve(result ?? null),
      actions: [h("button", { class: "btn btn--ghost", type: "button", onClick: () => close(null) }, t("common.cancel")), button],
    });
    form.onSubmit(async (values) => {
      const result = await submit(values);
      close(result ?? true);
    }, button);
  });
}
