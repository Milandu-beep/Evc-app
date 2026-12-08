import { h, paragraphs } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show, setAlternates, redirectToLanguage } from "../ui/layout.js";
import { spinner, errorState, picture, pageHeader, moreButton, empty } from "../ui/components.js";
import { isCurrent, navigate } from "../core/router.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";
import { socialBlock } from "../ui/social.js";
import { eventCard, albumCard } from "./cards.js";

// Événements : à venir (par défaut) ou passés ; détail avec albums liés.
export async function renderEvents(params, query, token) {
  const when = query.when === "past" ? "past" : "upcoming";
  const switcher = h("div", { class: "segmented", role: "tablist" }, ["upcoming", "past"].map((w) =>
    h("button", { type: "button", role: "tab", class: ["segmented__btn", w === when && "is-active"], "aria-selected": String(w === when), onClick: () => navigate(w === "past" ? "/events?when=past" : "/events") }, t(`events.${w}`))));
  show(t("nav.events"), pageHeader(t("nav.events")), switcher, spinner());
  let page = 1;
  let first;
  try {
    first = await api.get("/events", { when, page, limit: 10 });
  } catch (err) {
    if (isCurrent(token)) show(t("nav.events"), pageHeader(t("nav.events")), switcher, errorState(err, () => renderEvents(params, query, token)));
    return;
  }
  if (!isCurrent(token)) return;
  const list = h("div", { class: "feed" }, first.data.map(eventCard));
  const more = first.meta && first.meta.totalPages > 1 ? moreButton(async () => {
    const next = await api.get("/events", { when, page: ++page, limit: 10 });
    list.append(...next.data.map(eventCard));
    return page < next.meta.totalPages;
  }) : null;
  show(t("nav.events"), pageHeader(t("nav.events")), switcher, first.data.length ? list : empty(t(when === "past" ? "events.nonePast" : "events.none")), more);
}

export async function renderEvent({ slug }, query, token) {
  show(t("kinds.event"), spinner());
  let e;
  try {
    ({ data: e } = await api.getBySlug(`/events/${encodeURIComponent(slug)}`));
  } catch (err) {
    if (isCurrent(token)) show(t("kinds.event"), pageHeader(t("kinds.event"), "#/events"), errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  if (redirectToLanguage("/events/", e)) return;
  setAlternates("/events/", e.alternates);
  const albums = await api.get(`/events/${encodeURIComponent(e.slug)}/albums`, { lang: e.language }).then((r) => r.data ?? []).catch(() => []);
  if (!isCurrent(token)) return;
  const cancelled = e.state === "CANCELLED";
  const social = socialBlock({ type: "EVENT", id: e.id, title: e.title, path: `/events/${e.slug}` });
  show(e.title,
    pageHeader(t("kinds.event"), "#/events"),
    h("article", { class: "card post post--full" },
      e.coverImage ? h("div", { class: "post__media post__media--top" }, picture(e.coverImage, { alt: e.title, thumb: false, eager: true })) : null,
      cancelled ? h("p", { class: "banner banner--danger" }, icon("alert", { size: 18 }), t("events.cancelledLong")) : null,
      h("p", { class: "event__type" }, code("eventType", e.type)),
      h("h1", { class: "post__title post__title--big" }, e.title),
      h("ul", { class: "facts" },
        h("li", {}, icon("calendar"), h("span", {}, fmt.dateTime(e.startsAt), e.endsAt ? ` → ${fmt.dateTime(e.endsAt)}` : "")),
        e.location ? h("li", {}, icon("mapPin"), h("span", {}, e.location)) : null,
        e.capacity != null ? h("li", {}, icon("users"), h("span", {}, e.isFull ? t("events.full") : t("events.spotsLeft", { count: e.spotsLeft }))) : null),
      e.registrationRequired && e.registrationUrl && !cancelled && !e.isFull
        ? h("a", { href: e.registrationUrl, class: "btn btn--primary btn--block", target: "_blank", rel: "noopener noreferrer" }, t("events.register")) : null,
      h("div", { class: "prose" }, paragraphs(e.description)),
      social.bar),
    social.section,
    albums.length ? h("section", {}, h("h2", { class: "section-title" }, t("events.albums")), h("div", { class: "feed" }, albums.map(albumCard))) : null);
}
