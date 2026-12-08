// Petits utilitaires d'interface. Tout texte dynamique passe par esc() ou textContent.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);

export function toast(message, type = "info", ms = 4500) {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  $("#toasts").append(el);
  setTimeout(() => el.remove(), ms);
}

export const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—";
export const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("fr-FR", { dateStyle: "medium" }) : "—";
export const fmtNumber = (n) => new Intl.NumberFormat("fr-FR").format(n ?? 0);
export function fmtBytes(b = 0) {
  const u = ["o", "Ko", "Mo", "Go"]; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(i ? 1 : 0)} ${u[i]}`;
}
