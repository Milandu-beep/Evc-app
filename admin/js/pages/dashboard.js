import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { page } from "../ui/layout.js";
import { spinner } from "../ui/table.js";
import { t, code } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as session from "../core/session.js";
import * as api from "../core/api.js";

// Tableau de bord (docs/DASHBOARD.md), pensé comme un fil plutôt qu'une grille de chiffres : bandeau d'accueil (jour,
// message du jour), actions rapides en couleur, indicateurs en pastilles compactes, puis « À traiter », la semaine
// en frise et l'activité de l'équipe. Les modules et les liens suivent les permissions.
const CARDS = [
  { key: "events", permission: "EVENTS", icon: "calendar", route: "events", states: ["PUBLISHED", "SCHEDULED", "DRAFT"] },
  { key: "news", permission: "NEWS", icon: "news", route: "news", states: ["PUBLISHED", "SCHEDULED", "DRAFT"] },
  { key: "dailyMessages", permission: "DAILY_MESSAGES", icon: "sun", route: "daily-messages", states: ["PUBLISHED", "SCHEDULED", "DRAFT"] },
  { key: "sermons", permission: "SERMONS", icon: "mic", route: "sermons", states: ["PUBLISHED", "SCHEDULED", "DRAFT"] },
  { key: "gallery", permission: "GALLERY", icon: "image", route: "gallery", states: ["PUBLISHED", "DRAFT"], pick: (s) => s.albums },
  { key: "people", permission: "PEOPLE", icon: "users", route: "people", states: ["PUBLISHED", "DRAFT"] },
  { key: "notifications", permission: "NOTIFICATIONS", icon: "bell", route: "notifications", states: ["SCHEDULED", "SENT", "FAILED"], by: "byStatus" },
];

const ALERT_ROUTES = { DAILY_MESSAGES_MISSING: "daily-messages", NOTIFICATIONS_FAILED: "notifications?status=FAILED", NOTIFICATIONS_LATE: "notifications?status=SCHEDULED", NOTIFICATIONS_PROVIDER_DISABLED: "notifications" };

// Indicateur en pastille : icône colorée, total, et ce qui bouge (publié récemment, brouillons).
function statCard(card, data, recentDays) {
  const block = card.pick ? card.pick(data) : data;
  const by = block?.[card.by ?? "byState"] ?? {};
  const recent = data?.publishedRecently ?? data?.sentRecently;
  const trendKey = data?.sentRecently !== undefined ? "dashboard.sentRecent" : "dashboard.recent";
  const waiting = card.states.filter((s) => s !== "PUBLISHED" && s !== "SENT" && by[s]).map((s) => `${fmt.number(by[s])} ${code("state", s).toLowerCase()}`).join(" · ");
  return h("a", { href: `#/${card.route}`, class: `stat-card stat-card--${card.key}`, title: card.states.map((s) => `${code("state", s)} ${fmt.number(by[s])}`).join(" · ") },
    h("span", { class: "stat-card__icon", "aria-hidden": "true" }, icon(card.icon)),
    h("span", { class: "stat-card__body" },
      h("strong", { class: "stat-card__value" }, fmt.number(block?.total)),
      h("span", { class: "stat-card__label" }, t(`modules.${card.key}.title`)),
      recent ? h("span", { class: "stat-card__trend" }, icon("trendUp", { size: 14 }), t(trendKey, { count: recent, n: fmt.number(recent), days: recentDays }))
        : waiting ? h("span", { class: "stat-card__detail" }, waiting) : null));
}

// Actions rapides : créer en un geste ce qu'on publie le plus souvent.
const QUICK = [
  { permission: "EVENTS", route: "events/new", icon: "calendar", label: "dashboard.quick.event", tone: "event" },
  { permission: "NEWS", route: "news/new", icon: "news", label: "dashboard.quick.news", tone: "news" },
  { permission: "DAILY_MESSAGES", route: "daily-messages/new", icon: "sun", label: "dashboard.quick.daily", tone: "daily" },
  { permission: "SERMONS", route: "sermons/new", icon: "mic", label: "dashboard.quick.sermon", tone: "sermon" },
  { permission: "GALLERY", route: "gallery/new", icon: "image", label: "dashboard.quick.album", tone: "album" },
  { permission: "NOTIFICATIONS", route: "notifications/new", icon: "bell", label: "dashboard.quick.notification", tone: "notif" },
];
const quickActions = () => {
  const items = QUICK.filter((q) => session.can(q.permission));
  return items.length ? h("nav", { class: "quick", "aria-label": t("dashboard.quickTitle") }, items.map((q) =>
    h("a", { href: `#/${q.route}`, class: `quick__item quick__item--${q.tone}` },
      h("span", { class: "quick__icon", "aria-hidden": "true" }, icon(q.icon, { size: 22 }), h("span", { class: "quick__plus" }, icon("plus", { size: 12 }))),
      h("span", {}, t(q.label))))) : null;
};

