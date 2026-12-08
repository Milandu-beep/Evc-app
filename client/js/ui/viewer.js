import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";
import { share, toast } from "./components.js";
import * as social from "../core/social.js";
import * as member from "../core/member.js";
import { joinFirst } from "./social.js";

// Visionneuse plein écran : Échap ferme, flèches et boutons pour naviguer, le focus revient à la miniature.
// shareOf(item) -> { title, path } ajoute un bouton « Partager » sous l'image (lien vers l'album ou la page).
// social : « J'aime » sur chaque photo (cible PHOTO), compteur de partages (docs/SOCIAL.md).
export function openViewer(items, index, opener, { shareOf = null, social: withSocial = false } = {}) {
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
    if (likeBtn) social.watch("PHOTO", it.id, overlay, (s) => {
      if (items[i] !== it) return;
      likeBtn.classList.toggle("is-on", s.liked);
      likeBtn.setAttribute("aria-pressed", String(s.liked));
      likeCount.textContent = s.likes ? String(s.likes) : "";
    });
  }
  const likeCount = h("span", { class: "viewer__count" });
  const likeBtn = withSocial ? h("button", { type: "button", class: "viewer__share viewer__like", "aria-pressed": "false", "aria-label": t("social.like"), title: t("social.like"), onClick: async () => {
    if (!member.currentMember() && !member.hasAccount()) {
      close();
      return joinFirst();
    }
    try {
      await social.toggleLike("PHOTO", items[i].id);
    } catch (err) {
      toast(err.message);
    }
  } }, icon("thumbsUp", { size: 18 }), likeCount) : null;
  const shareBtn = shareOf ? h("button", { type: "button", class: "viewer__share", onClick: async () => {
    const it = items[i];
    await share(shareOf(it));
    if (withSocial) social.countShare("PHOTO", it.id);
  } }, icon("share", { size: 18 }), t("actions.share")) : null;
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  };
  const btn = (name, label, fn, cls) => h("button", { type: "button", class: `viewer__btn ${cls}`, "aria-label": label, title: label, onClick: fn }, icon(name, { size: 26 }));
  const overlay = h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": t("gallery.viewer") },
    stage, h("div", { class: "viewer__bar" }, caption, likeBtn, shareBtn),
    btn("x", t("common.close"), close, "viewer__close"),
    items.length > 1 ? btn("chevronLeft", t("common.previous"), () => go(-1), "viewer__prev") : null,
    items.length > 1 ? btn("chevronRight", t("common.next"), () => go(1), "viewer__next") : null);
  document.addEventListener("keydown", onKey);
  document.body.classList.add("no-scroll");
  document.body.append(overlay);
  render();
  overlay.querySelector(".viewer__close").focus();
}

