import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";
import { share } from "./components.js";

// Visionneuse plein écran : Échap ferme, flèches et boutons pour naviguer, le focus revient à la miniature.
// shareOf(item) -> { title, path } ajoute un bouton « Partager » sous l'image (lien vers l'album ou la page).
export function openViewer(items, index, opener, { shareOf = null } = {}) {
  let i = index;
  const stage = h("div", { class: "viewer__stage" });
  const caption = h("p", { class: "viewer__caption" });
  const close = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    document.body.classList.remove("no-scroll");
    opener?.focus();
  };
  const go = (step) => {
    i = (i + step + items.length) % items.length;
    render();
  };
  function render() {
    const it = items[i];
    stage.replaceChildren(it.type === "VIDEO"
      ? h("video", { src: it.url, poster: it.thumbnailUrl ?? null, controls: true, autoplay: true, playsinline: true })
      : h("img", { src: it.url, alt: it.altText ?? "" }));
    caption.textContent = [it.title, items.length > 1 ? `${i + 1} / ${items.length}` : null].filter(Boolean).join(" · ");
  }
  const shareBtn = shareOf ? h("button", { type: "button", class: "viewer__share", onClick: () => share(shareOf(items[i])) }, icon("share", { size: 18 }), t("actions.share")) : null;
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  };
  const btn = (name, label, fn, cls) => h("button", { type: "button", class: `viewer__btn ${cls}`, "aria-label": label, title: label, onClick: fn }, icon(name, { size: 26 }));
  const overlay = h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": t("gallery.viewer") },
    stage, h("div", { class: "viewer__bar" }, caption, shareBtn),
    btn("x", t("common.close"), close, "viewer__close"),
    items.length > 1 ? btn("chevronLeft", t("common.previous"), () => go(-1), "viewer__prev") : null,
    items.length > 1 ? btn("chevronRight", t("common.next"), () => go(1), "viewer__next") : null);
  document.addEventListener("keydown", onKey);
  document.body.classList.add("no-scroll");
  document.body.append(overlay);
  render();
  overlay.querySelector(".viewer__close").focus();
}

