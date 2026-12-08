import { h } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../core/i18n.js";
import { number } from "../core/format.js";

// Tableau responsive (UI_SYSTEM « Tableaux ») : colonnes triables, ligne cliquable, actions à droite.
// Sous 720 px, chaque ligne devient une carte (libellés repris par data-label).
// columns : [{ key, label (clé i18n), render(item) -> Node|texte, sort: "champ API", class }]
export function dataTable({ columns, items, sort = null, order = "desc", onSort = null, onOpen = null, actions = null, empty = "list.empty", caption = null }) {
  if (!items.length) return h("div", { class: "empty" }, icon("search", { size: 32 }), h("p", {}, t(empty)));

  const head = h("tr", {}, columns.map((c) => {
    if (!c.sort || !onSort) return h("th", { scope: "col", class: c.class }, t(c.label));
    const active = sort === c.sort;
    const next = active && order === "desc" ? "asc" : "desc";
    return h("th", { scope: "col", class: c.class, "aria-sort": active ? (order === "asc" ? "ascending" : "descending") : "none" },
      h("button", { type: "button", class: "th-sort", onClick: () => onSort(c.sort, active ? next : "desc") }, t(c.label), active ? icon(order === "asc" ? "chevronUp" : "chevronDown", { size: 14 }) : null));
  }), actions ? h("th", { scope: "col", class: "table__actions" }, h("span", { class: "visually-hidden" }, t("list.actions"))) : null);

  const rows = items.map((item) => {
    const open = onOpen ? () => onOpen(item) : null;
    const cells = columns.map((c, i) => {
      const content = c.render ? c.render(item) : item[c.key] ?? "—";
      // La première colonne porte le lien (accessible au clavier) ; la ligne entière reste cliquable à la souris.
      const inner = i === 0 && open ? h("a", { href: "#", class: "table__link", onClick: (e) => { e.preventDefault(); open(); } }, content) : content;
      return h(i === 0 ? "th" : "td", { scope: i === 0 ? "row" : null, class: c.class, dataset: { label: t(c.label) } }, inner);
    });
    return h("tr", { class: open ? "is-clickable" : null, onClick: (e) => open && !e.target.closest("a, button, input") && open() },
      cells,
      actions ? h("td", { class: "table__actions" }, actions(item)) : null);
  });

  return h("div", { class: "table-wrap" }, h("table", { class: "table" }, caption ? h("caption", { class: "visually-hidden" }, caption) : null, h("thead", {}, head), h("tbody", {}, rows)));
}

// Pagination : meta = { page, limit, total, totalPages }
export function pagination(meta, onPage) {
  if (!meta || meta.totalPages <= 1) return meta ? h("p", { class: "pagination__total" }, t("list.total", { count: meta.total, n: number(meta.total) })) : null;
  return h("nav", { class: "pagination", "aria-label": t("list.pagination") },
    h("p", { class: "pagination__total" }, t("list.total", { count: meta.total, n: number(meta.total) })),
    h("div", { class: "pagination__controls" },
      h("button", { type: "button", class: "icon-btn", disabled: meta.page <= 1, "aria-label": t("list.previous"), onClick: () => onPage(meta.page - 1) }, icon("chevronLeft")),
      h("span", { class: "pagination__page", "aria-current": "page" }, t("list.page", { page: meta.page, pages: meta.totalPages })),
      h("button", { type: "button", class: "icon-btn", disabled: meta.page >= meta.totalPages, "aria-label": t("list.next"), onClick: () => onPage(meta.page + 1) }, icon("chevronRight"))));
}

export const spinner = (labelKey = "common.loading") => h("div", { class: "loader", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("span", { class: "visually-hidden" }, t(labelKey)));
