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

// Image hébergée, nette sur tous les écrans : le navigateur choisit dans srcset la largeur adaptée à l'écran et à sa densité
// de pixels (sizes : place occupée dans la page). Dimensions réservées (pas de saut), aperçu flou pendant le chargement.
export const SIZES = { feed: "(min-width: 720px) 680px, 100vw", tile: "(min-width: 720px) 220px, 50vw", thumb: "(min-width: 720px) 170px, 34vw" };
export function picture(file, { alt = "", thumb = true, className = "media", eager = false, sizes = SIZES.feed } = {}) {
  if (!file) return null;
  const src = (thumb && !file.srcset && file.thumbnailUrl) || file.url;
  const ratio = file.width && file.height ? `${file.width} / ${file.height}` : null;
  const img = h("img", {
    src, alt, class: [className, file.placeholderUrl && "is-loading-img"], loading: eager ? "eager" : "lazy", decoding: "async", fetchpriority: eager ? "high" : null,
    srcset: file.srcset ?? null, sizes: file.srcset ? sizes : null,
    width: file.width ?? null, height: file.height ?? null,
    style: { ...(ratio && { aspectRatio: ratio }), ...(file.placeholderUrl && { backgroundImage: `url("${file.placeholderUrl}")` }) },
  });
  if (file.placeholderUrl) {
    const done = () => {
      img.classList.remove("is-loading-img");
      img.style.backgroundImage = "";
    };
    if (img.complete) done();
    else img.addEventListener("load", done, { once: true });
  }
  return img;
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

// En-tête de publication façon fil d'actualités : logo de l'église (vers sa page), nom, type, date et « public ».
export function postHeader({ kind, date, badge = null }) {
  return h("div", { class: "post__head" },
    h("a", { href: "#/church", class: "post__avatar-link", "aria-label": t("app.church") }, h("img", { src: "assets/icon-96.png", alt: "", class: "post__avatar", width: 40, height: 40 })),
    h("div", { class: "post__who" },
      h("a", { href: "#/church", class: "post__name" }, t("app.church")),
      h("span", { class: "post__meta" }, h("span", { class: "post__kind" }, t(`kinds.${kind}`)), date ? ` · ${relative(date)} · ` : " · ", icon("globe", { size: 12 }))),
    badge ? h("span", { class: "badge badge--accent" }, badge) : null);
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
      delete btn.dataset.failed;
    } catch (err) {
      btn.dataset.failed = "1"; // plus de chargement automatique : la personne réessaie elle-même
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
    }
  });
  return btn;
}

// Défilement continu : le bouton « Voir plus » se déclenche tout seul quand il arrive à l'écran (il reste cliquable).
export function autoMore(btn) {
  if (!("IntersectionObserver" in window)) return btn;
  const io = new IntersectionObserver((entries) => {
    if (!btn.isConnected) return io.disconnect();
    if (!entries.some((e) => e.isIntersecting) || btn.disabled || btn.dataset.failed) return;
    btn.click();
    // Après le chargement, on observe à nouveau : si le bouton est encore visible, la page suivante suit.
    const again = () => (btn.disabled ? setTimeout(again, 150) : btn.isConnected && !btn.dataset.failed && (io.unobserve(btn), io.observe(btn)));
    setTimeout(again, 150);
  }, { rootMargin: "600px 0px" });
  io.observe(btn);
  return btn;
}

export const pageHeader = (title, back = null) => h("div", { class: "page-head" },
  back ? h("a", { href: back, class: "icon-btn", "aria-label": t("common.back"), title: t("common.back") }, icon("chevronLeft")) : null,
  h("h1", {}, title));
