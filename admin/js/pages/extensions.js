import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { createForm, uploadFile } from "../ui/form.js";
import { confirm, formModal } from "../ui/modal.js";
import { spinner } from "../ui/table.js";
import { toast, toastError } from "../ui/toast.js";
import { t } from "../core/i18n.js";
import * as fmt from "../core/format.js";
import * as api from "../core/api.js";

// Panneaux propres à un module, ajoutés sous la fiche générique (pages/resourceEdit.js).

const titleIn = (tr, lang = "fr") => tr?.[lang]?.title ?? null;

// ---------------------------------------------------------------------------
// Galerie : médias d'un album (import multiple, textes et tags, ordre, suppression, corbeille)
// ---------------------------------------------------------------------------
function galleryItems(album, { reload, locked }) {
  const host = h("div", { class: "media-grid__host" }, spinner());
  const base = `/admin/gallery/albums/${album.id}`;
  let items = [];

  const input = h("input", { type: "file", multiple: true, accept: "image/jpeg,image/png,image/webp,video/mp4,video/webm", class: "visually-hidden", id: `import-${album.id}` });
  const tags = h("input", { type: "text", class: "input", placeholder: t("form.tagsPlaceholder"), "aria-label": t("fields.tags") });
  const status = h("p", { class: "field__help", "aria-live": "polite" });

  input.addEventListener("change", async () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    if (files.length > 20) return toast(t("gallery.tooMany"), "error");
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    if (tags.value.trim()) form.append("tags", tags.value.trim());
    status.textContent = t("gallery.importing", { count: files.length });
    try {
      const report = await api.upload(`${base}/import`, form);
      const created = report.created?.length ?? 0;
      const failed = report.failed ?? [];
      status.textContent = t("gallery.report", { created, skipped: report.skipped?.length ?? 0, failed: failed.length });
      for (const f of failed) toast(`${f.originalFilename ?? ""} : ${f.reason ?? f.status}`, "error");
      if (created) toast(t("gallery.imported", { count: created }));
      reload();
    } catch (err) {
      status.textContent = "";
      toastError(err);
    }
  });

  async function load() {
    mount(host, spinner());
    try {
      items = (await api.list(`${base}/items`, { limit: 200 })).items;
      render();
    } catch (err) {
      mount(host, h("p", { class: "empty empty--error" }, err.message));
    }
  }

  async function move(index, delta) {
    const ids = items.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    try {
      await api.put(`${base}/items/order`, { itemIds: ids });
      await load();
      host.querySelector(`[data-id="${moved}"] [data-move="${delta < 0 ? "up" : "down"}"]`)?.focus();
    } catch (err) {
      toastError(err);
      load();
    }
  }

  async function edit(item) {
    const form = createForm({
      translations: { required: [], fields: [
        { name: "title", type: "text", label: "fields.title", max: 150, wide: true },
        { name: "altText", type: "text", label: "fields.altText", max: 250, wide: true, help: "help.altText" },
        { name: "description", type: "textarea", label: "fields.description", max: 2000, rows: 3, wide: true },
      ] },
      sections: [{ fields: [{ name: "tags", type: "tags", label: "fields.tags", wide: true }] }],
    });
    const values = { tags: item.tags, translations: item.translations };
    form.set(values);
    const initial = form.get();
    const saved = await formModal({
      title: t("gallery.editItem"),
      form,
      submit: async (v) => {
        const body = {};
        if (JSON.stringify(v.tags) !== JSON.stringify(initial.tags)) body.tags = v.tags;
        const tr = {};
        for (const lang of Object.keys(v.translations)) {
          const changed = Object.fromEntries(Object.entries(v.translations[lang]).filter(([k, val]) => (val ?? null) !== (initial.translations[lang][k] ?? null)));
          if (Object.keys(changed).length) tr[lang] = changed;
        }
        if (Object.keys(tr).length) body.translations = tr;
        if (Object.keys(body).length) await api.patch(`/admin/gallery/items/${item.id}`, body);
        return true;
      },
    });
    if (saved) {
      toast(t("messages.saved"));
      load();
    }
  }

  async function remove(item) {
    if (!(await confirm({ title: t("gallery.removeItem"), message: t("gallery.removeItemHelp"), confirmLabel: t("actions.delete"), danger: true }))) return;
    try {
      await api.del(`/admin/gallery/items/${item.id}`);
      toast(t("actionDone.delete"));
      reload();
    } catch (err) {
      toastError(err);
    }
  }

  function render() {
    if (!items.length) return mount(host, h("div", { class: "empty" }, icon("image", { size: 32 }), h("p", {}, t("gallery.empty"))));
    mount(host, h("ul", { class: "media-grid" }, items.map((item, index) => {
      const alt = item.translations?.fr?.altText ?? titleIn(item.translations) ?? item.file?.originalFilename ?? "";
      return h("li", { class: "media-card", dataset: { id: item.id } },
        h("div", { class: "media-card__thumb" },
          item.file?.thumbnailUrl || item.file?.url ? h("img", { src: item.file.thumbnailUrl ?? item.file.url, alt, loading: "lazy" }) : icon(item.type === "VIDEO" ? "video" : "image", { size: 32 }),
          item.type === "VIDEO" ? h("span", { class: "media-card__type" }, icon("video", { size: 14 }), fmt.duration(item.file?.duration)) : null),
        h("div", { class: "media-card__body" },
          h("p", { class: "media-card__title" }, titleIn(item.translations) ?? item.file?.originalFilename ?? "—"),
          item.tags?.length ? h("p", { class: "media-card__tags" }, item.tags.map((tag) => h("span", { class: "tag" }, tag))) : null),
        locked ? null : h("div", { class: "media-card__actions" },
          h("button", { type: "button", class: "icon-btn icon-btn--small", "aria-label": t("gallery.moveUp"), disabled: index === 0, dataset: { move: "up" }, onClick: () => move(index, -1) }, icon("chevronLeft", { size: 16 })),
          h("button", { type: "button", class: "icon-btn icon-btn--small", "aria-label": t("gallery.moveDown"), disabled: index === items.length - 1, dataset: { move: "down" }, onClick: () => move(index, 1) }, icon("chevronRight", { size: 16 })),
          h("button", { type: "button", class: "icon-btn icon-btn--small", "aria-label": t("common.edit"), onClick: () => edit(item) }, icon("edit", { size: 16 })),
          h("button", { type: "button", class: "icon-btn icon-btn--small icon-btn--danger", "aria-label": t("actions.delete"), onClick: () => remove(item) }, icon("trash", { size: 16 }))));
    })));
  }

  load();
  return h("section", { class: "card" },
    h("div", { class: "card__header" }, h("h2", { class: "card__title" }, t("gallery.items"), " ", h("span", { class: "muted" }, `(${album.itemCount ?? 0})`))),
    locked ? null : h("div", { class: "toolbar toolbar--import" },
      h("label", { for: input.id, class: "btn btn--outline" }, icon("upload", { size: 18 }), t("gallery.import")), input,
      h("div", { class: "toolbar__search" }, icon("star", { size: 16 }), tags),
      status),
    locked ? null : h("p", { class: "field__help" }, t("gallery.importHelp")),
    host);
}

