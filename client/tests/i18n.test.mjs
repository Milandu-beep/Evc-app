// Vérifie que les fichiers de langue ont les mêmes clés et que toute clé t("…") utilisée dans le code existe.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../js/", import.meta.url));
const { default: fr } = await import(join(ROOT, "locales/fr.js"));
const { default: en } = await import(join(ROOT, "locales/en.js"));
const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
const has = (o, key) => key.split(".").reduce((n, k) => (n && typeof n === "object" ? n[k] : undefined), o) !== undefined;
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".js") ? [join(dir, f)] : []));

const res = [];
const kf = keys(fr);
const ke = keys(en);
const missing = [...kf.filter((k) => !ke.includes(k)).map((k) => `en: ${k}`), ...ke.filter((k) => !kf.includes(k)).map((k) => `fr: ${k}`)];
res.push(missing.length ? `KO  mêmes clés en français et en anglais -> ${missing.join(", ")}` : "OK  mêmes clés en français et en anglais");

const used = new Set();
for (const file of files(ROOT).filter((f) => !f.includes("/locales/"))) {
  for (const m of readFileSync(file, "utf8").matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
}
const unknown = [...used].filter((k) => !has(fr, k));
res.push(unknown.length ? `KO  clés utilisées présentes -> ${unknown.join(", ")}` : `OK  clés utilisées dans le code (${used.size}) présentes`);

// Clés construites : kinds.<type>, codes.weekday.<jour>, church.tabs.<onglet>, social.<réseau>, events.<when>
const dynamic = ["kinds.news", "kinds.sermon", "kinds.album", "kinds.event", "codes.weekday.SUNDAY", "church.tabs.posts", "church.tabs.about", "church.tabs.photos", "social.facebook", "social.youtube", "social.tiktok", "events.upcoming", "events.past", "nav.darkMode", "nav.lightMode", "member.status.NONE", "member.status.REQUESTED", "member.status.MEMBER"];
const absent = dynamic.filter((k) => !has(fr, k));
res.push(absent.length ? `KO  clés construites -> ${absent.join(", ")}` : "OK  clés construites dynamiquement présentes");
console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
