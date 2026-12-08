import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { installMode, install, dismissInstall, onInstallChange } from "../core/pwa.js";
import { pushInvite } from "../ui/push.js";
import { hasAccount } from "../core/member.js";
import { show } from "../ui/layout.js";
import { skeletonFeed, errorState, moreButton, autoMore, empty } from "../ui/components.js";
import { isCurrent } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as api from "../core/api.js";
import { newsCard, sermonCard, albumCard, messageCard, eventCard, eventStory } from "./cards.js";

// Fil d'actualité (docs/PUBLIC_SITE.md §2) : message du jour épinglé, prochains événements en « stories », puis tout ce que
// l'église publie (événements, actualités, prédications, albums) mêlé du plus récent au plus ancien, façon Facebook.
// La page suivante se charge toute seule en arrivant au bas du fil (bouton « Voir plus » en secours).
const PAGE = 8;
const LIMIT = 6;
const dayKey = (ymd) => (ymd ? `${ymd}T12:00:00.000Z` : "");

const SOURCES = [
  { path: "/news", key: (n) => n.publishedAt ?? "", card: newsCard },
  { path: "/events", query: { when: "all", order: "recent" }, key: (e) => e.publishedAt ?? "", card: eventCard },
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
      const { data, meta } = await api.get(s.path, { ...s.query, page: s.page + 1, limit: LIMIT });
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

// Invitation à installer l'application, en tête du fil ; elle apparaît dès que le navigateur la propose.
const installHost = h("div", { class: "install-host" });
function renderInstall() {
  const mode = installMode();
  if (!mode) return installHost.replaceChildren();
  installHost.replaceChildren(h("section", { class: "card install" },
    h("img", { src: "assets/icon-96.png", alt: "", width: 48, height: 48, class: "install__icon" }),
    h("div", { class: "install__text" }, h("h2", {}, t("pwa.installTitle")), h("p", { class: "muted" }, mode === "ios" ? t("pwa.iosText") : t("pwa.installText"))),
    h("div", { class: "install__actions" },
      mode === "prompt" ? h("button", { type: "button", class: "btn btn--primary", onClick: () => install() }, icon("download", { size: 18 }), t("pwa.install")) : null,
      h("button", { type: "button", class: "btn btn--soft", onClick: dismissInstall }, t("pwa.later")))));
}
onInstallChange(renderInstall);

// Invitation à rejoindre la communauté, pour un visiteur sans compte ; « Plus tard » est mémorisé.
const JOIN_DISMISSED = "evc.site.joinDismissed";
function joinCard() {
  if (hasAccount() || localStorage.getItem(JOIN_DISMISSED)) return null;
  const card = h("section", { class: "card invite" },
    h("span", { class: "invite__icon", "aria-hidden": "true" }, icon("users", { size: 24 })),
    h("div", {}, h("h2", {}, t("member.invite")), h("p", { class: "muted" }, t("member.inviteText"))),
    h("div", { class: "install__actions" },
      h("a", { href: "#/join", class: "btn btn--primary" }, icon("userPlus", { size: 18 }), t("member.join")),
      h("button", { type: "button", class: "btn btn--soft", onClick: () => {
        localStorage.setItem(JOIN_DISMISSED, "1");
        card.remove();
      } }, t("member.later"))));
  return card;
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
  const more = feed.hasMore() ? autoMore(moreButton(async () => {
    const items = await feed.next();
    list.append(...items.map((x) => x.card(x.item)));
    return feed.hasMore();
  })) : null;

  renderInstall();
  show(null,
    installHost,
    pushInvite(),
    joinCard(),
    message.status === "fulfilled" && message.value.data ? messageCard(message.value.data) : null,
    upcoming.length ? h("section", { class: "strip", "aria-labelledby": "strip-title" },
      h("div", { class: "strip__head" }, h("h2", { id: "strip-title" }, t("events.next")), h("a", { href: "#/events" }, t("common.seeAll"))),
      h("div", { class: "strip__scroller" }, upcoming.map(eventStory))) : null,
    first.value.length ? list : empty(t("feed.empty")),
    more);
}
