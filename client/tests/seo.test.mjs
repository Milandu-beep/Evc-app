// Vérifie le référencement du site public (docs/SEO.md) : titre et description avec les mots-clés « Église Vie Céleste »,
// « EVC » et « Vivre sur la terre comme au ciel », adresse canonique, aperçu des liens partagés (Open Graph), données
// structurées schema.org lisibles, robots.txt et plan du site cohérents, administration exclue des moteurs.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ADMIN = fileURLToPath(new URL("../../admin/", import.meta.url));
const res = [];
const check = (ok, label, detail = "") => res.push(`${ok ? "OK" : "KO"}  ${label}${ok || !detail ? "" : ` -> ${detail}`}`);
const html = readFileSync(join(ROOT, "index.html"), "utf8");
const meta = (attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1] ?? null;
const KEYWORDS = ["Église Vie Céleste", "EVC", "Vivre sur la terre comme au ciel"];

const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
check(KEYWORDS.every((k) => title.includes(k)), "titre : les trois mots-clés", title);
const description = meta("name", "description") ?? "";
check(KEYWORDS.every((k) => description.toLowerCase().includes(k.toLowerCase())) && description.length <= 160, "description : les trois mots-clés, 160 caractères au plus", `${description.length} : ${description}`);
const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
check(/^https:\/\/[^/]+\/$/.test(canonical ?? ""), "adresse canonique absolue", canonical);
check(meta("property", "og:url") === canonical && meta("property", "og:title")?.includes("EVC"), "Open Graph : adresse et titre");
const og = meta("property", "og:image") ?? "";
const ogFile = og.replace(canonical, "");
const png = existsSync(join(ROOT, ogFile)) ? readFileSync(join(ROOT, ogFile)) : null;
check(og.startsWith(canonical) && png && `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` === "1200x630", "aperçu des liens : image 1200 x 630 présente", og);
check(meta("name", "twitter:card") === "summary_large_image", "aperçu des liens : grande image");

const blocks = [...html.matchAll(/<script type="application\/ld\+json" id="([^"]+)">([^<]*)<\/script>/g)].map(([, id, json]) => {
  try {
    return { id, data: JSON.parse(json) };
  } catch {
    return { id, data: null };
  }
});
const site = blocks.find((b) => b.id === "ld-site")?.data;
const church = blocks.find((b) => b.id === "ld-church")?.data;
check(blocks.length === 2 && blocks.every((b) => b.data), "données structurées : JSON valide", blocks.map((b) => b.id).join());
check(site?.["@type"] === "WebSite" && site.alternateName.includes("EVC") && site.url === canonical, "données structurées : site « EVC »");
check(church?.["@type"] === "Church" && church.slogan === "Vivre sur la terre comme au ciel" && church.alternateName.includes("EVC") && church.address?.addressLocality === "Kinshasa", "données structurées : fiche de l'église");
check(/<h1>[^<]*Église Vie Céleste[^<]*<\/h1>/.test(html), "contenu lisible sans JavaScript : titre de l'église");

const robots = readFileSync(join(ROOT, "robots.txt"), "utf8");
check(/Allow: \//.test(robots) && robots.includes(`Sitemap: ${canonical}sitemap.xml`), "robots.txt : site ouvert, plan du site annoncé");
const sitemap = readFileSync(join(ROOT, "sitemap.xml"), "utf8");
check(sitemap.includes(`<loc>${canonical}</loc>`) && sitemap.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), "plan du site : accueil");
const verification = readdirSync(ROOT).filter((f) => /^google[0-9a-f]+\.html$/.test(f));
check(verification.length === 1 && readFileSync(join(ROOT, verification[0]), "utf8").trim() === `google-site-verification: ${verification[0]}`, "Search Console : fichier de validation publié", verification.join());
const adminHtml = readFileSync(join(ADMIN, "index.html"), "utf8");
check(readFileSync(join(ADMIN, "robots.txt"), "utf8").includes("Disallow: /") && adminHtml.includes('content="noindex, nofollow"'), "administration : exclue des moteurs");

console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
