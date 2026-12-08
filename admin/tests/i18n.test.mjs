// Vérifie les textes de l'interface (sans navigateur) : mêmes clés en français et en anglais, et chaque clé écrite en dur dans
// le code (t("…"), label: "…", help: "…"…) existe. Les clés construites dynamiquement (`actions.${x}`) sont vérifiées par les
// listes connues de l'API (états, actions, alertes).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../js", import.meta.url));
const { default: fr } = await import("../js/locales/fr.js");
const { default: en } = await import("../js/locales/en.js");

const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const res = [];
const check = (name, problems) => res.push(problems.length ? `KO  ${name} -> ${problems.slice(0, 20).join(", ")}${problems.length > 20 ? " …" : ""}` : `OK  ${name}`);

const frKeys = new Set(flat(fr));
const enKeys = new Set(flat(en));
check("mêmes clés en français et en anglais", [...[...frKeys].filter((k) => !enKeys.has(k)).map((k) => `EN manque ${k}`), ...[...enKeys].filter((k) => !frKeys.has(k)).map((k) => `FR manque ${k}`)]);

const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".js") && !dir.endsWith("locales") ? [join(dir, f)] : []));
const used = new Set();
for (const file of files(root)) {
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/(?:\bt\(|(?:label|labelKey|title|help|placeholder|empty|emptyLabel)\s*:\s*)"([a-zA-Z]+\.[a-zA-Z.]+)"/g)) used.add(m[1]);
}
check(`clés utilisées dans le code (${used.size}) présentes`, [...used].filter((k) => !frKeys.has(k)));

const dynamic = [
  ...["NONE", "REQUESTED", "MEMBER"].map((s) => `codes.membership.${s}`),
  ...["total", "requested", "members", "community"].map((k) => `members.counts.${k}`),
  "languages.fr", "languages.en",
  ...["publish", "schedule", "unpublish", "cancel", "archive", "unarchive", "send", "retry", "delete", "restore"].flatMap((a) => [`actions.${a}`, `actionDone.${a}`]),
  ...["schedule", "cancel", "archive", "delete", "send", "retry"].map((a) => `actionHelp.${a}`),
  ...["DAILY_MESSAGES_MISSING", "NOTIFICATIONS_FAILED", "NOTIFICATIONS_LATE", "NOTIFICATIONS_PROVIDER_DISABLED", "SCHEDULER_LATE", "STORAGE_UPLOADS_STUCK"].map((a) => `alerts.${a}`),
  ...["DRAFT", "SCHEDULED", "PUBLISHED", "ENDED", "CANCELLED", "ARCHIVED", "DELETED", "SENDING", "SENT", "FAILED"].map((s) => `codes.state.${s}`),
  ...["events", "news", "dailyMessages", "sermons", "series", "people", "gallery", "notifications"].flatMap((m) => [`modules.${m}.title`, `modules.${m}.new`]),
  ...["events", "news", "dailyMessages", "sermons"].map((m) => `modules.${m}.singular`),
  ...["CREATED", "SCHEDULED", "RESCHEDULED", "SENDING", "SENT", "RETRY", "FAILED", "CANCELLED"].map((e) => `codes.logEvent.${e}`),
  "codes.role.ADMIN", "codes.role.SUPER_ADMIN", "languages.fr", "languages.en",
];
check("clés construites dynamiquement présentes", dynamic.filter((k) => !frKeys.has(k)));

console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
