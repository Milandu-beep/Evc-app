import { h, mount, paragraphs } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show } from "../ui/layout.js";
import { spinner, errorState, moreButton, autoMore, empty, share, skeletonFeed, toast, picture, SIZES } from "../ui/components.js";
import { openViewer } from "../ui/viewer.js";
import { isCurrent, navigate } from "../core/router.js";
import { t, code } from "../core/i18n.js";
import * as api from "../core/api.js";
import * as member from "../core/member.js";
import { createFeed } from "./home.js";

// Page Église, façon page Facebook (docs/PUBLIC_SITE.md §2, docs/CHURCH.md) : photo de couverture et photo de profil
// agrandissables, nom et slogan, boutons d'action, puis trois onglets : Publications, À propos, Photos.
const TABS = ["posts", "about", "photos"];
const mapsLink = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const waLink = (number) => `https://wa.me/${number.replace(/[^0-9]/g, "")}`;

// Image agrandissable (couverture, logo) : ouvre la visionneuse avec un bouton « Partager » vers la page.
// Sans photo choisie, le logo de l'église s'agrandit aussi ; une couverture absente reste un dégradé.
function zoomable(file, { className, alt, fallback, title, sizes = "100vw" }) {
  if (!file) return fallback;
  const img = file.srcset ? picture(file, { alt, className, eager: true, sizes }) : h("img", { src: file.url, alt, class: [className, file.isDefault && `${className}--default`], decoding: "async" });
  return h("button", { type: "button", class: `${className}-btn`, "aria-label": `${t("church.enlarge")} : ${alt}`, onClick: (e) => openViewer([{ type: "PHOTO", url: file.url, altText: alt, title }], 0, e.currentTarget, { shareOf: () => ({ title, path: "/church" }) }) }, img);
}
const DEFAULT_LOGO = { url: "assets/logo-light.png", isDefault: true };

function intro(c) {
  return h("section", { class: "card intro" },
    h("h2", { class: "card__title" }, t("church.intro")),
    c.about ? h("p", { class: "intro__about" }, c.about) : null,
    h("ul", { class: "facts" },
      c.address ? h("li", {}, icon("mapPin"), h("span", {}, c.address)) : null,
      c.schedules.length ? h("li", {}, icon("clock"), h("span", {}, c.schedules.map((s) => `${code("weekday", s.dayOfWeek)} ${s.startTime}`).join(" · "))) : null,
      c.email ? h("li", {}, icon("mail"), h("a", { href: `mailto:${c.email}` }, c.email)) : null),
    h("button", { type: "button", class: "btn btn--soft btn--block", onClick: () => navigate("/church?tab=about") }, t("church.seeAbout")));
}

async function postsTab(c, host, token) {
  mount(host, intro(c), skeletonFeed(2));
  const feed = createFeed();
  const first = await feed.next().catch((err) => err);
  if (!isCurrent(token)) return;
  if (first instanceof Error) return mount(host, intro(c), errorState(first));
  const list = h("div", { class: "feed" }, first.map((x) => x.card(x.item)));
  mount(host, intro(c), first.length ? list : empty(t("feed.empty")), feed.hasMore() ? autoMore(moreButton(async () => {
    list.append(...(await feed.next()).map((x) => x.card(x.item)));
    return feed.hasMore();
  })) : null);
}

function aboutTab(c, host) {
  const social = Object.entries(c.social ?? {}).filter(([, url]) => url);
  mount(host,
    c.about ? h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("church", { size: 20 }), t("church.aboutTitle")), h("div", { class: "prose" }, paragraphs(c.about))) : null,
    c.mission ? h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("book", { size: 20 }), t("church.mission")), h("p", { class: "mission" }, c.mission)) : null,
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("clock", { size: 20 }), t("church.schedule")),
      c.schedules.length ? h("ul", { class: "schedule" }, c.schedules.map((s) => h("li", {},
        h("span", {}, h("strong", {}, code("weekday", s.dayOfWeek)), s.label ? h("small", {}, s.label) : null),
        h("span", {}, `${s.startTime} – ${s.endTime}`)))) : h("p", { class: "muted" }, t("church.noSchedule"))),
    c.address ? h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("mapPin", { size: 20 }), t("church.address")),
      h("p", {}, c.address), c.addressReference ? h("p", { class: "muted" }, c.addressReference) : null,
      h("a", { href: mapsLink(`${c.address} ${c.addressReference ?? ""}`), class: "btn btn--soft", target: "_blank", rel: "noopener noreferrer" }, icon("mapPin", { size: 18 }), t("church.directions"))) : null,
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("mail", { size: 20 }), t("church.contact")),
      h("ul", { class: "contact-list" },
        c.email ? h("li", {}, icon("mail", { size: 18 }), h("a", { href: `mailto:${c.email}` }, c.email)) : null,
        c.phone ? h("li", {}, icon("phone", { size: 18 }), h("a", { href: `tel:${c.phone.replace(/[^+0-9]/g, "")}` }, c.phone)) : null,
        c.whatsapp ? h("li", {}, icon("chat", { size: 18 }), h("a", { href: waLink(c.whatsapp), target: "_blank", rel: "noopener noreferrer" }, `WhatsApp · ${c.whatsapp}`)) : null),
      social.length ? h("ul", { class: "social" }, social.map(([name, url]) => h("li", {}, h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "btn btn--outline" }, icon(name, { size: 18 }), t(`social.${name}`))))) : null));
}

