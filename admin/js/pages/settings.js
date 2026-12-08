import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { page } from "../ui/layout.js";
import { createForm, panelHead, uploadFile } from "../ui/form.js";
import { spinner } from "../ui/table.js";
import { toast } from "../ui/toast.js";
import { t } from "../core/i18n.js";
import { buildPayload } from "../core/payload.js";
import * as api from "../core/api.js";

// Page Église (Super Admin, docs/CHURCH.md) : identité, présentation FR/EN, coordonnées, réseaux et horaires, en panneaux.
const API = "/admin/church";
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

// Éditeur des horaires : une ligne par culte (jour, début, fin, libellés FR/EN, actif), ajout et retrait.
function scheduleEditor(initial) {
  const list = h("div", { class: "schedules" });
  const rowOf = (s = { dayOfWeek: "SUNDAY", startTime: "08:30", endTime: "11:00", isActive: true, label: {} }) => {
    const day = h("select", { class: "input select", "aria-label": t("fields.day") }, DAYS.map((d) => h("option", { value: d, selected: d === s.dayOfWeek }, t(`codes.weekday.${d}`))));
    const start = h("input", { type: "time", class: "input", value: s.startTime, "aria-label": t("fields.startTime"), required: true });
    const end = h("input", { type: "time", class: "input", value: s.endTime, "aria-label": t("fields.endTime"), required: true });
    const fr = h("input", { type: "text", class: "input", value: s.label?.fr ?? "", maxlength: 60, placeholder: t("fields.scheduleLabel"), "aria-label": t("fields.scheduleLabel") });
    const en = h("input", { type: "text", class: "input", value: s.label?.en ?? "", maxlength: 60, placeholder: t("fields.scheduleLabelEn"), "aria-label": t("fields.scheduleLabelEn") });
    const active = h("input", { type: "checkbox", checked: s.isActive !== false });
    const row = h("div", { class: "schedule-row" },
      day, h("div", { class: "schedule-row__times" }, start, h("span", { "aria-hidden": "true" }, "–"), end), fr, en,
      h("label", { class: "check" }, active, h("span", {}, t("fields.activeShort"))),
      h("button", { type: "button", class: "icon-btn", title: t("settings.removeSchedule"), "aria-label": t("settings.removeSchedule"), onClick: () => row.remove() }, icon("trash", { size: 18 })));
    row.value = () => ({ dayOfWeek: day.value, startTime: start.value, endTime: end.value, isActive: active.checked, label: { fr: fr.value.trim() || null, en: en.value.trim() || null } });
    return row;
  };
  mount(list, initial.map(rowOf));
  const add = h("button", { type: "button", class: "btn btn--outline btn--small" }, icon("plus", { size: 16 }), t("settings.addSchedule"));
  add.addEventListener("click", () => {
    const row = rowOf();
    list.append(row);
    row.querySelector("select").focus();
  });
  const el = h("fieldset", { class: "form__section panel" }, panelHead("settings.schedules", "clock", "settings.schedulesHelp"), list, h("div", { class: "schedules__add" }, add));
  return { el, get: () => [...list.children].map((r) => r.value()) };
}

// Photo en grand (toucher la couverture ou le logo), comme sur le site.
function lightbox(url, alt, opener) {
  const close = () => {
    document.removeEventListener("keydown", onKey);
    box.remove();
    opener?.focus();
  };
  const onKey = (e) => e.key === "Escape" && close();
  const box = h("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": alt, onClick: (e) => e.target === box && close() },
    h("img", { src: url, alt }),
    h("button", { type: "button", class: "lightbox__close", "aria-label": t("common.close"), onClick: close }, icon("x", { size: 24 })));
  document.addEventListener("keydown", onKey);
  document.body.append(box);
  box.querySelector("button").focus();
}

// En-tête façon page Facebook, identique au site : couverture, logo qui chevauche, nom et slogan.
// Le bouton appareil photo change la photo tout de suite (envoi puis enregistrement), sans passer par le formulaire.
function profileHeader(data, onPhoto) {
  const head = h("section", { class: "church-profile" });
  const camera = (field, folder, label, cls) => {
    const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", class: "visually-hidden", "aria-label": label });
    const btn = h("button", { type: "button", class: `church-profile__camera ${cls}`, title: label, "aria-label": label, onClick: () => input.click() }, icon("camera", { size: 18 }), h("span", {}, label));
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      btn.classList.add("is-loading");
      btn.disabled = true;
      try {
        const uploaded = await uploadFile(file, folder);
        await onPhoto(field, uploaded);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        btn.classList.remove("is-loading");
        btn.disabled = false;
      }
    });
    return [btn, input];
  };
  const paint = (d) => {
    const cover = d.cover?.url
      ? h("button", { type: "button", class: "church-profile__cover-img", "aria-label": t("settings.enlargeCover"), onClick: (e) => lightbox(d.cover.url, t("fields.cover"), e.currentTarget) }, h("img", { src: d.cover.url, alt: "" }))
      : h("div", { class: "church-profile__cover-img church-profile__cover-img--empty" });
    const logoUrl = d.logo?.url ?? "assets/logo-light.png";
    head.replaceChildren(
      h("div", { class: "church-profile__cover" }, cover, camera("coverId", "branding/covers", t("settings.changeCover"), "church-profile__camera--cover")),
      h("div", { class: "church-profile__main" },
        h("div", { class: "church-profile__avatar" },
          h("button", { type: "button", class: "church-profile__logo", "aria-label": t("settings.enlargeLogo"), onClick: (e) => lightbox(logoUrl, t("fields.logo"), e.currentTarget) }, h("img", { src: logoUrl, alt: "" })),
          camera("logoId", "branding/logos", t("settings.changeLogo"), "church-profile__camera--logo")),
        h("div", { class: "church-profile__names" },
          h("h2", {}, d.name),
          d.translations?.fr?.slogan ? h("p", { class: "church-profile__slogan" }, d.translations.fr.slogan) : null,
          h("p", { class: "muted" }, t("settings.category")))));
  };
  paint(data);
  head.paint = paint;
  return head;
}

