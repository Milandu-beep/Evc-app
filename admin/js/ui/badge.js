import { h } from "./dom.js";
import { code } from "../core/i18n.js";

// Badges d'état (UI_SYSTEM « Badges ») : la couleur suit la nature de l'état, le texte est traduit.
const TONES = {
  PUBLISHED: "success", SENT: "success", READY: "success", ACTIVE: "success",
  DRAFT: "neutral", INACTIVE: "neutral",
  SCHEDULED: "info", SENDING: "info", UPCOMING: "info", CURRENT: "primary",
  ARCHIVED: "muted", ENDED: "muted", PAST: "muted", DELETED: "muted",
  CANCELLED: "warning", FAILED: "danger",
  SUPER_ADMIN: "primary", ADMIN: "neutral",
};

export const badge = (value, group = "status", tone = null) =>
  h("span", { class: `badge badge--${tone ?? TONES[value] ?? "neutral"}` }, code(group, value));