// Bandeau d'accueil : salutation selon l'heure, date du jour, état du message du jour.
function hero(admin, data) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: fmt.TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greet = hour < 12 ? "dashboard.morning" : hour < 18 ? "dashboard.afternoon" : "dashboard.evening";
  const today = (data.agenda?.dailyMessages ?? []).find((d) => d.date === data.today);
  const daily = today
    ? (today.covered
      ? h("span", { class: "hero__pill hero__pill--ok" }, icon("check", { size: 16 }), t("dashboard.dailyReadyToday"))
      : h("a", { href: session.can("DAILY_MESSAGES") ? "#/daily-messages/new" : "#/", class: "hero__pill hero__pill--warn" }, icon("sun", { size: 16 }), t("dashboard.dailyMissingToday")))
    : null;
  return h("section", { class: "hero" },
    h("div", { class: "hero__text" },
      h("p", { class: "hero__date" }, fmt.day(data.today, { dateStyle: "full" })),
      h("h2", { class: "hero__title" }, t(greet, { name: admin?.firstName ?? "" })),
      h("p", { class: "hero__lead" }, t("dashboard.heroLead"))),
    daily,
    h("span", { class: "hero__glow", "aria-hidden": "true" }));
}

function alertsBlock(alerts) {
  if (!alerts.length) return h("div", { class: "alert alert--success" }, icon("check"), h("p", {}, t("dashboard.noAlerts")));
  return h("ul", { class: "alerts" }, alerts.map((a) => {
    const route = ALERT_ROUTES[a.code];
    const detail = a.code === "DAILY_MESSAGES_MISSING" && a.data?.dates ? a.data.dates.map((d) => fmt.weekday(d)).join(", ") : null;
    return h("li", { class: `alert alert--${a.severity === "critical" ? "error" : a.severity}` },
      icon(a.severity === "info" ? "info" : "alert"),
      h("div", {}, h("p", {}, h("strong", {}, t(`alerts.${a.code}`, { count: a.count ?? 0 }))), detail ? h("p", { class: "muted" }, detail) : null),
      route ? h("a", { href: `#/${route}`, class: "btn btn--ghost btn--small" }, t("dashboard.see")) : null);
  }));
}

function agendaBlock(agenda) {
  // Jour de l'église de chaque entrée ; ce qui a commencé (ou est en retard) avant la fenêtre est rangé au premier jour.
  const dayOf = (iso) => {
    const d = fmt.toLocalInput(iso).slice(0, 10);
    return d < agenda.from ? agenda.from : d;
  };
  const byDay = (list, key) => (list ?? []).reduce((acc, x) => ((acc[dayOf(x[key])] ??= []).push(x), acc), {});
  const events = byDay(agenda.events, "startsAt");
  const pubs = byDay(agenda.publications, "publishAt");
  const notifs = byDay(agenda.notifications, "scheduledAt");
  return h("ol", { class: "agenda" }, (agenda.dailyMessages ?? []).map((d) => {
    const entries = [
      ...(events[d.date] ?? []).map((e) => ({ icon: "calendar", text: e.title, time: e.startsAt, href: session.can("EVENTS") ? `#/events/${e.id}` : null })),
      ...(pubs[d.date] ?? []).map((p) => ({ icon: "clock", text: `${t(`modules.${p.module}.singular`)} · ${p.title}`, time: p.publishAt, href: null })),
      ...(notifs[d.date] ?? []).map((n) => ({ icon: "bell", text: n.title, time: n.scheduledAt, href: session.can("NOTIFICATIONS") ? `#/notifications/${n.id}` : null })),
    ];
    return h("li", { class: "agenda__day" },
      h("div", { class: "agenda__date" }, h("strong", {}, fmt.weekday(d.date)),
        d.covered ? h("span", { class: "badge badge--success", title: t("dashboard.dailyCovered") }, icon("sun", { size: 14 }), t("dashboard.dailyOk")) : h("span", { class: "badge badge--warning" }, icon("sun", { size: 14 }), t("dashboard.dailyMissing"))),
      entries.length
        ? h("ul", { class: "agenda__entries" }, entries.map((e) => h("li", {}, icon(e.icon, { size: 16 }), e.href ? h("a", { href: e.href }, e.text ?? "—") : h("span", {}, e.text ?? "—"), e.time ? h("time", { class: "muted" }, new Intl.DateTimeFormat(document.documentElement.lang, { timeZone: fmt.TIME_ZONE, timeStyle: "short" }).format(new Date(e.time))) : null)))
        : h("p", { class: "muted agenda__empty" }, t("dashboard.nothing")));
  }));
}

