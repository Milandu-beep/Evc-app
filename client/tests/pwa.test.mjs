// Vérifie l'application installable (docs/PUBLIC_SITE.md §6) : la liste SHELL du service worker contient exactement les fichiers
// du site (aucun oubli, aucun fichier disparu), le manifeste est complet et ses icônes existent à la bonne taille.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const res = [];
const check = (ok, label, detail = "") => res.push(`${ok ? "OK" : "KO"}  ${label}${ok || !detail ? "" : ` -> ${detail}`}`);
const walk = (dir) => readdirSync(join(ROOT, dir)).flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`) : [`${dir}/${f}`]));

const sw = readFileSync(join(ROOT, "sw.js"), "utf8");
const shell = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]/, "]"));
// L'image d'aperçu des liens partagés (assets/og-image.png, docs/SEO.md) n'est lue que par les réseaux sociaux : pas en réserve.
const expected = ["./", "index.html", "config.js", "manifest.webmanifest", ...walk("css"), ...walk("assets").filter((f) => f !== "assets/og-image.png"), ...walk("js")];
const missing = expected.filter((f) => !shell.includes(f));
const stale = shell.filter((f) => !expected.includes(f));
check(missing.length === 0, "service worker : chaque fichier du site est mis en réserve", missing.join(", "));
check(stale.length === 0, "service worker : aucun fichier inexistant dans la réserve", stale.join(", "));
check(new Set(shell).size === shell.length, "service worker : aucun doublon");

const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8"));
check(["name", "short_name", "start_url", "scope", "display", "theme_color", "background_color"].every((k) => manifest[k]), "manifeste : champs requis présents");
const size = (file) => {
  const b = readFileSync(join(ROOT, file));
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; // en-tête PNG (IHDR)
};
const icons = manifest.icons.filter((i) => existsSync(join(ROOT, i.src)) && size(i.src) === i.sizes);
check(icons.length === manifest.icons.length, "manifeste : icônes présentes, aux tailles annoncées");
check(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable") && manifest.icons.some((i) => i.sizes === "192x192"), "manifeste : icônes 192, 512 et masquable");
const html = readFileSync(join(ROOT, "index.html"), "utf8");
check(html.includes('rel="manifest"') && html.includes('rel="apple-touch-icon"'), "index.html : manifeste et icône iPhone liés");

console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
