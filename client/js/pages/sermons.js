import { h, paragraphs } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show, setAlternates, redirectToLanguage } from "../ui/layout.js";
import { spinner, errorState, picture, pageHeader, moreButton, empty } from "../ui/components.js";
import { isCurrent, navigate } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";
import { socialBlock } from "../ui/social.js";
import { sermonCard } from "./cards.js";

// Prédications : liste avec recherche ; détail avec lecteur (audio, vidéo hébergée ou YouTube chargé au toucher) et documents.
export async function renderSermons(params, query, token) {
  const q = (query.q ?? "").trim();
  const search = h("form", { class: "search", role: "search", onSubmit: (e) => {
    e.preventDefault();
    const value = e.currentTarget.elements.q.value.trim();
    navigate(value ? `/sermons?q=${encodeURIComponent(value)}` : "/sermons");
  } }, icon("mic", { size: 18 }), h("input", { type: "search", name: "q", value: q, placeholder: t("sermons.search"), "aria-label": t("sermons.search"), class: "search__input" }));
  show(t("nav.sermons"), pageHeader(t("nav.sermons")), search, spinner());
  let page = 1;
  let first;
  try {
    first = await api.get("/sermons", { q, page, limit: 10 });
  } catch (err) {
    if (isCurrent(token)) show(t("nav.sermons"), pageHeader(t("nav.sermons")), search, errorState(err, () => renderSermons(params, query, token)));
    return;
  }
  if (!isCurrent(token)) return;
  const list = h("div", { class: "feed" }, first.data.map(sermonCard));
  const more = first.meta && first.meta.totalPages > 1 ? moreButton(async () => {
    const next = await api.get("/sermons", { q, page: ++page, limit: 10 });
    list.append(...next.data.map(sermonCard));
    return page < next.meta.totalPages;
  }) : null;
  show(t("nav.sermons"), pageHeader(t("nav.sermons")), search, first.data.length ? list : empty(t(q ? "sermons.noResult" : "sermons.none")), more);
}

// Lecteur YouTube : la miniature d'abord, l'iframe seulement au toucher (aucune donnée YouTube consommée avant).
function youtubePlayer(y, title) {
  const box = h("div", { class: "player player--video" });
  const start = h("button", { type: "button", class: "media-play", "aria-label": `${t("actions.watch")} : ${title}` },
    h("img", { src: y.thumbnailUrl, alt: "", class: "media", loading: "lazy" }), h("span", { class: "media-play__btn" }, icon("play", { size: 30 })));
  start.addEventListener("click", () => box.replaceChildren(h("iframe", {
    src: `${y.embedUrl}?autoplay=1&rel=0`, title, allow: "autoplay; encrypted-media; picture-in-picture", allowfullscreen: true, loading: "lazy",
  })));
  box.append(start);
  return box;
}

export async function renderSermon({ slug }, query, token) {
  show(t("kinds.sermon"), spinner());
  let s;
  try {
    ({ data: s } = await api.getBySlug(`/sermons/${encodeURIComponent(slug)}`));
  } catch (err) {
    if (isCurrent(token)) show(t("kinds.sermon"), pageHeader(t("kinds.sermon"), "#/sermons"), errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  if (redirectToLanguage("/sermons/", s)) return;
  setAlternates("/sermons/", s.alternates);
  api.count(`/sermons/${s.id}/views`);
  let played = false;
  const onPlay = () => {
    if (!played) api.count(`/sermons/${s.id}/plays`);
    played = true;
  };
  const video = s.youtube ? youtubePlayer(s.youtube, s.title)
    : s.video ? h("div", { class: "player player--video" }, h("video", { src: s.video.url, poster: s.video.thumbnailUrl ?? s.cover?.url ?? null, controls: true, preload: "none", playsinline: true, onPlay }))
      : s.cover ? h("div", { class: "post__media post__media--top" }, picture(s.cover, { alt: s.title, thumb: false, eager: true })) : null;
  if (s.youtube) video.addEventListener("click", onPlay, { once: true });
  const social = socialBlock({ type: "SERMON", id: s.id, title: s.title, path: `/sermons/${s.slug}` });
  show(s.title,
    pageHeader(t("kinds.sermon"), "#/sermons"),
    h("article", { class: "card post post--full" },
      video,
      h("h1", { class: "post__title post__title--big" }, s.title),
      h("p", { class: "post__facts" },
        s.preacher ? h("span", {}, icon("mic", { size: 16 }), s.preacher.name) : null,
        h("span", {}, icon("calendar", { size: 16 }), fmt.day(s.date)),
        s.durationSeconds ? h("span", {}, icon("clock", { size: 16 }), fmt.duration(s.durationSeconds)) : null,
        s.series ? h("span", {}, icon("book", { size: 16 }), s.series.title) : null),
      s.audio ? h("div", { class: "player" }, h("p", { class: "player__label" }, icon("headphones", { size: 18 }), t("sermons.audio")),
        h("audio", { src: s.audio.url, controls: true, preload: "none", onPlay })) : null,
      s.verseReferences?.length ? h("p", { class: "verse" }, h("cite", {}, s.verseReferences.join(" · "))) : null,
      h("div", { class: "prose" }, paragraphs(s.description)),
      s.documents?.length ? h("div", { class: "docs" }, h("h2", { class: "section-title" }, t("sermons.documents")),
        h("ul", {}, s.documents.filter((d) => d.url).map((d) => h("li", {}, h("a", { href: d.url, target: "_blank", rel: "noopener noreferrer", onClick: () => api.count(`/sermons/${s.id}/downloads`) },
          icon("file", { size: 18 }), h("span", {}, d.title), d.bytes ? h("small", {}, ` · ${Math.max(1, Math.round(d.bytes / 1024))} Ko`) : null))))) : null,
      social.bar),
    social.section);
}
