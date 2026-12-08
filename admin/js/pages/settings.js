import { h, mount } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { page } from "../ui/layout.js";
import { createForm, panelHead } from "../ui/form.js";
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

  const save = h("button", { type: "submit", class: "btn btn--primary", form: form.id }, icon("check", { size: 18 }), t("common.save"));
  form.onSubmit(async (values) => {
    const body = buildPayload(values, initial, { requiredLanguages: ["fr", "en"] });
    const list = schedules.get();
    if (scheduleKey(list) !== initialSchedules) body.schedules = list;
    if (!Object.keys(body).length) return toast(t("messages.noChanges"), "info");
    const saved = await api.patch(API, body);
    form.set(toForm(saved));
    initial = form.get();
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
    content: h("div", { class: "settings" }, h("p", { class: "page__lead" }, t("settings.lead")), form.el),
  });
}
