import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { avatar } from "../ui/avatar.js";
import { page } from "../ui/layout.js";
import { createForm } from "../ui/form.js";
import { confirm, formModal } from "../ui/modal.js";
import { dataTable, pagination, spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t, code } from "../core/i18n.js";
import { navigate, setQuery } from "../core/router.js";
import * as fmt from "../core/format.js";
import * as session from "../core/session.js";
import * as api from "../core/api.js";

// Gestion des administrateurs (Super Admin, docs/AUTH.md §4). Garde-fous repris dans l'interface (on ne peut ni changer son
// propre rôle, ni se désactiver, ni se supprimer) ; le serveur les applique de toute façon (409).
const API = "/admin/admins";
const PERMISSIONS = ["EVENTS", "NEWS", "DAILY_MESSAGES", "GALLERY", "SERMONS", "PEOPLE", "NOTIFICATIONS"];
const permissionOptions = PERMISSIONS.map((p) => ({ value: p, labelKey: `codes.permission.${p}` }));
const roleOptions = ["ADMIN", "SUPER_ADMIN"].map((r) => ({ value: r, labelKey: `codes.role.${r}` }));
const PHOTO = { name: "photoId", type: "upload", kind: "image", folder: "profiles/admins", label: "fields.profilePhoto", nullable: true, wide: true, help: "help.profilePhoto" };
const PHONE = { name: "phone", type: "tel", label: "fields.phone", max: 30, help: "help.phone", autocomplete: "tel" };
const crumb = () => ({ label: t("modules.admins.title"), href: "#/admins" });

// Les permissions ne s'appliquent qu'à un Admin : la case est grisée pour un Super Admin (il les a toutes).
function bindRolePermissions(form) {
  const role = form.fields.get("role");
  const perms = form.fields.get("permissions");
  const sync = () => perms.setDisabled(role.get() === "SUPER_ADMIN");
  role.input.addEventListener("change", sync);
  sync();
}

