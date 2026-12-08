import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { page } from "../ui/layout.js";
import { confirm } from "../ui/modal.js";
import { pagination, spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import { setQuery } from "../core/router.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Commentaires du site (Super Admin, docs/SOCIAL.md) : les plus récents d'abord, masquer, réafficher ou supprimer.
const API = "/admin/comments";
const FILTERS = ["", "VISIBLE", "HIDDEN"];

function statCards(counts) {
  const card = (key, value, iconName, filter) => h("a", { href: `#/comments${filter ? `?status=${filter}` : ""}`, class: "stat-card" },
    h("span", { class: "stat-card__icon", "aria-hidden": "true" }, icon(iconName)),
    h("span", { class: "stat-card__label" }, t(`comments.counts.${key}`)),
    h("strong", { class: "stat-card__value" }, fmt.number(value)));
  return h("div", { class: "stats" },
    card("visible", counts.visible, "chat", "VISIBLE"),
    card("hidden", counts.hidden, "eyeOff", "HIDDEN"),
    card("last24h", counts.last24h, "clock", ""));
}

export function renderComments(query = {}) {
  const state = { page: Number(query.page) || 1, q: query.q ?? "", status: FILTERS.includes(query.status) ? query.status : "" };
  const results = h("div", { class: "member-grid", "aria-live": "polite" });
  const pager = h("div");
  const statsHost = h("div");
  const site = window.EVC_CONFIG?.siteUrl;

  async function refreshCounts() {
    try {
      mount(statsHost, statCards(await api.get(`${API}/counts`)));
    } catch {
      mount(statsHost);
    }
  }

  async function act(fn, done) {
    try {
      await fn();
      toast(t(done));
      load();
      refreshCounts();
    } catch (err) {
      toastError(err);
    }
  }

  function commentCard(c) {
    const author = `${c.member.firstName} ${c.member.lastName}`;
    const hidden = c.status === "HIDDEN";
    const where = c.target?.title ?? t("comments.removedTarget");
    return h("article", { class: ["card", "member-card", "comment-card", hidden && "comment-card--hidden"], dataset: { id: c.id } },
      h("header", { class: "member-card__head" },
        h("span", { class: "member-card__avatar", "aria-hidden": "true" }, `${c.member.firstName[0] ?? ""}${c.member.lastName[0] ?? ""}`.toUpperCase()),
        h("div", { class: "member-card__names" }, h("strong", {}, author), h("small", { class: "muted" }, c.member.email))),
      h("div", { class: "member-card__badges" },
        badge(c.status, "commentStatus", hidden ? "warning" : "success"),
        h("span", { class: "badge badge--neutral" }, code("socialTarget", c.targetType)),
        c.member.membership === "MEMBER" ? badge("MEMBER", "membership", "primary") : null),
      h("blockquote", { class: "comment-card__body" }, c.body),
      h("p", { class: "comment-card__where muted" },
        `${fmt.dateTime(c.createdAt)} · `,
        site && c.target?.path ? h("a", { href: `${site}/#${c.target.path}?comments=1`, target: "_blank", rel: "noopener" }, where) : where),
      h("footer", { class: "member-card__actions" },
        hidden
          ? h("button", { type: "button", class: "btn btn--primary btn--small", onClick: () => act(() => api.patch(`${API}/${c.id}`, { status: "VISIBLE" }), "comments.shown") }, icon("eye", { size: 16 }), t("comments.show"))
          : h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => act(() => api.patch(`${API}/${c.id}`, { status: "HIDDEN" }), "comments.hiddenDone") }, icon("eyeOff", { size: 16 }), t("comments.hide")),
        h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: async () => {
          if (!(await confirm({ title: t("comments.deleteTitle"), message: t("comments.deleteText", { name: author }), danger: true }))) return;
          act(() => api.del(`${API}/${c.id}`), "comments.deleted");
        } }, icon("trash", { size: 16 }), t("actions.delete"))));
  }

  async function load() {
    mount(results, spinner());
    setQuery({ page: state.page > 1 ? state.page : "", q: state.q, status: state.status });
    try {
      const { items, meta } = await api.list(API, { page: state.page, q: state.q || undefined, status: state.status || undefined, limit: 24 });
      mount(results, items.length ? items.map(commentCard) : h("p", { class: "empty" }, t(state.q || state.status ? "list.emptyFiltered" : "comments.none")));
      mount(pager, pagination(meta, (p) => {
        state.page = p;
        load();
      }));
    } catch (err) {
      mount(results, h("p", { class: "empty empty--error" }, err.message));
    }
  }

  const search = h("input", { type: "search", class: "input", value: state.q, placeholder: t("comments.search"), "aria-label": t("comments.search") });
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      Object.assign(state, { q: search.value.trim(), page: 1 });
      load();
    }, 300);
  });
  const filters = h("div", { class: "segmented", role: "group", "aria-label": t("comments.filter") }, FILTERS.map((f) => {
    const btn = h("button", { type: "button", class: ["segmented__btn", f === state.status && "is-active"], "aria-pressed": String(f === state.status) }, f ? code("commentStatus", f) : t("members.all"));
    btn.addEventListener("click", () => {
      state.status = f;
      state.page = 1;
      filters.querySelectorAll(".segmented__btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });
      load();
    });
    return btn;
  }));

  page({
    title: t("comments.title"),
    breadcrumb: [{ label: t("comments.title") }],
    content: [
      h("p", { class: "page__lead muted" }, t("comments.lead")),
      statsHost,
      h("section", { class: "card list" }, h("div", { class: "toolbar", role: "search" }, h("div", { class: "toolbar__search" }, icon("search", { size: 18 }), search), filters)),
      results,
      pager,
    ],
  });
  refreshCounts();
  load();
}
