import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show, setAlternates, redirectToLanguage } from "../ui/layout.js";
import { spinner, errorState, picture, shareButton, pageHeader, moreButton, empty } from "../ui/components.js";
import { isCurrent } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Galerie : albums en grille ; un album = grille de miniatures, agrandissement au toucher (photo ou vidéo).
const albumTile = (a) => h("a", { href: `#/gallery/${a.slug}`, class: "tile" },
  h("span", { class: "tile__media" }, picture(a.cover, { alt: "" }) ?? icon("image", { size: 32 })),
  h("span", { class: "tile__text" }, h("strong", {}, a.title), h("small", {}, t("gallery.count", { count: a.itemCount }), a.date ? ` · ${fmt.day(a.date, { month: "short", year: "numeric" })}` : "")));

export async function renderAlbums(params, query, token) {
  show(t("nav.gallery"), pageHeader(t("nav.gallery")), spinner());
  let page = 1;
  let first;
  try {
    first = await api.get("/gallery/albums", { page, limit: 12 });
  } catch (err) {
    if (isCurrent(token)) show(t("nav.gallery"), pageHeader(t("nav.gallery")), errorState(err, () => renderAlbums(params, query, token)));
    return;
  }
  if (!isCurrent(token)) return;
  const grid = h("div", { class: "tiles" }, first.data.map(albumTile));
  const more = first.meta && first.meta.totalPages > 1 ? moreButton(async () => {
    const next = await api.get("/gallery/albums", { page: ++page, limit: 12 });
    grid.append(...next.data.map(albumTile));
    return page < next.meta.totalPages;
  }) : null;
  show(t("nav.gallery"), pageHeader(t("nav.gallery")), first.data.length ? grid : empty(t("gallery.none")), more);
}

// Visionneuse plein écran : Échap ferme, flèches et boutons pour naviguer, le focus revient à la miniature.
function openViewer(items, index, opener) {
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
    caption.textContent = [it.title, `${i + 1} / ${items.length}`].filter(Boolean).join(" · ");
  }
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  };
  const btn = (name, label, fn, cls) => h("button", { type: "button", class: `viewer__btn ${cls}`, "aria-label": label, title: label, onClick: fn }, icon(name, { size: 26 }));
  const overlay = h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": t("gallery.viewer") },
    stage, caption,
    btn("x", t("common.close"), close, "viewer__close"),
    items.length > 1 ? btn("chevronLeft", t("common.previous"), () => go(-1), "viewer__prev") : null,
    items.length > 1 ? btn("chevronRight", t("common.next"), () => go(1), "viewer__next") : null);
  document.addEventListener("keydown", onKey);
  document.body.classList.add("no-scroll");
  document.body.append(overlay);
  render();
  overlay.querySelector(".viewer__close").focus();
}

export async function renderAlbum({ slug }, query, token) {
  show(t("kinds.album"), spinner());
  let page = 1;
  let body;
  try {
    body = await api.getBySlug(`/gallery/albums/${encodeURIComponent(slug)}`, { page, limit: 30 });
  } catch (err) {
    if (isCurrent(token)) show(t("kinds.album"), pageHeader(t("kinds.album"), "#/gallery"), errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  const a = body.data;
  if (redirectToLanguage("/gallery/", a)) return;
  setAlternates("/gallery/", a.alternates);
  const items = [...a.items];
  const thumb = (it, index) => h("button", { type: "button", class: "thumb", "aria-label": it.altText ?? t("gallery.open"), onClick: (e) => openViewer(items, index, e.currentTarget) },
    h("img", { src: it.thumbnailUrl ?? it.url, alt: "", loading: "lazy", decoding: "async" }),
    it.type === "VIDEO" ? h("span", { class: "thumb__badge" }, icon("play", { size: 16 })) : null);
  const grid = h("div", { class: "thumbs" }, items.map(thumb));
  const more = body.meta && body.meta.totalPages > 1 ? moreButton(async () => {
    const next = await api.get(`/gallery/albums/${encodeURIComponent(a.slug)}`, { page: ++page, limit: 30, lang: a.language });
    const start = items.length;
    items.push(...next.data.items);
    grid.append(...next.data.items.map((it, k) => thumb(it, start + k)));
    return page < next.meta.totalPages;
  }) : null;
  show(a.title,
    pageHeader(t("kinds.album"), "#/gallery"),
    h("section", { class: "card post post--full" },
      h("h1", { class: "post__title post__title--big" }, a.title),
      h("p", { class: "post__facts" }, a.date ? h("span", {}, icon("calendar", { size: 16 }), fmt.day(a.date)) : null, h("span", {}, icon("image", { size: 16 }), t("gallery.count", { count: a.itemCount })),
        a.linkedEvent ? h("a", { href: `#/events/${a.linkedEvent.slug}` }, icon("calendar", { size: 16 }), a.linkedEvent.title) : null),
      a.description ? h("p", { class: "post__text" }, a.description) : null,
      items.length ? grid : empty(t("gallery.emptyAlbum")),
      more,
      h("div", { class: "post__actions" }, shareButton(a.title, `/gallery/${a.slug}`))));
}
