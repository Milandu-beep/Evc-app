import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { avatar } from "../ui/avatar.js";
import { page } from "../ui/layout.js";
import { confirm } from "../ui/modal.js";
import { pagination, spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import { setQuery } from "../core/router.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Membres du site (Super Admin, docs/MEMBERS.md) : compteurs, demandes d'adhésion d'abord, une carte par membre avec ses actions.
const API = "/admin/members";
const FILTERS = ["", "REQUESTED", "MEMBER", "NONE"];

function statCards(counts) {
  const card = (key, value, iconName, filter) => h("a", { href: `#/members${filter ? `?membership=${filter}` : ""}`, class: "stat-card" },
    h("span", { class: "stat-card__icon", "aria-hidden": "true" }, icon(iconName)),
    h("span", { class: "stat-card__label" }, t(`members.counts.${key}`)),
    h("strong", { class: "stat-card__value" }, fmt.number(value)));
  return h("div", { class: "stats" },
    card("total", counts.total, "users", ""),
    card("requested", counts.requested, "bell", "REQUESTED"),
    card("members", counts.members, "church", "MEMBER"),
    card("community", counts.community, "user", "NONE"));
}

export function renderMembers(query = {}) {
  const state = { page: Number(query.page) || 1, q: query.q ?? "", membership: FILTERS.includes(query.membership) ? query.membership : "" };
  const results = h("div", { class: "member-grid", "aria-live": "polite" });
  const pager = h("div");
  const statsHost = h("div");

  async function refreshCounts() {
    try {
      mount(statsHost, statCards(await api.get(`${API}/counts`)));
    } catch {
      mount(statsHost);
    }
  }

  async function decide(m, patch, { title, message, danger = false, done }) {
    if (title && !(await confirm({ title, message, danger }))) return;
    try {
      await api.patch(`${API}/${m.id}`, patch);
      toast(t(done));
      load();
      refreshCounts();
    } catch (err) {
      toastError(err);
    }
  }

  function memberCard(m) {
    const name = `${m.firstName} ${m.lastName}`;
    const actions = [];
    if (m.membership === "REQUESTED") {
      actions.push(h("button", { type: "button", class: "btn btn--primary btn--small", onClick: () => decide(m, { membership: "MEMBER" }, { done: "members.accepted" }) }, icon("check", { size: 16 }), t("members.accept")));
      actions.push(h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => decide(m, { membership: "NONE" }, { title: t("members.declineTitle"), message: t("members.declineText", { name }), done: "members.declined" }) }, t("members.decline")));
    } else if (m.membership === "MEMBER") {
      actions.push(h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => decide(m, { membership: "NONE" }, { title: t("members.removeTitle"), message: t("members.removeText", { name }), danger: true, done: "members.removed" }) }, t("members.remove")));
    }
    actions.push(m.isActive
      ? h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => decide(m, { isActive: false }, { title: t("members.disableTitle"), message: t("members.disableText", { name }), danger: true, done: "members.disabled" }) }, t("members.disable"))
      : h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => decide(m, { isActive: true }, { done: "members.enabled" }) }, t("members.enable")));

    return h("article", { class: ["card", "member-card", m.membership === "REQUESTED" && "member-card--pending"], dataset: { id: m.id } },
      h("header", { class: "member-card__head" }, avatar(m, { className: "member-card__avatar" }),
        h("div", { class: "member-card__names" }, h("strong", {}, name), h("small", { class: "muted" }, m.email))),
      h("div", { class: "member-card__badges" },
        badge(m.membership, "membership", { REQUESTED: "warning", MEMBER: "primary", NONE: "neutral" }[m.membership]),
        m.isActive ? null : badge("INACTIVE", "status"),
        m.followsChurch ? h("span", { class: "badge badge--muted" }, icon("check", { size: 12 }), t("members.follows")) : null),
      h("dl", { class: "member-card__facts" },
        m.phone ? [h("dt", {}, t("fields.phone")), h("dd", {}, h("a", { href: `tel:${m.phone.replace(/[^+0-9]/g, "")}` }, m.phone))] : null,
        h("dt", {}, t("members.joined")), h("dd", {}, fmt.dateTime(m.createdAt)),
        m.membershipRequestedAt && m.membership === "REQUESTED" ? [h("dt", {}, t("members.requestedAt")), h("dd", {}, fmt.dateTime(m.membershipRequestedAt))] : null,
        h("dt", {}, t("fields.language")), h("dd", {}, t(`languages.${m.language}`))),
      h("footer", { class: "member-card__actions" }, actions));
  }

  async function load() {
    mount(results, spinner());
    setQuery({ page: state.page > 1 ? state.page : "", q: state.q, membership: state.membership });
    try {
      const { items, meta } = await api.list(API, { page: state.page, q: state.q || undefined, membership: state.membership || undefined, limit: 24 });
      mount(results, items.length ? items.map(memberCard) : h("p", { class: "empty" }, t(state.q || state.membership ? "list.emptyFiltered" : "members.none")));
      mount(pager, pagination(meta, (p) => {
        state.page = p;
        load();
      }));
    } catch (err) {
      mount(results, h("p", { class: "empty empty--error" }, err.message));
    }
  }

  const search = h("input", { type: "search", class: "input", value: state.q, placeholder: t("members.search"), "aria-label": t("members.search") });
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      Object.assign(state, { q: search.value.trim(), page: 1 });
      load();
    }, 300);
  });
  const filters = h("div", { class: "segmented", role: "group", "aria-label": t("fields.membership") }, FILTERS.map((f) => {
    const btn = h("button", { type: "button", class: ["segmented__btn", f === state.membership && "is-active"], "aria-pressed": String(f === state.membership) }, f ? code("membership", f) : t("members.all"));
    btn.addEventListener("click", () => {
      state.membership = f;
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
    title: t("members.title"),
    breadcrumb: [{ label: t("members.title") }],
    content: [
      h("p", { class: "page__lead muted" }, t("members.lead")),
      statsHost,
      h("section", { class: "card list" }, h("div", { class: "toolbar", role: "search" }, h("div", { class: "toolbar__search" }, icon("search", { size: 18 }), search), filters)),
      results,
      pager,
    ],
  });
  refreshCounts();
  load();
}
