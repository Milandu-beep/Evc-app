import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";

// Panneau qui monte du bas de l'écran (commentaires, menu), façon application mobile : fond assombri, poignée, défilement
// propre au panneau. Échap, le fond ou le bouton × ferment ; le focus revient à l'élément qui l'a ouvert.
// Sur grand écran, le panneau devient une fenêtre centrée. Retourne { el, body, footer, close }.
export function openSheet({ title, opener = null, className = "", onClose = null } = {}) {
  const body = h("div", { class: "sheet__body" });
  const footer = h("div", { class: "sheet__footer" });
  const titleId = `sheet-${Math.random().toString(36).slice(2, 8)}`;
  const panel = h("div", { class: ["sheet__panel", className], role: "dialog", "aria-modal": "true", "aria-labelledby": titleId },
    h("div", { class: "sheet__grab", "aria-hidden": "true" }),
    h("div", { class: "sheet__head" },
      h("h2", { class: "sheet__title", id: titleId }, title),
      h("button", { type: "button", class: "sheet__close", "aria-label": t("common.close"), title: t("common.close"), onClick: () => close() }, icon("x", { size: 22 }))),
    body, footer);
  const root = h("div", { class: "sheet" }, h("div", { class: "sheet__backdrop", onClick: () => close() }), panel);
  let closed = false;
  const onKey = (e) => e.key === "Escape" && close();
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey);
    root.classList.add("is-closing");
    const finish = () => {
      root.remove();
      if (!document.querySelector(".sheet, .viewer")) document.body.classList.remove("no-scroll");
      opener?.focus?.({ preventScroll: true });
      onClose?.();
    };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (motion) finish();
    else setTimeout(finish, 180);
  }
  // Glisser la poignée vers le bas ferme le panneau (au-delà de 90 px).
  let startY = null;
  panel.addEventListener("touchstart", (e) => {
    startY = body.scrollTop <= 0 ? e.touches[0].clientY : null;
  }, { passive: true });
  panel.addEventListener("touchmove", (e) => {
    if (startY === null) return;
    const dy = Math.max(0, e.touches[0].clientY - startY);
    panel.style.transform = dy ? `translateY(${dy}px)` : "";
  }, { passive: true });
  panel.addEventListener("touchend", (e) => {
    if (startY === null) return;
    const dy = e.changedTouches[0].clientY - startY;
    startY = null;
    panel.style.transform = "";
    if (dy > 90) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.classList.add("no-scroll");
  document.body.append(root);
  requestAnimationFrame(() => panel.querySelector(".sheet__close").focus({ preventScroll: true }));
  window.addEventListener("hashchange", close, { once: true });
  return { el: root, body, footer, close };
}
