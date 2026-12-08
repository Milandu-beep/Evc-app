import { h, paragraphs } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show } from "../ui/layout.js";
import { spinner, errorState, picture, shareButton, pageHeader, moreButton, empty } from "../ui/components.js";
import { isCurrent } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Messages du jour : archive (du plus récent au plus ancien) et lecture d'un message.
const row = (m) => h("a", { href: `#/messages/${m.date}`, class: "card row" },
  h("span", { class: "row__icon" }, icon("sun", { size: 20 })),
  h("span", { class: "row__text" }, h("strong", {}, m.title), h("small", {}, fmt.day(m.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), m.verseReference ? ` · ${m.verseReference}` : "")),
  icon("chevronRight", { size: 18 }));

export async function renderMessages(params, query, token) {
  show(t("messages.archive"), pageHeader(t("messages.archive"), "#/"), spinner());
  let page = 1;
  let first;
  try {
    first = await api.get("/daily-messages", { page, limit: 15 });
  } catch (err) {
    if (isCurrent(token)) show(t("messages.archive"), pageHeader(t("messages.archive"), "#/"), errorState(err, () => renderMessages(params, query, token)));
    return;
  }
  if (!isCurrent(token)) return;
  const list = h("div", { class: "rows" }, first.data.map(row));
  const more = first.meta && first.meta.totalPages > 1 ? moreButton(async () => {
    const next = await api.get("/daily-messages", { page: ++page, limit: 15 });
    list.append(...next.data.map(row));
    return page < next.meta.totalPages;
  }) : null;
  show(t("messages.archive"), pageHeader(t("messages.archive"), "#/"), first.data.length ? list : empty(t("messages.none")), more);
}

export async function renderMessage({ date }, query, token) {
  show(t("messages.today"), spinner());
  let m;
  try {
    ({ data: m } = await api.get(`/daily-messages/${encodeURIComponent(date)}`));
  } catch (err) {
    if (isCurrent(token)) show(t("messages.today"), pageHeader(t("messages.today"), "#/messages"), errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  show(m.title,
    pageHeader(t("messages.today"), "#/messages"),
    h("article", { class: "card post post--full post--message-full" },
      m.image ? h("div", { class: "post__media post__media--top" }, picture(m.image, { alt: m.title, thumb: false, eager: true })) : null,
      h("p", { class: "post__meta" }, fmt.day(m.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), m.estimatedReadingTime ? ` · ${t("messages.readingTime", { count: m.estimatedReadingTime })}` : ""),
      h("h1", { class: "post__title post__title--big" }, m.title),
      m.theme ? h("p", { class: "event__type" }, m.theme) : null,
      m.verseReference ? h("blockquote", { class: "verse verse--big" }, m.verseText ? h("q", {}, m.verseText) : null, h("cite", {}, m.verseReference)) : null,
      h("div", { class: "prose" }, paragraphs(m.content)),
      h("div", { class: "post__actions" }, h("a", { href: "#/messages", class: "action" }, icon("book", { size: 18 }), h("span", {}, t("messages.archive"))), shareButton(m.title, `/messages/${m.date}`))));
}
