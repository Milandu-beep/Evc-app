import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";
import { relative } from "../core/format.js";

// Briques communes des écrans (docs/PUBLIC_SITE.md §1) : états de chargement, carte de publication, partage, toasts.

export const spinner = () => h("div", { class: "loader", role: "status" }, h("span", { class: "loader__dot" }), h("span", { class: "visually-hidden" }, t("common.loading")));

export const skeletonFeed = (n = 3) => h("div", { class: "feed", "aria-busy": "true" }, Array.from({ length: n }, () =>
  h("div", { class: "card card--skeleton", "aria-hidden": "true" }, h("div", { class: "sk sk--head" }), h("div", { class: "sk sk--line" }), h("div", { class: "sk sk--line sk--short" }), h("div", { class: "sk sk--media" }))));

export function errorState(err, retry) {
  return h("div", { class: "state state--error", role: "alert" }, icon("alert", { size: 28 }), h("p", {}, err?.message ?? t("errors.generic")),
    retry ? h("button", { type: "button", class: "btn btn--outline", onClick: retry }, icon("refresh", { size: 18 }), t("common.retry")) : null);
}

export const empty = (text) => h("div", { class: "state" }, h("p", {}, text));

// Image hébergée : miniature dans les listes, dimensions réservées (pas de saut à l'affichage), chargement différé.
export function picture(file, { alt = "", thumb = true, className = "media", eager = false } = {}) {
  if (!file) return null;
  const src = (thumb && file.thumbnailUrl) || file.url;
  const ratio = file.width && file.height ? `${file.width} / ${file.height}` : null;
  return h("img", { src, alt, class: className, loading: eager ? "eager" : "lazy", decoding: "async", width: file.width ?? null, height: file.height ?? null, style: ratio ? { aspectRatio: ratio } : null });
}

// Toast discret (copie du lien…)
let toastHost = null;
export function toast(text) {
  toastHost ??= document.body.appendChild(h("div", { class: "toasts", "aria-live": "polite" }));
  const el = h("div", { class: "toast" }, text);
  toastHost.append(el);
  setTimeout(() => el.remove(), 3000);
}

// Lien absolu d'un écran du site (#/news/…), pour le partage.
export const linkTo = (path) => `${window.location.origin}${window.location.pathname}#${path}`;

// Partage natif du téléphone (WhatsApp, Facebook…) ; sinon copie du lien.
export async function share({ title, path }) {
  const url = linkTo(path);
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t("share.copied"));
  } catch {
    toast(url);
  }
}

export const shareButton = (title, path) =>
  h("button", { type: "button", class: "action", onClick: () => share({ title, path }) }, icon("share", { size: 18 }), h("span", {}, t("actions.share")));

export const actionLink = (href, iconName, label) => h("a", { href, class: "action" }, icon(iconName, { size: 18 }), h("span", {}, label));

// En-tête de publication façon fil d'actualités : logo de l'église, nom, type et date.
export function postHeader({ kind, date, badge = null }) {
  return h("div", { class: "post__head" },
    h("img", { src: "assets/icon-96.png", alt: "", class: "post__avatar", width: 40, height: 40 }),
    h("div", { class: "post__who" },
      h("strong", {}, t("app.church")),
      h("span", { class: "post__meta" }, t(`kinds.${kind}`), date ? ` · ${relative(date)}` : "")),
    badge ? h("span", { class: "badge badge--accent" }, badge) : null);
}

// Carte de publication : { kind, date, title, text, media, href, actions[] ou footer (barre sociale), badge }
export function postCard({ kind, date, title, text, media = null, href, actions = [], footer = null, badge = null, extra = null }) {
  return h("article", { class: "card post" },
    postHeader({ kind, date, badge }),
    h("a", { href, class: "post__body" },
      h("h2", { class: "post__title" }, title),
      text ? h("p", { class: "post__text" }, text) : null,
      extra,
      media ? h("div", { class: "post__media" }, media) : null),
    footer ?? h("div", { class: "post__actions" }, actions));
}

// Bouton « Voir plus » : appelle load() puis se retire s'il n'y a plus rien à charger.
export function moreButton(load) {
  const btn = h("button", { type: "button", class: "btn btn--more" }, t("common.more"));
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.classList.add("is-loading");
    try {
      const hasMore = await load();
      if (!hasMore) btn.remove();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
    }
  });
  return btn;
}

export const pageHeader = (title, back = null) => h("div", { class: "page-head" },
  back ? h("a", { href: back, class: "icon-btn", "aria-label": t("common.back"), title: t("common.back") }, icon("chevronLeft")) : null,
  h("h1", {}, title));
