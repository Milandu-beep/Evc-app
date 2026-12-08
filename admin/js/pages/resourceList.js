import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { dataTable, pagination, spinner } from "../ui/table.js";
import { page } from "../ui/layout.js";
import { toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import { navigate, setQuery } from "../core/router.js";
import * as api from "../core/api.js";

// Liste générique d'un module de contenu : recherche, filtres (état, filtres propres au module), corbeille, tri, pagination.
// L'état de la liste vit dans l'URL (#/news?state=DRAFT&page=2) : un rechargement ou un retour arrière le conserve.
export function renderList(mod, query = {}, extraActions = []) {
  const state = {
    page: Number(query.page) || 1,
    q: query.q ?? "",
    deleted: query.deleted === "true",
    sort: query.sort ?? mod.defaultSort?.sort,
    order: query.order ?? mod.defaultSort?.order ?? "desc",
    [mod.stateFilter.param]: query[mod.stateFilter.param] ?? "",
    ...Object.fromEntries((mod.filters ?? []).map((f) => [f.name, query[f.name] ?? ""])),
  };
  const results = h("div", { class: "list__results", "aria-live": "polite", "aria-busy": "false" });
  let controller = null;

  async function load() {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    results.setAttribute("aria-busy", "true");
    mount(results, spinner());
    setQuery({ ...state, page: state.page > 1 ? state.page : "", deleted: state.deleted ? "true" : "" });
    try {
      const body = await api.request("GET", mod.api, { signal, query: { ...state, limit: 20, deleted: state.deleted || undefined } });
      if (signal.aborted) return;
      const meta = body.meta;
      mount(results,
        dataTable({
          columns: mod.columns,
          items: body.data ?? [],
          sort: state.sort,
          order: state.order,
          onSort: (sort, order) => Object.assign(state, { sort, order, page: 1 }) && load(),
          onOpen: (item) => navigate(`/${mod.route}/${item.id}`),
          empty: state.deleted ? "list.emptyTrash" : state.q || hasFilters() ? "list.emptyFiltered" : "list.empty",
          caption: t(`modules.${mod.key}.title`),
        }),
        pagination(meta, (p) => {
          state.page = p;
          load();
          results.scrollIntoView({ block: "start", behavior: "smooth" });
        }));
    } catch (err) {
      if (err.name === "AbortError") return;
      mount(results, h("div", { class: "empty empty--error" }, icon("alert", { size: 32 }), h("p", {}, err.message),
        h("button", { type: "button", class: "btn btn--outline btn--small", onClick: load }, t("common.retry"))));
      toastError(err);
    } finally {
      if (!signal.aborted) results.setAttribute("aria-busy", "false");
    }
  }

  const hasFilters = () => Boolean(state[mod.stateFilter.param] || (mod.filters ?? []).some((f) => state[f.name]));

  // --- Barre de filtres ---
  const search = h("input", { type: "search", class: "input", value: state.q, placeholder: t("list.search"), "aria-label": t("list.search") });
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = search.value.trim();
      state.page = 1;
      load();
    }, 300);
  });

  const select = (name, labelKey, options, current) => {
    const el = h("select", { class: "input select", "aria-label": t(labelKey) },
      h("option", { value: "" }, `${t(labelKey)} : ${t("list.all")}`),
      options.map((o) => h("option", { value: o.value, selected: String(o.value) === String(current) }, o.labelKey ? t(o.labelKey) : o.label)));
    el.addEventListener("change", () => {
      state[name] = el.value;
      state.page = 1;
      load();
    });
    return el;
  };

  const stateSelect = select(mod.stateFilter.param, "fields.state", mod.stateFilter.values.map((v) => ({ value: v, label: code("state", v) })), state[mod.stateFilter.param]);
  const extra = (mod.filters ?? []).map((f) => {
    if (f.type === "bool") return select(f.name, f.label, [{ value: "true", labelKey: "common.yes" }, { value: "false", labelKey: "common.no" }], state[f.name]);
    const el = select(f.name, f.label, f.options ?? [], state[f.name]);
    if (f.load) f.load().then((options) => {
      for (const o of options) el.append(h("option", { value: o.value, selected: o.value === state[f.name] }, o.label));
    }).catch(() => {});
    return el;
  });

  const trash = h("button", { type: "button", class: ["btn", "btn--ghost", "btn--small", state.deleted && "is-active"], "aria-pressed": String(state.deleted) }, icon("trash", { size: 16 }), t("list.trash"));
  trash.addEventListener("click", () => {
    state.deleted = !state.deleted;
    state.page = 1;
    trash.classList.toggle("is-active", state.deleted);
    trash.setAttribute("aria-pressed", String(state.deleted));
    load();
  });

  const toolbar = h("div", { class: "toolbar", role: "search" },
    h("div", { class: "toolbar__search" }, icon("search", { size: 18 }), search),
    stateSelect, extra, trash);

  page({
    title: t(`modules.${mod.key}.title`),
    breadcrumb: [{ label: t(`modules.${mod.key}.title`) }],
    actions: [...extraActions, h("a", { href: `#/${mod.route}/new`, class: "btn btn--primary" }, icon("plus", { size: 18 }), t(`modules.${mod.key}.new`))],
    content: h("section", { class: "card list" }, toolbar, results),
  });
  load();
}