// ---------------------------------------------------------------------------
// Prédications : documents PDF (ajout, titre, ordre implicite, retrait)
// ---------------------------------------------------------------------------
function sermonDocuments(sermon, { reload, locked }) {
  const input = h("input", { type: "file", accept: "application/pdf", multiple: true, class: "visually-hidden", id: `docs-${sermon.id}` });
  const status = h("p", { class: "field__help", "aria-live": "polite" });

  input.addEventListener("change", async () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    status.textContent = t("form.uploading");
    try {
      const uploaded = [];
      for (const file of files) uploaded.push(await uploadFile(file, "sermons/documents"));
      const report = await api.post(`/admin/sermons/${sermon.id}/documents`, { documents: uploaded.map((f) => ({ storageFileId: f.id })) });
      for (const f of report.failed ?? []) toast(f.reason ?? f.message ?? String(f.status), "error");
      toast(t("sermons.documentsAdded", { count: report.created?.length ?? uploaded.length }));
      reload();
    } catch (err) {
      status.textContent = "";
      toastError(err);
    }
  });

  const rename = async (doc) => {
    const form = createForm({ translations: { required: ["fr"], fields: [{ name: "title", type: "text", label: "fields.title", required: true, max: 150, wide: true }] } });
    form.set({ translations: doc.translations });
    const done = await formModal({
      title: t("sermons.renameDocument"),
      form,
      submit: async (v) => {
        const translations = { fr: { title: v.translations.fr.title } };
        if (v.translations.en.title) translations.en = { title: v.translations.en.title };
        else if (doc.translations.en) translations.en = null;
        await api.patch(`/admin/sermons/documents/${doc.id}`, { translations });
        return true;
      },
    });
    if (done) reload();
  };

  const remove = async (doc) => {
    if (!(await confirm({ title: t("sermons.removeDocument"), message: t("sermons.removeDocumentHelp"), confirmLabel: t("actions.remove"), danger: true }))) return;
    try {
      await api.del(`/admin/sermons/documents/${doc.id}`);
      reload();
    } catch (err) {
      toastError(err);
    }
  };

  const docs = sermon.documents ?? [];
  return h("section", { class: "card" },
    h("div", { class: "card__header" },
      h("h2", { class: "card__title" }, t("sermons.documents")),
      locked ? null : [h("label", { for: input.id, class: "btn btn--outline btn--small" }, icon("upload", { size: 16 }), t("sermons.addDocuments")), input]),
    status,
    docs.length
      ? h("ul", { class: "doc-list" }, docs.map((doc) => h("li", { class: "doc-list__item" },
        icon("file"),
        h("div", { class: "doc-list__text" },
          doc.url ? h("a", { href: doc.url, target: "_blank", rel: "noopener noreferrer" }, titleIn(doc.translations) ?? doc.originalFilename) : h("span", {}, titleIn(doc.translations) ?? doc.originalFilename),
          h("small", { class: "muted" }, [doc.originalFilename, doc.bytes ? fmt.bytes(doc.bytes) : null].filter(Boolean).join(" · "))),
        locked ? null : h("div", { class: "doc-list__actions" },
          h("button", { type: "button", class: "icon-btn icon-btn--small", "aria-label": t("common.edit"), onClick: () => rename(doc) }, icon("edit", { size: 16 })),
          h("button", { type: "button", class: "icon-btn icon-btn--small icon-btn--danger", "aria-label": t("actions.remove"), onClick: () => remove(doc) }, icon("trash", { size: 16 }))))))
      : h("p", { class: "muted" }, t("sermons.noDocuments")));
}

// ---------------------------------------------------------------------------
// Notifications : historique des tentatives et des changements d'état
// ---------------------------------------------------------------------------
function notificationHistory(notification) {
  const history = notification.history ?? [];
  return h("section", { class: "card" },
    h("h2", { class: "card__title" }, t("notifications.history")),
    history.length
      ? h("ol", { class: "timeline" }, history.map((e) => h("li", { class: `timeline__item timeline__item--${String(e.event).toLowerCase()}` },
        h("span", { class: "timeline__dot", "aria-hidden": "true" }),
        h("div", {},
          h("p", { class: "timeline__title" }, t(`codes.logEvent.${e.event}`), e.attempt ? h("span", { class: "muted" }, ` · ${t("fields.attempt")} ${e.attempt}`) : null),
          e.message ? h("p", { class: "timeline__text" }, e.message) : null,
          h("time", { class: "muted", datetime: e.createdAt }, fmt.dateTime(e.createdAt), e.adminId ? "" : ` · ${t("notifications.automatic")}`)))))
      : h("p", { class: "muted" }, t("notifications.noHistory")));
}

export const EXTENSIONS = { galleryItems, sermonDocuments, notificationHistory };
