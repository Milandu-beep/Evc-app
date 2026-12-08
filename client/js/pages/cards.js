import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { postCard, picture, shareButton, actionLink } from "../ui/components.js";
import { socialBar } from "../ui/social.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";

// Cartes réutilisées par le fil d'accueil et les listes (une seule définition par type de contenu).

export const newsCard = (n) => postCard({
  kind: "news",
  date: n.publishedAt,
  title: n.title,
  text: n.excerpt,
  media: picture(n.coverImage, { alt: n.title }),
  href: `#/news/${n.slug}`,
  badge: n.isFeatured ? t("badges.featured") : null,
  footer: socialBar({ type: "NEWS", id: n.id, title: n.title, path: `/news/${n.slug}`, commentsHref: `#/news/${n.slug}?comments=1` }),
});

const playOverlay = (media) => (media ? h("div", { class: "media-play" }, media, h("span", { class: "media-play__btn" }, icon("play", { size: 26 }))) : null);

export const sermonCard = (s) => postCard({
  kind: "sermon",
  date: s.date,
  title: s.title,
  text: s.excerpt,
  extra: h("p", { class: "post__facts" },
    s.preacher ? h("span", {}, icon("mic", { size: 16 }), s.preacher.name) : null,
    s.durationSeconds ? h("span", {}, icon("clock", { size: 16 }), fmt.duration(s.durationSeconds)) : null,
    s.series ? h("span", {}, icon("book", { size: 16 }), s.series.title) : null),
  media: playOverlay(picture(s.cover, { alt: s.title })),
  href: `#/sermons/${s.slug}`,
  badge: s.isFeatured ? t("badges.featured") : null,
  footer: socialBar({ type: "SERMON", id: s.id, title: s.title, path: `/sermons/${s.slug}`, commentsHref: `#/sermons/${s.slug}?comments=1` }),
});

export const albumCard = (a) => postCard({
  kind: "album",
  date: a.date,
  title: a.title,
  text: a.description,
  extra: h("p", { class: "post__facts" }, h("span", {}, icon("image", { size: 16 }), t("gallery.count", { count: a.itemCount }))),
  media: picture(a.cover, { alt: a.title }),
  href: `#/gallery/${a.slug}`,
  footer: socialBar({ type: "ALBUM", id: a.id, title: a.title, path: `/gallery/${a.slug}`, commentsHref: `#/gallery/${a.slug}?comments=1` }),
});

// Message du jour, épinglé en haut du fil (style « carte à la une »).
export function messageCard(m) {
  const excerpt = m.content && m.content.length > 280 ? `${m.content.slice(0, 280).trimEnd()}…` : m.content;
  return h("article", { class: "card post post--message" },
    h("div", { class: "post__head" },
      h("span", { class: "post__icon" }, icon("sun", { size: 22 })),
      h("div", { class: "post__who" }, h("strong", {}, t("messages.today")), h("span", { class: "post__meta" }, fmt.day(m.date, { weekday: "long", day: "numeric", month: "long" })))),
    h("a", { href: `#/messages/${m.date}`, class: "post__body" },
      h("h2", { class: "post__title" }, m.title),
      m.verseReference ? h("p", { class: "verse" }, m.verseText ? h("q", {}, m.verseText) : null, h("cite", {}, m.verseReference)) : null,
      excerpt ? h("p", { class: "post__text" }, excerpt) : null),
    socialBar({ type: "DAILY_MESSAGE", id: m.id, title: m.title, path: `/messages/${m.date}`, commentsHref: `#/messages/${m.date}?comments=1` }));
}

// Événement en vignette (bandeau horizontal de l'accueil)
export function eventMini(e) {
  const d = fmt.badgeDate(e.startsAt);
  return h("a", { href: `#/events/${e.slug}`, class: "event-mini" },
    h("span", { class: "datebox" }, h("strong", {}, d.day), h("small", {}, d.month)),
    h("span", { class: "event-mini__text" },
      h("strong", {}, e.title),
      h("small", {}, fmt.time(e.startsAt), e.location ? ` · ${e.location}` : "")));
}

// Événement en carte (liste des événements)
export function eventCard(e) {
  const d = fmt.badgeDate(e.startsAt);
  const cancelled = e.state === "CANCELLED";
  return h("article", { class: ["card event", cancelled && "is-cancelled"] },
    h("a", { href: `#/events/${e.slug}`, class: "event__link" },
      e.coverImage ? h("div", { class: "event__media" }, picture(e.coverImage, { alt: e.title })) : null,
      h("div", { class: "event__body" },
        h("span", { class: "datebox" }, h("strong", {}, d.day), h("small", {}, d.month)),
        h("div", {},
          h("p", { class: "event__type" }, code("eventType", e.type), cancelled ? h("span", { class: "badge badge--accent" }, t("events.cancelled")) : null),
          h("h2", { class: "event__title" }, e.title),
          h("p", { class: "post__facts" },
            h("span", {}, icon("clock", { size: 16 }), fmt.dateTime(e.startsAt)),
            e.location ? h("span", {}, icon("mapPin", { size: 16 }), e.location) : null)))),
    h("div", { class: "post__actions" }, actionLink(`#/events/${e.slug}`, "calendar", t("actions.details")), shareButton(e.title, `/events/${e.slug}`)));
}
