import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { badge } from "../ui/badge.js";
import { createForm } from "../ui/form.js";
import { confirm, formModal } from "../ui/modal.js";
import { page } from "../ui/layout.js";
import { spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t } from "../core/i18n.js";
import { navigate } from "../core/router.js";
import { buildPayload } from "../core/payload.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";
import { titleOf } from "../modules/content.js";
import { EXTENSIONS } from "./extensions.js";

// Fiche générique d'un module de contenu : formulaire (traductions FR/EN, champs, médias), état, actions de publication,
// suppression et restauration. id = "new" pour une création.
export async function renderEdit(mod, id) {
  const isNew = id === "new";
  const listCrumb = { label: t(`modules.${mod.key}.title`), href: `#/${mod.route}` };

  if (isNew) {
    page({ title: t(`modules.${mod.key}.new`), breadcrumb: [listCrumb, { label: t("common.new") }], content: spinner() });
    return showForm(null);
  }
  page({ title: t("common.loading"), breadcrumb: [listCrumb], content: spinner() });
  try {
    showForm(await api.get(`${mod.api}/${id}`));
  } catch (err) {
    page({ title: t("errors.title"), breadcrumb: [listCrumb], content: h("div", { class: "card empty empty--error" }, icon("alert", { size: 32 }), h("p", {}, err.message), h("a", { href: `#/${mod.route}`, class: "btn btn--outline" }, t("common.backToList"))) });
  }

  function showForm(item) {
    // Champs réservés à la création (ex. date d'envoi d'une notification : ensuite, action « Planifier »)
    const formDef = isNew ? mod.form : { ...mod.form, sections: (mod.form.sections ?? []).map((sec) => ({ ...sec, fields: sec.fields.filter((f) => !f.createOnly) })).filter((sec) => sec.fields.length) };
    const form = createForm(formDef);
    const defaults = typeof mod.defaults === "function" ? mod.defaults() : mod.defaults ?? {};
    form.set(item ? mod.toForm(item) : { ...defaults, translations: {} });
    const initial = item ? form.get() : null;

    const status = item?.[mod.statusKey];
    const locked = item && (item.deletedAt || (mod.readOnly ?? []).includes(status));
    const save = h("button", { type: "submit", class: "btn btn--primary", form: form.id }, icon("check", { size: 18 }), t(isNew ? "common.create" : "common.save"));
    if (locked) {
      form.el.querySelectorAll("fieldset").forEach((fs) => (fs.disabled = true));
      save.disabled = true;
    }

    form.onSubmit(async (values) => {
      const body = buildPayload(values, initial, { requiredLanguages: mod.form.translations?.required ?? [] });
      if (isNew) {
        const created = await api.post(mod.api, body);
        toast(t("messages.created"));
        navigate(`/${mod.route}/${created.id}`, { replace: true });
        return;
      }
      if (!Object.keys(body).length) return toast(t("messages.noChanges"), "info");
      await api.patch(`${mod.api}/${item.id}`, body);
      toast(t("messages.saved"));
      renderEdit(mod, item.id);
    }, save);

    const title = item ? (mod.title ? mod.title(item) : titleOf(item)) : t(`modules.${mod.key}.new`);
    page({
      title,
      breadcrumb: [listCrumb, { label: item ? title : t("common.new") }],
      wide: true,
      actions: [h("a", { href: `#/${mod.route}`, class: "btn btn--ghost" }, icon("chevronLeft", { size: 18 }), t("common.back")), save],
      content: h("div", { class: "edit" },
        h("div", { class: "edit__main" },
          locked ? h("div", { class: "alert alert--info", role: "note" }, icon("info"), h("p", {}, t(item.deletedAt ? "messages.inTrash" : "messages.readOnly"))) : null,
          h("section", { class: "card" }, form.el),
          item ? (mod.extensions ?? []).map((name) => EXTENSIONS[name]?.(item, { mod, reload: () => renderEdit(mod, item.id), locked })) : null),
        item ? sidePanel(item) : h("aside", { class: "edit__side" }, h("section", { class: "card" }, h("p", { class: "muted" }, t("messages.createFirst"))))),
    });
  }

  function sidePanel(item) {
    const status = item[mod.statusKey];
    const run = async (button, fn) => {
      button.disabled = true;
      button.classList.add("is-loading");
      try {
        await fn();
      } catch (err) {
        toastError(err);
      } finally {
        button.disabled = false;
        button.classList.remove("is-loading");
      }
    };

    const transitions = item.deletedAt ? [] : (mod.transitions ?? []).filter((tr) => tr.from.includes(status));
    const buttons = transitions.map((tr) => {
      const key = tr.label ?? tr.action;
      const button = h("button", { type: "button", class: ["btn", "btn--block", tr.danger ? "btn--danger-outline" : tr.action === "publish" ? "btn--primary" : "btn--outline"], dataset: { action: tr.action } },
        icon(tr.icon, { size: 18 }), t(`actions.${key}`));
      button.addEventListener("click", () => run(button, async () => {
        let body = {};
        if (tr.body) {
          const f = createForm({ sections: [{ fields: [tr.body] }] });
          const values = await formModal({ title: t(`actions.${key}`), description: t(`actionHelp.${key}`), form: f, submitLabel: t(`actions.${key}`), danger: tr.danger, submit: (v) => v });
          if (!values) return;
          body = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== ""));
        } else if (tr.confirm && !(await confirm({ title: t(`actions.${key}`), message: t(`actionHelp.${key}`), confirmLabel: t(`actions.${key}`) }))) return;
        await api.post(`${mod.api}/${item.id}/${tr.action}`, body);
        toast(t(`actionDone.${key}`));
        renderEdit(mod, item.id);
      }));
      return button;
    });

    const removable = !item.deletedAt && (mod.deletable ?? []).includes(status);
    const remove = removable ? h("button", { type: "button", class: "btn btn--block btn--danger-outline" }, icon("trash", { size: 18 }), t("actions.delete")) : null;
    remove?.addEventListener("click", () => run(remove, async () => {
      if (!(await confirm({ title: t("actions.delete"), message: t("actionHelp.delete"), confirmLabel: t("actions.delete"), danger: true }))) return;
      await api.del(`${mod.api}/${item.id}`);
      toast(t("actionDone.delete"));
      navigate(`/${mod.route}`);
    }));
    const restore = item.deletedAt ? h("button", { type: "button", class: "btn btn--block btn--primary" }, icon("restore", { size: 18 }), t("actions.restore")) : null;
    restore?.addEventListener("click", () => run(restore, async () => {
      await api.post(`${mod.api}/${item.id}/restore`);
      toast(t("actionDone.restore"));
      renderEdit(mod, item.id);
    }));

    const summary = (mod.summary?.(item) ?? []).filter(([, v]) => v !== null && v !== undefined && v !== "—");
    return h("aside", { class: "edit__side" },
      h("section", { class: "card status-card" },
        h("h2", { class: "card__title" }, t("sections.status")),
        h("div", { class: "status-card__badges" }, item.deletedAt ? badge("DELETED", "state") : badge(item[mod.stateKey], "state"), item.isFeatured ? h("span", { class: "badge badge--accent" }, t("fields.isFeatured")) : null),
        summary.length ? h("dl", { class: "meta" }, summary.map(([k, v]) => [h("dt", {}, t(k)), h("dd", {}, v)])) : null,
        buttons.length || remove || restore ? h("div", { class: "status-card__actions" }, buttons, restore, remove) : null,
        !removable && !item.deletedAt && (mod.deletable ?? []).length ? h("p", { class: "field__help" }, t("help.deleteRule")) : null),
      h("section", { class: "card" },
        h("h2", { class: "card__title" }, t("sections.history")),
        h("dl", { class: "meta" },
          h("dt", {}, t("fields.createdAt")), h("dd", {}, fmt.dateTime(item.createdAt)),
          h("dt", {}, t("fields.updatedAt")), h("dd", {}, fmt.dateTime(item.updatedAt)),
          item.publishedAt ? [h("dt", {}, t("fields.publishedAt")), h("dd", {}, fmt.dateTime(item.publishedAt))] : null,
          item.deletedAt ? [h("dt", {}, t("fields.deletedAt")), h("dd", {}, fmt.dateTime(item.deletedAt))] : null)));
  }
}