export function renderAdminList(query = {}) {
  const state = { page: Number(query.page) || 1, q: query.q ?? "", role: query.role ?? "", active: query.active ?? "", deleted: query.deleted === "true" };
  const results = h("div", { "aria-live": "polite" });

  async function load() {
    mount(results, spinner());
    setQuery({ ...state, page: state.page > 1 ? state.page : "", deleted: state.deleted ? "true" : "" });
    try {
      const { items, meta } = await api.list(API, { ...state, deleted: state.deleted || undefined, limit: 20 });
      mount(results,
        dataTable({
          columns: [
            { key: "name", label: "fields.name", render: (a) => h("span", { class: "cell-title" }, avatar(a), h("span", {}, `${a.firstName} ${a.lastName}`, h("br"), h("small", { class: "muted" }, a.email))) },
            { key: "role", label: "fields.role", render: (a) => badge(a.role, "role") },
            { key: "permissions", label: "fields.permissions", render: (a) => (a.role === "SUPER_ADMIN" ? t("admins.allPermissions") : t("admins.permissionCount", { count: a.permissions.length })), class: "hide-sm" },
            { key: "isActive", label: "fields.state", render: (a) => (a.deletedAt ? badge("DELETED", "state") : badge(a.isActive ? "ACTIVE" : "INACTIVE", "status")) },
          ],
          items,
          onOpen: (a) => navigate(`/admins/${a.id}`),
          empty: state.deleted ? "list.emptyTrash" : "list.emptyFiltered",
        }),
        pagination(meta, (p) => {
          state.page = p;
          load();
        }));
    } catch (err) {
      mount(results, h("p", { class: "empty empty--error" }, err.message));
    }
  }

  const search = h("input", { type: "search", class: "input", value: state.q, placeholder: t("list.search"), "aria-label": t("list.search") });
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => Object.assign(state, { q: search.value.trim(), page: 1 }) && load(), 300);
  });
  const select = (name, labelKey, options) => {
    const el = h("select", { class: "input select", "aria-label": t(labelKey) }, h("option", { value: "" }, `${t(labelKey)} : ${t("list.all")}`),
      options.map((o) => h("option", { value: o.value, selected: o.value === state[name] }, t(o.labelKey))));
    el.addEventListener("change", () => Object.assign(state, { [name]: el.value, page: 1 }) && load());
    return el;
  };
  const trash = h("button", { type: "button", class: ["btn", "btn--ghost", "btn--small", state.deleted && "is-active"], "aria-pressed": String(state.deleted) }, icon("trash", { size: 16 }), t("list.trash"));
  trash.addEventListener("click", () => {
    state.deleted = !state.deleted;
    trash.classList.toggle("is-active", state.deleted);
    trash.setAttribute("aria-pressed", String(state.deleted));
    state.page = 1;
    load();
  });

  const create = h("button", { type: "button", class: "btn btn--primary" }, icon("plus", { size: 18 }), t("modules.admins.new"));
  create.addEventListener("click", async () => {
    const form = createForm({ sections: [{ fields: [
      { name: "firstName", type: "text", label: "fields.firstName", required: true, max: 80 },
      { name: "lastName", type: "text", label: "fields.lastName", required: true, max: 80 },
      { name: "email", type: "email", label: "fields.email", required: true, max: 254 },
      PHONE,
      { name: "password", type: "password", label: "fields.initialPassword", required: true, minLength: 10, autocomplete: "new-password", help: "help.initialPassword", wide: true },
      { name: "role", type: "select", label: "fields.role", options: roleOptions, required: true, noEmpty: true },
      { name: "permissions", type: "checks", label: "fields.permissions", options: permissionOptions, wide: true, help: "help.permissions" },
      PHOTO,
    ] }] });
    form.set({ role: "ADMIN", permissions: PERMISSIONS });
    bindRolePermissions(form);
    const created = await formModal({ title: t("modules.admins.new"), form, submitLabel: t("common.create"), submit: (v) => api.post(API, { ...v, permissions: v.role === "SUPER_ADMIN" ? undefined : v.permissions }) });
    if (created?.id) {
      toast(t("messages.created"));
      navigate(`/admins/${created.id}`);
    }
  });

  page({
    title: t("modules.admins.title"),
    breadcrumb: [{ label: t("modules.admins.title") }],
    actions: [create],
    content: h("section", { class: "card list" },
      h("div", { class: "toolbar", role: "search" }, h("div", { class: "toolbar__search" }, icon("search", { size: 18 }), search),
        select("role", "fields.role", roleOptions),
        select("active", "fields.state", [{ value: "true", labelKey: "codes.status.ACTIVE" }, { value: "false", labelKey: "codes.status.INACTIVE" }]),
        trash),
      results),
  });
  load();
}

