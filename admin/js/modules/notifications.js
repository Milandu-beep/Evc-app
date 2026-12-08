import { h } from "../ui/dom.js";
import { badge } from "../ui/badge.js";
import * as fmt from "../core/format.js";
import { titleOf } from "./content.js";

// Notifications (docs/NOTIFICATIONS.md, API.md « Notifications ») : même moteur que les contenus, avec leurs propres états
// (DRAFT, SCHEDULED, SENDING, SENT, FAILED, CANCELLED) et actions (planifier, envoyer, annuler, relancer).
const STATUSES = ["DRAFT", "SCHEDULED", "SENDING", "SENT", "FAILED", "CANCELLED"];
const opts = (values, group) => values.map((value) => ({ value, labelKey: `codes.${group}.${value}` }));

export const notifications = {
  key: "notifications",
  route: "notifications",
  api: "/admin/notifications",
  permission: "NOTIFICATIONS",
  icon: "bell",
  stateFilter: { param: "status", values: STATUSES },
  statusKey: "status",
  stateKey: "status",
  defaultSort: { sort: "createdAt", order: "desc" },
  filters: [
    { name: "type", type: "select", label: "fields.notificationType", options: opts(["GENERAL", "EVENT", "NEWS", "DAILY_MESSAGE", "SERMON", "TEST"], "notificationType") },
    { name: "audience", type: "select", label: "fields.audience", options: opts(["ALL", "ADMINS", "MEMBERS", "VISITORS"], "audience") },
  ],
  columns: [
    { key: "title", label: "fields.title", render: (i) => h("span", {}, titleOf(i), i.automatic ? h("small", { class: "muted" }, ` · ${fmt.dateTime(i.createdAt)}`) : null) },
    { key: "type", label: "fields.notificationType", render: (i) => badge(i.type, "notificationType", "neutral"), class: "hide-sm" },
    { key: "audience", label: "fields.audience", render: (i) => badge(i.audience, "audience", "neutral"), class: "hide-sm" },
    { key: "status", label: "fields.state", render: (i) => badge(i.status, "state") },
    { key: "scheduledAt", label: "fields.sendDate", sort: "scheduledAt", render: (i) => fmt.dateTime(i.sentAt ?? i.scheduledAt) },
  ],
  form: {
    translations: { required: ["fr"], title: "sections.message", fields: [
      { name: "title", type: "text", label: "fields.title", required: true, max: 80, wide: true },
      { name: "message", type: "textarea", label: "fields.message", required: true, max: 240, rows: 3, wide: true },
      { name: "url", type: "text", label: "fields.link", max: 500, nullable: true, wide: true, help: "help.notificationUrl", placeholder: "placeholders.url" },
    ] },
    sections: [
      { title: "sections.sending", fields: [
        { name: "audience", type: "select", label: "fields.audience", options: opts(["ALL", "ADMINS", "MEMBERS", "VISITORS"], "audience"), required: true, noEmpty: true },
        { name: "scheduledAt", type: "datetime", label: "fields.scheduledAt", createOnly: true, help: "help.scheduledAt" },
      ] },
    ],
  },
  defaults: { audience: "ALL" },
  toForm: (i) => ({ ...i, translations: Object.fromEntries(Object.entries(i.translations ?? {}).map(([l, tr]) => [l, { title: tr.title, message: tr.message, url: tr.url }])) }),
  transitions: [
    { action: "send", icon: "send", from: ["DRAFT", "SCHEDULED"], confirm: true },
    { action: "schedule", icon: "clock", from: ["DRAFT", "SCHEDULED"], body: { name: "scheduledAt", type: "datetime", label: "fields.scheduledAt", required: true } },
    { action: "cancel", label: "cancelNotification", icon: "ban", from: ["DRAFT", "SCHEDULED"], danger: true, body: { name: "reason", type: "textarea", label: "fields.reason", max: 300 } },
    { action: "retry", icon: "refresh", from: ["FAILED", "CANCELLED"], confirm: true },
  ],
  deletable: ["DRAFT", "SENT", "FAILED", "CANCELLED"],
  readOnly: ["SENDING", "SENT", "FAILED", "CANCELLED"],
  summary: (i) => [
    ["fields.notificationType", i.type ? badge(i.type, "notificationType", "neutral") : null],
    ["fields.scheduledAt", i.scheduledAt ? fmt.dateTime(i.scheduledAt) : null],
    ["fields.sentAt", i.sentAt ? fmt.dateTime(i.sentAt) : null],
    ["fields.recipients", i.recipients !== null && i.recipients !== undefined ? fmt.number(i.recipients) : null],
    ["fields.attempts", i.attempts ? String(i.attempts) : null],
    ["fields.error", i.errorMessage ?? null],
  ],
  extensions: ["notificationHistory"],
};