export async function renderSettings() {
  page({ title: t("settings.title"), content: spinner() });
  let data;
  try {
    data = await api.get(API);
  } catch (err) {
    return page({ title: t("settings.title"), content: h("div", { class: "card empty empty--error" }, h("p", {}, err.message)) });
  }

  const form = createForm({
    layout: "panels",
    sections: [
      { title: "settings.identity", icon: "church", description: "settings.identityHelp", fields: [
        { name: "name", type: "text", label: "fields.churchName", required: true, max: 120, wide: true },
        { name: "logoId", type: "upload", kind: "image", folder: "branding/logos", label: "fields.logo", nullable: true, help: "help.logo" },
        { name: "coverId", type: "upload", kind: "image", folder: "branding/covers", label: "fields.cover", nullable: true, help: "help.cover" },
      ] },
      { title: "settings.contact", icon: "phone", description: "settings.contactHelp", fields: [
        { name: "email", type: "email", label: "fields.email", max: 254 },
        { name: "phone", type: "tel", label: "fields.phone", max: 30 },
        { name: "whatsapp", type: "tel", label: "fields.whatsapp", max: 30 },
      ] },
      { title: "settings.social", icon: "link", description: "settings.socialHelp", fields: [
        { name: "facebookUrl", type: "url", label: "fields.facebookUrl", placeholder: "placeholders.facebook", wide: true },
        { name: "youtubeUrl", type: "url", label: "fields.youtubeUrl", placeholder: "placeholders.youtube", wide: true },
        { name: "tiktokUrl", type: "url", label: "fields.tiktokUrl", placeholder: "placeholders.tiktok", wide: true },
      ] },
    ],
    translations: { title: "settings.presentation", description: "settings.presentationHelp", required: [], fields: [
      { name: "slogan", type: "text", label: "fields.slogan", max: 150, wide: true },
      { name: "about", type: "textarea", label: "fields.about", max: 3000, rows: 5, wide: true },
      { name: "mission", type: "textarea", label: "fields.mission", max: 500, rows: 3, wide: true },
      { name: "address", type: "text", label: "fields.address", max: 200 },
      { name: "addressReference", type: "text", label: "fields.addressReference", max: 300 },
    ] },
  });
  const toForm = (d) => ({ ...d, logoId: d.logo, coverId: d.cover, translations: d.translations });
  form.set(toForm(data));
  // Identité d'abord, puis la présentation (le formulaire place les traductions en tête par défaut).
  const [identity] = form.el.querySelectorAll("fieldset.panel:not(.form__section--translations)");
  identity.after(form.el.querySelector(".form__section--translations"));
  let initial = form.get();
  let schedules = scheduleEditor(data.schedules);
  form.el.append(schedules.el);
  const scheduleKey = (list) => JSON.stringify(list);
  let initialSchedules = scheduleKey(schedules.get());

  // Photo changée depuis l'en-tête : enregistrée aussitôt, le champ du formulaire suit (les autres saisies restent).
  const header = profileHeader(data, async (field, file) => {
    const saved = await api.patch(API, { [field]: file.id });
    form.fields.get(field).set(field === "logoId" ? saved.logo : saved.cover);
    initial = { ...initial, [field]: file.id };
    header.paint(saved);
    toast(t(field === "logoId" ? "settings.logoChanged" : "settings.coverChanged"));
  });

  const save = h("button", { type: "submit", class: "btn btn--primary", form: form.id }, icon("check", { size: 18 }), t("common.save"));
  form.onSubmit(async (values) => {
    const body = buildPayload(values, initial, { requiredLanguages: ["fr", "en"] });
    const list = schedules.get();
    if (scheduleKey(list) !== initialSchedules) body.schedules = list;
    if (!Object.keys(body).length) return toast(t("messages.noChanges"), "info");
    const saved = await api.patch(API, body);
    form.set(toForm(saved));
    initial = form.get();
    header.paint(saved);
    const fresh = scheduleEditor(saved.schedules);
    schedules.el.replaceWith(fresh.el);
    schedules = fresh;
    initialSchedules = scheduleKey(schedules.get());
    toast(t("settings.saved"));
  }, save);

  const site = window.EVC_CONFIG?.siteUrl;
  page({
    title: t("settings.title"),
    breadcrumb: [{ label: t("settings.title") }],
    actions: [site ? h("a", { href: `${site}/#/church`, class: "btn btn--ghost", target: "_blank", rel: "noopener" }, icon("eye", { size: 18 }), t("settings.viewSite")) : null, save].filter(Boolean),
    content: h("div", { class: "settings" }, header, h("p", { class: "page__lead" }, t("settings.lead")), form.el),
  });
}
