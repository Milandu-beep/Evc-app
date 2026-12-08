import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { picture, postHeader } from "../ui/components.js";
import { socialBar } from "../ui/social.js";
import { openViewer } from "../ui/viewer.js";
import { tintFrom } from "../ui/tint.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";

// Publications du fil, façon Facebook (docs/PUBLIC_SITE.md §2) : en-tête de l'église, texte court, grande image
// (un toucher l'affiche en grand), bandeau du titre aux couleurs de l'image, puis J'aime · Commenter · Partager.
// Une seule définition par type de contenu, réutilisée par le fil, la page Église et les listes.

// Image d'une publication : un toucher l'ouvre en plein écran (avec Partager vers la publication).
export function zoomable(file, { alt, title, path, className = "post__media", eager = false } = {}) {
  if (!file) return null;
  return h("button", { type: "button", class: [className, "zoom"], "aria-label": `${t("gallery.open")} : ${alt}`,
    onClick: (e) => openViewer([{ type: "PHOTO", url: file.url, altText: alt, title }], 0, e.currentTarget, { shareOf: () => ({ title, path }) }) },
  picture(file, { alt, eager, thumb: false }));
}

// Bandeau sous l'image : titre et détails, sur la couleur dominante de l'image quand elle est connue.
function band({ href, title, meta = null, lead = null, cover = null, cta = null }) {
  return tintFrom(cover, h("a", { href, class: "post__band" },
    lead,
    h("span", { class: "post__band-text" },
      h("strong", { class: "post__title" }, title),
      meta ? h("span", { class: "post__band-meta" }, meta) : null),
    cta ? h("span", { class: "post__cta" }, cta) : icon("chevronRight", { size: 20 })));
}

// Texte de la publication : 3 lignes, « Voir plus » déplie sur place.
function lead(text) {
  if (!text) return null;
  const p = h("p", { class: "post__text" }, text);
  const more = h("button", { type: "button", class: "post__more", hidden: true }, t("common.seeMore"));
  more.addEventListener("click", () => {
    p.classList.add("is-open");
    more.remove();
  });
  requestAnimationFrame(() => (more.hidden = p.scrollHeight <= p.clientHeight + 2));
  return h("div", { class: "post__lead" }, p, more);
}

const post = ({ kind, date, badge = null, className = null }, ...children) =>
  h("article", { class: ["card post", `post--${kind}`, className] }, postHeader({ kind, date, badge }), children);

const media = (file, title, path, { play = false, href = null } = {}) => {
  if (!file) return null;
  if (play) return h("a", { href, class: "post__media media-play", "aria-label": title }, picture(file, { alt: title, thumb: false }), h("span", { class: "media-play__btn" }, icon("play", { size: 28 })));
  return zoomable(file, { alt: title, title, path });
};

export function newsCard(n) {
  const path = `/news/${n.slug}`;
  return post({ kind: "news", date: n.publishedAt, badge: n.isFeatured ? t("badges.featured") : null },
    lead(n.excerpt),
    media(n.coverImage, n.title, path),
    band({ href: `#${path}`, title: n.title, cover: n.coverImage, cta: t("actions.read") }),
    socialBar({ type: "NEWS", id: n.id, title: n.title, path }));
}

export function sermonCard(s) {
  const path = `/sermons/${s.slug}`;
  const meta = [s.preacher?.name, s.durationSeconds ? fmt.duration(s.durationSeconds) : null].filter(Boolean).join(" · ");
  return post({ kind: "sermon", date: s.date, badge: s.isFeatured ? t("badges.featured") : null },
    lead(s.excerpt),
    media(s.cover, s.title, path, { play: true, href: `#${path}` }),
    band({ href: `#${path}`, title: s.title, meta, cover: s.cover, cta: t("actions.listen") }),
    socialBar({ type: "SERMON", id: s.id, title: s.title, path }));
}

export function albumCard(a) {
  const path = `/gallery/${a.slug}`;
  return post({ kind: "album", date: a.date },
    lead(a.description),
    a.cover ? h("a", { href: `#${path}`, class: "post__media" }, picture(a.cover, { alt: a.title, thumb: false }),
      h("span", { class: "post__count" }, icon("image", { size: 16 }), t("gallery.count", { count: a.itemCount }))) : null,
    band({ href: `#${path}`, title: a.title, cover: a.cover, cta: t("actions.viewAlbum") }),
    socialBar({ type: "ALBUM", id: a.id, title: a.title, path }));
}

const datebox = (iso) => {
  const d = fmt.badgeDate(iso);
  return h("span", { class: "datebox" }, h("small", {}, d.month), h("strong", {}, d.day));
};

// Événement publié, comme un événement Facebook : affiche, date en pastille, titre, heure et lieu. Rien de plus.
export function eventCard(e) {
  const path = `/events/${e.slug}`;
  const cancelled = e.state === "CANCELLED";
  const meta = [fmt.shortDateTime(e.startsAt), e.location].filter(Boolean).join(" · ");
  return post({ kind: "event", date: e.publishedAt, badge: cancelled ? t("events.cancelled") : e.isFeatured ? t("badges.featured") : null, className: cancelled && "is-cancelled" },
    media(e.coverImage, e.title, path),
    band({ href: `#${path}`, title: e.title, meta, lead: datebox(e.startsAt), cover: e.coverImage, cta: t("actions.details") }),
    socialBar({ type: "EVENT", id: e.id, title: e.title, path }));
}

// Message du jour, épinglé en haut du fil (carte à la une, dégradé de la marque).
export function messageCard(m) {
  const excerpt = m.content && m.content.length > 220 ? `${m.content.slice(0, 220).trimEnd()}…` : m.content;
  return h("article", { class: "card post post--message" },
    h("div", { class: "post__head" },
      h("span", { class: "post__icon" }, icon("sun", { size: 22 })),
      h("div", { class: "post__who" }, h("strong", {}, t("messages.today")), h("span", { class: "post__meta" }, fmt.day(m.date, { weekday: "long", day: "numeric", month: "long" })))),
    h("a", { href: `#/messages/${m.date}`, class: "post__body" },
      h("h2", { class: "post__title" }, m.title),
      m.verseReference ? h("p", { class: "verse" }, m.verseText ? h("q", {}, m.verseText) : null, h("cite", {}, m.verseReference)) : null,
      excerpt ? h("p", { class: "post__text" }, excerpt) : null),
    socialBar({ type: "DAILY_MESSAGE", id: m.id, title: m.title, path: `/messages/${m.date}` }));
}

// Prochain événement en « story » (bandeau horizontal de l'accueil) : affiche plein cadre, date et titre par-dessus.
export function eventStory(e) {
  return h("a", { href: `#/events/${e.slug}`, class: ["story", !e.coverImage && "story--plain"] },
    e.coverImage ? picture(e.coverImage, { alt: "", className: "story__img", sizes: "120px" }) : null,
    h("span", { class: "story__date" }, datebox(e.startsAt)),
    h("span", { class: "story__text" }, h("strong", {}, e.title), h("small", {}, code("eventType", e.type))));
}
