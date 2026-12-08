import { h } from "./dom.js";
import { icon } from "./icons.js";

// Messages éphémères, coin supérieur droit (UI_SYSTEM « Toast »), annoncés aux lecteurs d'écran.
const ICONS = { success: "check", error: "alert", info: "info", warning: "alert" };
let region;

function ensureRegion() {
  if (!region || !region.isConnected) {
    region = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(region);
  }
  return region;
}

export function toast(message, type = "success", { timeout = 4000 } = {}) {
  const close = () => {
    item.classList.add("toast--leaving");
    setTimeout(() => item.remove(), 200);
  };
  const item = h(
    "div",
    { class: `toast toast--${type}`, role: type === "error" ? "alert" : null },
    icon(ICONS[type] ?? "info"),
    h("span", { class: "toast__text" }, message),
    h("button", { class: "icon-btn icon-btn--small", type: "button", "aria-label": "×", onClick: close }, icon("x", { size: 16 })),
  );
  ensureRegion().append(item);
  if (timeout) setTimeout(close, type === "error" ? timeout * 2 : timeout);
  return close;
}

export const toastError = (err) => toast(err?.message ?? String(err), "error");
