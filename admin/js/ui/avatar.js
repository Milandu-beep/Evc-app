import { h } from "./dom.js";

// Avatar d'un administrateur : sa photo de profil, à défaut ses initiales (docs/ADMIN_FRONTEND.md).
export function avatar(person, { size = null, className = "user-chip__avatar" } = {}) {
  const initials = `${person?.firstName?.[0] ?? ""}${person?.lastName?.[0] ?? ""}`.toUpperCase();
  const src = person?.photo?.thumbnailUrl ?? person?.photo?.url ?? null;
  return h("span", { class: [className, size && `avatar--${size}`], "aria-hidden": "true" },
    src ? h("img", { src, alt: "", loading: "lazy", decoding: "async" }) : initials);
}