async function photosTab(host, token) {
  mount(host, spinner());
  let page = 1;
  let first;
  try {
    first = await api.get("/gallery/items", { type: "PHOTO", page, limit: 24 });
  } catch (err) {
    if (isCurrent(token)) mount(host, errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  const items = [...first.data];
  const shareOf = (it) => ({ title: it.album?.title ?? t("nav.church"), path: it.album ? `/gallery/${it.album.slug}` : "/church" });
  const thumb = (it, index) => h("button", { type: "button", class: "thumb", "aria-label": it.altText ?? t("gallery.open"), onClick: (e) => openViewer(items, index, e.currentTarget, { shareOf }) },
    picture(it, { alt: "", className: "", sizes: SIZES.thumb }));
  const grid = h("div", { class: "thumbs thumbs--page" }, items.map(thumb));
  mount(host, h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("image", { size: 20 }), t("church.photos")),
    items.length ? grid : empty(t("gallery.none")),
    first.meta && first.meta.totalPages > 1 ? moreButton(async () => {
      const next = await api.get("/gallery/items", { type: "PHOTO", page: ++page, limit: 24 });
      const start = items.length;
      items.push(...next.data);
      grid.append(...next.data.map((it, k) => thumb(it, start + k)));
      return page < next.meta.totalPages;
    }) : null));
}

// « Suivre » comme une page Facebook : un visiteur est invité à rejoindre la communauté, un membre suit ou ne suit plus.
function followButton() {
  const following = Boolean(member.currentMember()?.followsChurch);
  const btn = h("button", { type: "button", class: ["btn", following ? "btn--soft" : "btn--primary", "follow-btn"], "aria-pressed": String(following) },
    icon(following ? "check" : "userPlus", { size: 18 }), t(following ? "member.following" : "member.follow"));
  btn.addEventListener("click", async () => {
    if (!member.currentMember()) return navigate("/join?then=/church");
    btn.classList.add("is-loading");
    try {
      await member.updateMe({ followsChurch: !following });
      btn.replaceWith(followButton());
    } catch (err) {
      toast(err.message);
      btn.classList.remove("is-loading");
    }
  });
  return btn;
}

export async function renderChurch(params, query, token) {
  const tab = TABS.includes(query.tab) ? query.tab : "posts";
  show(t("nav.church"), spinner());
  let c;
  try {
    [{ data: c }] = await Promise.all([api.get("/church"), member.loadMember()]);
  } catch (err) {
    if (isCurrent(token)) show(t("nav.church"), errorState(err, () => renderChurch(params, query, token)));
    return;
  }
  if (!isCurrent(token)) return;

  const actions = h("div", { class: "page-actions" },
    followButton(),
    h("button", { type: "button", class: "btn btn--soft", onClick: () => share({ title: c.name, path: "/church" }) }, icon("share", { size: 18 }), t("actions.share")),
    c.address ? h("a", { href: mapsLink(`${c.address} ${c.addressReference ?? ""}`), class: "btn btn--soft", target: "_blank", rel: "noopener noreferrer" }, icon("mapPin", { size: 18 }), t("church.directions")) : null,
    c.whatsapp ? h("a", { href: waLink(c.whatsapp), class: "btn btn--soft", target: "_blank", rel: "noopener noreferrer" }, icon("chat", { size: 18 }), t("church.message")) : null);
  const tabs = h("nav", { class: "page-tabs", "aria-label": t("church.sections") }, TABS.map((name) =>
    h("a", { href: name === "posts" ? "#/church" : `#/church?tab=${name}`, class: ["page-tabs__link", name === tab && "is-active"], "aria-current": name === tab ? "page" : null }, t(`church.tabs.${name}`))));
  const body = h("div", { class: "page-body" });

  show(c.name,
    h("section", { class: "profile" },
      h("div", { class: "profile__cover" }, zoomable(c.cover, { className: "profile__cover-img", alt: t("church.coverAlt"), title: c.name, fallback: h("div", { class: "profile__cover-img profile__cover-img--empty", "aria-hidden": "true" }) })),
      h("div", { class: "profile__main" },
        h("div", { class: "profile__avatar" }, zoomable(c.logo ?? DEFAULT_LOGO, { className: "profile__avatar-img", alt: t("church.logoAlt"), title: c.name, sizes: "160px" })),
        h("div", { class: "profile__names" }, h("h1", {}, c.name), c.slogan ? h("p", { class: "profile__slogan" }, c.slogan) : null, h("p", { class: "profile__meta" }, t("church.category"))),
        actions),
      tabs),
    body);

  if (tab === "about") aboutTab(c, body);
  else if (tab === "photos") await photosTab(body, token);
  else await postsTab(c, body, token);
}
