import { h } from "../ui/dom.js";
import { show } from "../ui/layout.js";
import { skeletonFeed, errorState, moreButton, empty } from "../ui/components.js";
import { isCurrent } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as api from "../core/api.js";
import { newsCard, sermonCard, albumCard, messageCard, eventMini } from "./cards.js";

// Fil d'accueil (docs/PUBLIC_SITE.md §2) : message du jour épinglé, bandeau des prochains événements, puis actualités,
// prédications et albums mêlés du plus récent au plus ancien. « Voir plus » demande la page suivante de chaque source.
const PAGE = 8;
const LIMIT = 6;
const dayKey = (ymd) => (ymd ? `${ymd}T12:00:00.000Z` : "");

const SOURCES = [
  { path: "/news", key: (n) => n.publishedAt ?? "", card: newsCard },
  { path: "/sermons", key: (s) => dayKey(s.date), card: sermonCard },
  { path: "/gallery/albums", key: (a) => dayKey(a.date), card: albumCard },
];

export function createFeed() {
  const sources = SOURCES.map((s) => ({ ...s, page: 0, done: false, buffer: [] }));

  // Fusion : on ne sort un élément que si aucune source ouverte ne pourrait en avoir un plus récent.
  function take(max) {
    const out = [];
    while (out.length < max) {
      const open = sources.filter((s) => s.buffer.length || !s.done);
      if (!open.length || open.some((s) => !s.buffer.length)) break;
      const best = open.reduce((a, b) => (a.buffer[0].sortKey >= b.buffer[0].sortKey ? a : b));
      out.push(best.buffer.shift());
    }
    return out;
  }

  async function fill() {
    await Promise.all(sources.filter((s) => !s.done && !s.buffer.length).map(async (s) => {
      const { data, meta } = await api.get(s.path, { page: s.page + 1, limit: LIMIT });
      s.page += 1;
      s.done = !data?.length || !meta || s.page >= meta.totalPages;
      s.buffer.push(...(data ?? []).map((item) => ({ item, sortKey: s.key(item), card: s.card })));
    }));
  }

  const hasMore = () => sources.some((s) => s.buffer.length || !s.done);
  return {
    // Après fill(), chaque source est épuisée ou a des éléments en attente : take() progresse toujours.
    async next() {
      const out = [];
      while (out.length < PAGE && hasMore()) {
        await fill();
        out.push(...take(PAGE - out.length));
      }
      return out;
    },
    hasMore,
  };
}

export async function renderHome(params, query, token) {
  show(null, skeletonFeed());
  const feed = createFeed();
  const [message, events, first] = await Promise.allSettled([
    api.get("/daily-messages/today"),
    api.get("/events", { when: "upcoming", limit: 8 }),
    feed.next(),
  ]);
  if (!isCurrent(token)) return;
  if (first.status === "rejected") return show(null, errorState(first.reason, () => renderHome(params, query, token)));

  const list = h("div", { class: "feed" }, first.value.map((x) => x.card(x.item)));
  const upcoming = events.status === "fulfilled" ? events.value.data ?? [] : [];
  const more = feed.hasMore() ? moreButton(async () => {
    const items = await feed.next();
    list.append(...items.map((x) => x.card(x.item)));
    return feed.hasMore();
  }) : null;

  show(null,
    message.status === "fulfilled" && message.value.data ? messageCard(message.value.data) : null,
    upcoming.length ? h("section", { class: "strip", "aria-labelledby": "strip-title" },
      h("div", { class: "strip__head" }, h("h2", { id: "strip-title" }, t("events.next")), h("a", { href: "#/events" }, t("common.seeAll"))),
      h("div", { class: "strip__scroller" }, upcoming.map(eventMini))) : null,
    first.value.length ? list : empty(t("feed.empty")),
    more);
}
