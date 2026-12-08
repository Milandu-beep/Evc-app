import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show } from "../ui/layout.js";
import { pageHeader, errorState, picture } from "../ui/components.js";
import { pushSetting } from "../ui/push.js";
import { navigate } from "../core/router.js";
import { t } from "../core/i18n.js";
import { relative } from "../core/format.js";
import * as notifications from "../core/notifications.js";

// Écran des notifications, façon Facebook : logo de l'église en en-tête de chaque notification (pastille du type de contenu),
// texte, il y a combien de temps, image du contenu. Non vue = fond coloré et point bleu ; la toucher la marque vue et l'ouvre.
const TYPE_ICON = { EVENT: "calendar", NEWS: "news", DAILY_MESSAGE: "sun", SERMON: "mic", GENERAL: "bell" };

function row(n) {
  const unread = !notifications.isSeen(n.id);
  const open = () => {
    notifications.markSeen(n.id);
    navigate(n.path || "/");
  };
  return h("li", {},
    h("button", { type: "button", class: ["notif", unread && "is-unread"], onClick: open },
      h("span", { class: "notif__avatar" },
        h("img", { src: "assets/icon-96.png", alt: "", width: 52, height: 52 }),
        h("span", { class: ["notif__type", `notif__type--${(n.type || "GENERAL").toLowerCase()}`] }, icon(TYPE_ICON[n.type] ?? "bell", { size: 14 }))),
      h("span", { class: "notif__text" },
        h("span", { class: "notif__line" }, h("strong", {}, t("app.church")), " · ", h("span", { class: "notif__title" }, n.title)),
        n.body ? h("span", { class: "notif__body" }, n.body) : null,
        h("small", { class: "notif__time" }, relative(n.sentAt))),
      n.image ? h("span", { class: "notif__thumb" }, picture(n.image, { alt: "", className: "", sizes: "64px" })) : null,
      unread ? h("span", { class: "notif__dot" }, h("span", { class: "visually-hidden" }, t("notifications.unread"))) : null));
}

export async function renderNotifications() {
  const listHost = h("div", { class: "notifs" });
  const markAll = h("button", { type: "button", class: "btn btn--soft btn--small", onClick: () => notifications.markAllSeen() }, icon("check", { size: 16 }), t("notifications.markAll"));
  const paint = () => {
    if (!listHost.isConnected && listHost.dataset.painted) return off();
    listHost.dataset.painted = "1";
    const items = notifications.list();
    markAll.hidden = notifications.unreadCount() === 0;
    if (!notifications.isLoaded()) return mount(listHost, h("div", { class: "loader" }, h("span", { class: "loader__dot" })));
    if (!items.length) {
      return mount(listHost, h("div", { class: "card state notifs__empty" }, h("span", { class: "notifs__bell" }, icon("bell", { size: 34 })),
        h("strong", {}, t("notifications.emptyTitle")), h("p", {}, t("notifications.empty"))));
    }
    mount(listHost, h("ul", { class: "card notifs__list" }, items.map(row)));
  };
  const off = notifications.onNotificationsChange(paint);
  show(t("notifications.title"),
    h("div", { class: "page-head page-head--split" }, h("h1", {}, t("notifications.title")), markAll),
    listHost,
    h("section", { class: "card" }, pushSetting()));
  paint();
  try {
    await notifications.refresh();
  } catch (err) {
    if (!notifications.list().length) mount(listHost, errorState(err, () => renderNotifications()));
  }
}