export async function renderAdminEdit(id) {
  page({ title: t("common.loading"), breadcrumb: [crumb()], content: spinner() });
  let admin;
  try {
    admin = await api.get(`${API}/${id}`);
  } catch (err) {
    return page({ title: t("errors.title"), breadcrumb: [crumb()], content: h("div", { class: "card empty empty--error" }, h("p", {}, err.message)) });
  }
  const self = admin.id === session.admin()?.id;
  const reload = () => renderAdminEdit(id);

  const form = createForm({ sections: [
    { title: "sections.general", fields: [
      { name: "firstName", type: "text", label: "fields.firstName", required: true, max: 80 },
      { name: "lastName", type: "text", label: "fields.lastName", required: true, max: 80 },
      { name: "email", type: "email", label: "fields.email", required: true, max: 254 },
      PHONE,
      { name: "role", type: "select", label: "fields.role", options: roleOptions, required: true, noEmpty: true, help: self ? "help.selfRole" : null },
      { name: "isActive", type: "checkbox", label: "fields.isActive" },
    ] },
    { title: "fields.profilePhoto", fields: [{ ...PHOTO, label: "fields.photo" }] },
    { title: "fields.permissions", fields: [{ name: "permissions", type: "checks", label: "fields.permissions", options: permissionOptions, wide: true, help: "help.permissions" }] },
  ] });
  form.set({ ...admin, photoId: admin.photo });
  bindRolePermissions(form);
  if (self) {
    form.fields.get("role").input.disabled = true;
    form.fields.get("isActive").input.disabled = true;
  }
  if (admin.deletedAt) form.el.querySelectorAll("fieldset").forEach((fs) => (fs.disabled = true));
  const initial = form.get();
  const save = h("button", { type: "submit", class: "btn btn--primary", form: form.id, disabled: Boolean(admin.deletedAt) }, icon("check", { size: 18 }), t("common.save"));
  form.onSubmit(async (v) => {
    const body = Object.fromEntries(Object.entries(v).filter(([k, val]) => JSON.stringify(val) !== JSON.stringify(initial[k])));
    if (self) {
      delete body.role;
      delete body.isActive;
    }
    if (!Object.keys(body).length) return toast(t("messages.noChanges"), "info");
    await api.patch(`${API}/${id}`, body);
    toast(t("messages.saved"));
    reload();
  }, save);

  const action = (label, iconName, cls, fn) => {
    const b = h("button", { type: "button", class: `btn btn--block ${cls}` }, icon(iconName, { size: 18 }), t(label));
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await fn();
      } catch (err) {
        toastError(err);
      } finally {
        b.disabled = false;
      }
    });
    return b;
  };

  const actions = admin.deletedAt
    ? [action("actions.restore", "restore", "btn--primary", async () => {
      await api.post(`${API}/${id}/restore`);
      toast(t("admins.restored"));
      reload();
    })]
    : [
      action("admins.setPassword", "key", "btn--outline", async () => {
        const f = createForm({ sections: [{ fields: [{ name: "password", type: "password", label: "fields.newPassword", required: true, minLength: 10, autocomplete: "new-password", help: "help.password", wide: true }] }] });
        const result = await formModal({ title: t("admins.setPassword"), description: t("admins.setPasswordHelp"), form: f, submit: (v) => api.post(`${API}/${id}/password`, { password: v.password }) });
        if (result) toast(t("admins.passwordSet", { count: result.sessionsClosed }));
        reload();
      }),
      action("admins.revokeSessions", "logout", "btn--outline", async () => {
        if (!(await confirm({ title: t("admins.revokeSessions"), message: t("admins.revokeSessionsHelp"), confirmLabel: t("admins.revokeSessions") }))) return;
        const { sessionsClosed } = await api.post(`${API}/${id}/revoke-sessions`);
        toast(t("admins.sessionsClosed", { count: sessionsClosed }));
        reload();
      }),
      self ? null : action("actions.delete", "trash", "btn--danger-outline", async () => {
        if (!(await confirm({ title: t("actions.delete"), message: t("admins.deleteHelp"), confirmLabel: t("actions.delete"), danger: true }))) return;
        await api.del(`${API}/${id}`);
        toast(t("actionDone.delete"));
        navigate("/admins");
      }),
    ];

  const name = `${admin.firstName} ${admin.lastName}`;
  page({
    title: name,
    breadcrumb: [crumb(), { label: name }],
    wide: true,
    actions: [h("a", { href: "#/admins", class: "btn btn--ghost" }, icon("chevronLeft", { size: 18 }), t("common.back")), save],
    content: h("div", { class: "edit" },
      h("div", { class: "edit__main" }, h("section", { class: "card" }, form.el)),
      h("aside", { class: "edit__side" },
        h("section", { class: "card status-card" },
          h("h2", { class: "card__title" }, t("sections.status")),
          h("div", { class: "status-card__badges" }, badge(admin.role, "role"), admin.deletedAt ? badge("DELETED", "state") : badge(admin.isActive ? "ACTIVE" : "INACTIVE", "status")),
          h("dl", { class: "meta" },
            h("dt", {}, t("fields.email")), h("dd", {}, admin.email),
            h("dt", {}, t("admins.openSessions")), h("dd", {}, fmt.number(admin.openSessions)),
            h("dt", {}, t("fields.createdAt")), h("dd", {}, fmt.dateTime(admin.createdAt)),
            h("dt", {}, t("fields.permissions")), h("dd", { class: "cell-badges" }, admin.permissions.map((p) => h("span", { class: "badge badge--neutral" }, code("permission", p))))),
          h("div", { class: "status-card__actions" }, actions)))),
  });
}