function activityBlock(items) {
  if (!items.length) return h("p", { class: "muted" }, t("dashboard.noActivity"));
  return h("ul", { class: "activity" }, items.map((a) => h("li", { class: "activity__item" },
    h("span", { class: "activity__icon", "aria-hidden": "true" }, icon(a.action === "DELETE" ? "trash" : a.action === "STATUS_CHANGE" ? "refresh" : a.action === "LOGIN" ? "user" : a.action === "UPLOAD_FILE" ? "upload" : "edit", { size: 16 })),
    h("div", {},
      h("p", {}, h("strong", {}, a.admin ? `${a.admin.firstName} ${a.admin.lastName}` : t("dashboard.system")), " · ", code("auditAction", a.action), " · ", code("entity", a.entity)),
      h("time", { class: "muted", datetime: a.createdAt }, fmt.dateTime(a.createdAt))))));
}

export async function renderDashboard() {
  const admin = session.admin();
  const host = h("div", { class: "dashboard" }, spinner());
  page({ title: t("dashboard.title"), content: host });
  try {
    const [data, activity] = await Promise.all([api.get("/admin/dashboard", { days: 7 }), api.list("/admin/dashboard/activity", { limit: 8 })]);
    const cards = CARDS.filter((c) => session.can(c.permission) && data.summary[c.key]);
    mount(host,
      hero(admin, data),
      quickActions(),
      h("section", { class: "stats", "aria-label": t("dashboard.stats") }, cards.map((c) => statCard(c, data.summary[c.key], data.summary.recentDays))),
      h("div", { class: "dashboard__grid" },
        h("section", { class: "card dash-card dash-card--alerts" }, h("h2", { class: "card__title" }, icon("alert", { size: 18 }), t("dashboard.alerts")), alertsBlock(data.alerts ?? [])),
        h("section", { class: "card dash-card dash-card--agenda" }, h("h2", { class: "card__title" }, icon("calendar", { size: 18 }), t("dashboard.agenda", { days: data.agenda?.days ?? 7 })), agendaBlock(data.agenda ?? {})),
        h("section", { class: "card dash-card" }, h("h2", { class: "card__title" }, icon("clock", { size: 18 }), t("dashboard.activity")), activityBlock(activity.items)),
        h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("monitor", { size: 18 }), t("dashboard.platform")),
          h("dl", { class: "meta" },
            data.summary.storage ? [h("dt", {}, t("dashboard.storage")), h("dd", {}, `${fmt.number(data.summary.storage.files)} · ${fmt.bytes(data.summary.storage.bytes)}`)] : null,
            data.summary.notifications?.provider ? [h("dt", {}, t("dashboard.provider")), h("dd", {}, badge(data.summary.notifications.provider.enabled ? "ACTIVE" : "INACTIVE", "status"), " ", data.summary.notifications.provider.provider)] : null,
            data.summary.admins ? [h("dt", {}, t("modules.admins.title")), h("dd", {}, t("dashboard.admins", { active: data.summary.admins.active, total: data.summary.admins.total }))] : null,
            h("dt", {}, t("dashboard.today")), h("dd", {}, `${fmt.day(data.today, { dateStyle: "full" })} (${data.timeZone})`)))));
  } catch (err) {
    mount(host, h("div", { class: "card empty empty--error" }, icon("alert", { size: 32 }), h("p", {}, err.message), h("button", { type: "button", class: "btn btn--outline", onClick: renderDashboard }, t("common.retry"))));
  }
}
