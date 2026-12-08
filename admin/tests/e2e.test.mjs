// Tests de bout en bout de l'interface d'administration (docs/ADMIN_FRONTEND.md §6).
// Démarre l'API (base de server/.env, faux fournisseur de stockage : rien n'est envoyé chez Cloudinary ; fournisseur de
// notifications « fake ») et l'interface, puis pilote Chrome sans interface. Tout ce qui est créé porte une étiquette
// unique et est supprimé à la fin. Interdit avec NODE_ENV=production. Durée : environ 2 minutes (attente de l'expiration
// d'un jeton d'accès d'une minute pour vérifier le rafraîchissement automatique).
// Lancer : cd admin && npm run test:e2e   (CHROME_PATH=… si Chrome n'est pas trouvé ; SHOTS=<dossier> pour garder des captures)
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { serve } from "../scripts/serve.mjs";
import { createRequire } from "node:module";

const SERVER_DIR = fileURLToPath(new URL("../../server/", import.meta.url));
process.chdir(SERVER_DIR); // .env du serveur
process.env.JWT_EXPIRES_IN = "1m";
process.env.NOTIFICATIONS_PROVIDER = "fake";
await import(join(SERVER_DIR, "tests/helpers/safety.mjs"));
const { default: app } = await import(join(SERVER_DIR, "src/app.js"));
const { prismaRaw } = await import(join(SERVER_DIR, "src/config/prisma.js"));
const { default: CloudinaryProvider } = await import(join(SERVER_DIR, "src/services/storage/providers/cloudinary.provider.js"));
const sharp = createRequire(join(SERVER_DIR, "package.json"))("sharp");
const bcrypt = (await import(join(SERVER_DIR, "node_modules/bcrypt/bcrypt.js"))).default;

// Faux stockage (comme tests/storage.stub.test.mjs du serveur)
CloudinaryProvider.prototype.put = async ({ publicId, bytes }) => ({ publicId, url: `https://stub/${publicId}`, secureUrl: `https://stub/${publicId}`, bytes });
CloudinaryProvider.prototype.destroy = async () => true;
CloudinaryProvider.prototype.urlFor = (f, o = {}) => `data:image/gif;base64,R0lGODlhAQABAAAAACw=#${o.thumbnail ? "t" : "f"}${f.publicId}`;

const CHROME = process.env.CHROME_PATH ?? ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => existsSync(p));
if (!CHROME) {
  console.error("Chrome introuvable : définir CHROME_PATH");
  process.exit(1);
}

const tag = `e2e${randomBytes(3).toString("hex")}`;
const SHOTS = process.env.SHOTS ?? null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const started = new Date();
const API_PORT = 3131;
const UI_PORT = 5511;
const UI = `http://localhost:${UI_PORT}/`;
const apiServer = app.listen(API_PORT);
const uiServer = await serve(UI_PORT);
const tmp = mkdtempSync(join(tmpdir(), "evc-e2e-"));
const res = [];
const consoleErrors = [];
const apiErrors = [];
const watchApi = (p) => p.on("response", async (r) => {
  if (r.url().includes("/api/") && r.status() >= 400 && r.status() !== 401) apiErrors.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()} ${(await r.text().catch(() => "")).slice(0, 200)}`);
});
const t = async (name, fn) => {
  apiErrors.length = 0;
  try {
    await fn();
    res.push(`OK  ${name}`);
  } catch (e) {
    const toasts = await page?.evaluate(() => [...document.querySelectorAll(".toast, .alert, .form__errors")].map((x) => x.textContent.trim()).filter(Boolean).join(" | ")).catch(() => "");
    res.push(`KO  ${name} -> ${String(e.message).slice(0, 300)}${toasts ? ` [écran : ${toasts.slice(0, 300)}]` : ""}${apiErrors.length ? ` [API : ${apiErrors.splice(0).slice(-3).join(" ; ")}]` : ""}`);
    await page?.screenshot({ path: join(tmp, `${res.length}.png`) }).catch(() => {});
  }
};
const must = (c, m) => {
  if (!c) throw new Error(m);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Images uniques (couleur aléatoire) : le stockage dédoublonne les fichiers identiques.
async function image(name) {
  const file = join(tmp, `${tag}-${name}.png`);
  await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: Math.floor(Math.random() * 255), g: Math.floor(Math.random() * 255), b: Math.floor(Math.random() * 255) } } }).png().toFile(file);
  return file;
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
let page;
const refreshCalls = [];

async function newPage(context, lang = "fr") {
  const p = await context.newPage();
  watchApi(p);
  await p.setViewport({ width: 1366, height: 900 });
  await p.setRequestInterception(true);
  p.on("request", (r) => {
    const url = r.url();
    if (url.endsWith("/config.js")) return r.respond({ status: 200, contentType: "text/javascript", body: `window.EVC_CONFIG = Object.freeze({ apiBaseUrl: "http://localhost:${API_PORT}/api" });` });
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) return r.respond({ status: 200, contentType: "text/css", body: "" });
    if (url.includes("/auth/refresh") && r.method() === "POST") refreshCalls.push(Date.now()); // hors pré-vérification CORS
    return r.continue();
  });
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && consoleErrors.push(m.text()));
  p.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  p.on("dialog", (d) => d.dismiss());
  await p.evaluateOnNewDocument((l) => localStorage.setItem("evc.admin.lang", l), lang);
  return p;
}

// --- Aides de pilotage ---
const idle = async (p = page) => {
  await p.waitForFunction(() => !document.querySelector(".loader, .btn.is-loading, .boot"), { timeout: 15000 });
  await sleep(150);
};
const go = async (hash, p = page) => {
  await p.evaluate((h) => (window.location.hash = h), hash);
  await sleep(100);
  await idle(p);
};
const text = (p = page) => p.evaluate(() => document.body.innerText);
const hashPath = (p = page) => p.evaluate(() => window.location.hash);
const setValue = (selector, value, p = page) =>
  p.$eval(selector, (el, v) => {
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
const type = async (selector, value, p = page) => {
  await p.$eval(selector, (el) => (el.value = ""));
  await p.type(selector, value);
};
const click = async (label, p = page, scope = "") => {
  await p.locator(`${scope} button::-p-text(${JSON.stringify(label)}), ${scope} a::-p-text(${JSON.stringify(label)})`).setTimeout(8000).click();
  await sleep(150);
};
const modalConfirm = async (label, p = page) => {
  await p.waitForSelector(".modal", { timeout: 5000 });
  await click(label, p, ".modal");
  await p.waitForFunction(() => !document.querySelector(".modal-overlay"), { timeout: 8000 });
  await idle(p);
};
const toastSeen = (snippet, p = page) => p.waitForFunction((s) => [...document.querySelectorAll(".toast")].some((x) => x.textContent.includes(s)), { timeout: 8000 }, snippet);
const saveForm = async (p = page) => {
  await p.click(".page__actions button[type=submit]");
  await sleep(300);
  await idle(p);
};
const idFromHash = async (p = page) => (await hashPath(p)).split("/").pop();
const overflow = (p = page) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const superCtx = await browser.createBrowserContext();
page = await newPage(superCtx);
let loginAt = 0;

try {
  await t("connexion : refus d'un mauvais mot de passe (message), puis tableau de bord avec indicateurs, alertes et agenda", async () => {
    await page.goto(UI, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("input[name=email]");
    await page.type("input[name=email]", process.env.SEED_ADMIN_EMAIL);
    await page.type("input[name=password]", "mauvais-mot-de-passe");
    await page.click("button[type=submit]");
    await page.waitForSelector(".form__errors:not([hidden])");
    must((await text()).includes("Email ou mot de passe incorrect"), "message d'erreur");
    await type("input[name=password]", process.env.SEED_ADMIN_PASSWORD);
    await page.click("button[type=submit]");
    await page.waitForSelector(".stats .stat-card", { timeout: 10000 });
    loginAt = Date.now();
    await idle();
    const body = await text();
    must(body.includes("Tableau de bord") && body.includes("À traiter") && body.includes("prochains jours") && body.includes("Activité récente"), "blocs du tableau de bord");
    must((await page.$$(".stat-card")).length === 7, "7 cartes (Super Admin)");
    must((await page.$$(".nav__link")).length === 14, "menu complet : " + (await page.$$(".nav__link")).length);
    must(await page.evaluate(() => !localStorage.getItem("evc.admin.refresh") && Boolean(sessionStorage.getItem("evc.admin.refresh"))), "jeton de rafraîchissement dans sessionStorage uniquement");
  });

  let newsId;
  await t("actualité : création (FR + image), erreurs de validation affichées sous le champ, publication", async () => {
    await go("#/news/new");
    await saveForm();
    must(await page.$(".field--invalid [name='translations.fr.title']"), "erreur sous le titre (422 de l'API)");
    await type("[name='translations.fr.title']", `Actualité ${tag}`);
    await type("[name='translations.fr.content']", "Un texte <b>brut</b> pour les fidèles.");
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.click(".field--upload label.btn")]);
    await chooser.accept([await image("news")]);
    await page.waitForSelector(".upload__image", { timeout: 10000 });
    await saveForm();
    await page.waitForFunction(() => /#\/news\/[0-9a-f-]{36}$/.test(location.hash), { timeout: 8000 });
    newsId = await idFromHash();
    const row = await prismaRaw.news.findUnique({ where: { id: newsId }, include: { translations: true } });
    must(row && row.status === "DRAFT" && row.coverImageId && row.translations.length === 1, "brouillon avec image");
    await click("Publier");
    await toastSeen("Publié");
    await idle();
    must((await prismaRaw.news.findUnique({ where: { id: newsId } })).status === "PUBLISHED", "publiée en base");
    must((await page.$eval(".status-card .badge", (b) => b.textContent)) === "Publié", "badge");
  });

  await t("actualité : traduction anglaise ajoutée puis retirée ; seules les valeurs modifiées sont envoyées", async () => {
    const patches = [];
    const onReq = (r) => r.method() === "PATCH" && patches.push(r.postData());
    page.on("request", onReq);
    await page.click("[role=tab][data-lang=en]");
    await type("[name='translations.en.title']", `News ${tag}`);
    await type("[name='translations.en.content']", "English text.");
    await saveForm();
    await toastSeen("Modifications enregistrées");
    must(JSON.parse(patches[0]).translations?.en?.title === `News ${tag}` && !("isFeatured" in JSON.parse(patches[0])) && !JSON.parse(patches[0]).translations.fr, "corps minimal : " + patches[0]);
    must((await prismaRaw.newsTranslation.count({ where: { newsId } })) === 2, "anglais enregistré");
    await page.click("[role=tab][data-lang=en]");
    await type("[name='translations.en.title']", "");
    await type("[name='translations.en.content']", "");
    await saveForm();
    await toastSeen("Modifications enregistrées");
    must(JSON.parse(patches[1]).translations.en === null, "anglais retiré : " + patches[1]);
    must((await prismaRaw.newsTranslation.count({ where: { newsId } })) === 1, "anglais supprimé en base");
    page.off("request", onReq);
  });

  await t("actualité : archivage (confirmation, lecture seule), désarchivage, corbeille et restauration", async () => {
    await click("Archiver", page, ".status-card");
    await modalConfirm("Archiver");
    must((await text()).includes("lecture seule"), "lecture seule");
    must(await page.$eval(".page__actions button[type=submit]", (b) => b.disabled), "enregistrement désactivé");
    await click("Désarchiver");
    await toastSeen("Désarchivé");
    await idle();
    await click("Supprimer", page, ".status-card");
    await modalConfirm("Supprimer");
    await page.waitForFunction(() => location.hash.startsWith("#/news") && !/[0-9a-f-]{36}/.test(location.hash));
    await idle();
    must(!(await text()).includes(`Actualité ${tag}`), "absente de la liste");
    await click("Corbeille");
    await idle();
    must((await text()).includes(`Actualité ${tag}`), "dans la corbeille");
    await page.locator(`a::-p-text(Actualité ${tag})`).click();
    await idle();
    await click("Restaurer");
    await toastSeen("Restauré");
    must(!(await prismaRaw.news.findUnique({ where: { id: newsId } })).deletedAt, "restaurée");
  });

  await t("liste : recherche, filtre d'état et pagination conservés dans l'URL ; texte jamais interprété comme du HTML", async () => {
    await prismaRaw.news.update({ where: { id: newsId }, data: { translations: { updateMany: { where: { language: "fr" }, data: { title: `<img src=x onerror="window.__xss=1"> ${tag}` } } } } });
    await go("#/news");
    await type(".toolbar input[type=search]", tag);
    await sleep(600);
    await idle();
    must((await hashPath()).includes(`q=${tag}`), "recherche dans l'URL");
    must((await page.$$(".table tbody tr")).length === 1, "un résultat");
    must(await page.evaluate(() => window.__xss === undefined && !document.querySelector(".table img[src='x']")), "aucune injection");
    must((await text()).includes("<img src=x"), "texte affiché tel quel");
    await page.select(".toolbar select", "ARCHIVED");
    await idle();
    must((await text()).includes("Aucun résultat"), "filtre d'état");
    await page.reload({ waitUntil: "domcontentloaded" });
    await idle();
    must((await page.$eval(".toolbar select", (s) => s.value)) === "ARCHIVED" && (await page.$eval(".toolbar input[type=search]", (i) => i.value)) === tag, "filtres restaurés après rechargement");
  });

  await t("événement : dates saisies à l'heure de Kinshasa, programmation, annulation avec motif", async () => {
    await go("#/events/new");
    await type("[name='translations.fr.title']", `Culte ${tag}`);
    await type("[name='translations.fr.description']", "Culte de louange.");
    await setValue("[name=startsAt]", "2027-03-14T08:30");
    await page.select("[name=type]", "SERVICE");
    await saveForm();
    await page.waitForFunction(() => /#\/events\/[0-9a-f-]{36}$/.test(location.hash));
    const id = await idFromHash();
    const ev = await prismaRaw.event.findUnique({ where: { id } });
    must(ev.startsAt.toISOString() === "2027-03-14T07:30:00.000Z" && ev.type === "SERVICE" && ev.color === null, "date UTC et couleur absente : " + ev.startsAt.toISOString() + " " + ev.color);
    must((await page.$eval("[name=startsAt]", (i) => i.value)) === "2027-03-14T08:30", "relue à l'heure locale");
    await click("Programmer", page, ".status-card");
    await page.waitForSelector(".modal [name=publishAt]");
    await setValue(".modal [name=publishAt]", "2027-03-01T09:00");
    await modalConfirm("Programmer");
    const sched = await prismaRaw.event.findUnique({ where: { id } });
    must(sched.status === "SCHEDULED" && sched.publishAt.toISOString() === "2027-03-01T08:00:00.000Z", "programmé");
    await click("Publier");
    await toastSeen("Publié");
    await idle();
    await click("Annuler l'événement");
    await page.waitForSelector(".modal [name=reason]");
    await page.type(".modal [name=reason]", "Intempéries");
    await modalConfirm("Annuler l'événement");
    must((await prismaRaw.event.findUnique({ where: { id } })).status === "CANCELLED", "annulé");
    must((await text()).includes("Annulé"), "badge annulé");
  });

  await t("galerie : album, import de 2 photos (rapport), ordre, tags, publication", async () => {
    await go("#/gallery/new");
    await type("[name='translations.fr.title']", `Album ${tag}`);
    await saveForm();
    await page.waitForFunction(() => /#\/gallery\/[0-9a-f-]{36}$/.test(location.hash));
    const albumId = await idFromHash();
    await idle();
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.click(".toolbar--import label.btn")]);
    await chooser.accept([await image("g1"), await image("g2")]);
    await toastSeen("2 médias ajoutés");
    await page.waitForFunction(() => document.querySelectorAll(".media-card").length === 2, { timeout: 10000 });
    const before = await page.$$eval(".media-card", (els) => els.map((e) => e.dataset.id));
    await page.click(`.media-card[data-id="${before[0]}"] [data-move=down]`);
    await page.waitForFunction((first) => document.querySelector(".media-card")?.dataset.id !== first, { timeout: 8000 }, before[0]);
    const order = (await prismaRaw.galleryItem.findMany({ where: { albumId }, orderBy: { position: "asc" } })).map((i) => i.id);
    must(order[0] === before[1] && order[1] === before[0], "ordre enregistré");
    await idle();
    const editBtn = `.media-card[data-id="${order[0]}"] .media-card__actions button:nth-child(3)`;
    await page.waitForSelector(editBtn, { timeout: 8000 });
    await page.click(editBtn);
    await page.waitForSelector(".modal [name=tags]");
    await page.type(".modal [name=tags]", "Baptême 2026, jeunesse");
    await modalConfirm("Enregistrer");
    const tagged = await prismaRaw.galleryItem.findUnique({ where: { id: order[0] } });
    must(tagged.tags.join() === "bapteme-2026,jeunesse", "tags normalisés : " + tagged.tags);
    await click("Publier");
    await toastSeen("Publié");
    must((await prismaRaw.galleryAlbum.findUnique({ where: { id: albumId } })).status === "PUBLISHED", "album publié");
  });

  await t("prédication : prédicateur choisi parmi les personnes, lien YouTube, document PDF", async () => {
    const person = await prismaRaw.person.create({ data: { firstName: "Pasteur", lastName: `Test${tag}`, slug: `pasteur-${tag}`, categories: ["PASTOR"] } });
    await go("#/sermons/new");
    await type("[name='translations.fr.title']", `Prédication ${tag}`);
    await setValue("[name='translations.fr.verseReferences']", "Jean 3:16\nRomains 8:28");
    await page.waitForFunction((id) => [...document.querySelectorAll("[name=preacherId] option")].some((o) => o.value === id), {}, person.id);
    await page.select("[name=preacherId]", person.id);
    await type("[name=youtubeUrl]", "https://youtu.be/dQw4w9WgXcQ");
    await page.$eval("details.form__section--more", (d) => (d.open = true)); // série et tags : dans « Plus d'options »
    await type("[name=tags]", "Foi, Espérance");
    await saveForm();
    await page.waitForFunction(() => /#\/sermons\/[0-9a-f-]{36}$/.test(location.hash));
    const id = await idFromHash();
    const s = await prismaRaw.sermon.findUnique({ where: { id }, include: { speakers: true, translations: true } });
    must(s.youtubeId === "dQw4w9WgXcQ" && s.speakers.length === 1 && s.speakers[0].personId === person.id && s.speakers[0].role === "PREACHER", "intervenant et YouTube");
    must(s.translations[0].verseReferences.join("|") === "Jean 3:16|Romains 8:28" && s.tags.join() === "foi,esperance", "versets et tags");
    await idle();
    must((await page.$eval("[name=preacherId]", (s) => s.value)) === person.id, "prédicateur relu");
    const pdf = join(tmp, `${tag}-plan.pdf`);
    const { writeFileSync } = await import("node:fs");
    writeFileSync(pdf, `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%${tag}\n%%EOF\n`);
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.click(`label[for="docs-${id}"]`)]);
    await chooser.accept([pdf]);
    await toastSeen("1 document ajouté");
    await page.waitForSelector(".doc-list__item", { timeout: 8000 });
    must((await prismaRaw.sermonDocument.count({ where: { sermonId: id } })) === 1, "document rattaché");
    // Changer seulement le titre n'envoie pas preacherId (les intervenants restent intacts)
    const patches = [];
    const onReq = (r) => r.method() === "PATCH" && patches.push(r.postData());
    page.on("request", onReq);
    await type("[name='translations.fr.title']", `Prédication modifiée ${tag}`);
    await saveForm();
    await toastSeen("Modifications enregistrées");
    page.off("request", onReq);
    must(!("preacherId" in JSON.parse(patches[0])), "preacherId non renvoyé : " + patches[0]);
  });

  await t("notifications : création planifiée, annulation avec motif et historique ; notification de test envoyée", async () => {
    await go("#/notifications/new");
    await type("[name='translations.fr.title']", `Rappel ${tag}`);
    await type("[name='translations.fr.message']", "Culte dimanche à 8 h 30.");
    await setValue("[name=scheduledAt]", "2027-01-10T07:00");
    await saveForm();
    await page.waitForFunction(() => /#\/notifications\/[0-9a-f-]{36}$/.test(location.hash));
    const id = await idFromHash();
    await idle();
    const n = await prismaRaw.notification.findUnique({ where: { id } });
    must(n.status === "SCHEDULED" && n.scheduledAt.toISOString() === "2027-01-10T06:00:00.000Z", "planifiée");
    must(!(await page.$("[name=scheduledAt]")), "date d'envoi absente de la fiche (action « Programmer »)");
    await click("Annuler l'envoi", page, ".status-card");
    await page.waitForSelector(".modal [name=reason]");
    await page.type(".modal [name=reason]", "Doublon");
    await modalConfirm("Annuler l'envoi");
    must((await prismaRaw.notification.findUnique({ where: { id } })).status === "CANCELLED", "annulée");
    must((await text()).includes("Historique") && (await page.$$(".timeline__item")).length >= 2, "historique affiché");
    await go("#/notifications");
    await click("Notification de test");
    await page.waitForSelector(".modal [name=title]");
    await page.type(".modal [name=title]", `Test ${tag}`);
    await modalConfirm("Envoyer maintenant");
    await page.waitForFunction(() => /#\/notifications\/[0-9a-f-]{36}$/.test(location.hash));
    await idle();
    const test = await prismaRaw.notification.findUnique({ where: { id: await idFromHash() } });
    must(test.type === "TEST" && test.status === "SENT", "test envoyé : " + test.status);
  });

  await t("rafraîchissement automatique : après expiration du jeton d'accès (1 min), la navigation continue sans reconnexion", async () => {
    // Le jeton peut déjà avoir été renouvelé pendant les tests précédents : on attend 62 s après le dernier.
    const wait = 62_000 - (Date.now() - Math.max(loginAt, refreshCalls.at(-1) ?? 0));
    if (wait > 0) await sleep(wait);
    const before = refreshCalls.length;
    await go("#/events");
    must((await page.$$(".table tbody tr")).length >= 1, "liste chargée");
    must(refreshCalls.length === before + 1, `un seul rafraîchissement (${refreshCalls.length - before})`);
    must(!(await page.$(".login")), "toujours connecté");
  });

  let limited;
  const limitedPassword = `Limite-${randomBytes(6).toString("hex")}`;
  await t("administrateurs : création d'un Admin limité aux actualités, permissions enregistrées", async () => {
    await go("#/admins");
    await click("Nouvel administrateur");
    await page.waitForSelector(".modal [name=email]");
    await page.type(".modal [name=firstName]", "Limité");
    await page.type(".modal [name=lastName]", tag);
    await page.type(".modal [name=email]", `limite-${tag}@test.local`);
    await page.type(".modal [name=password]", limitedPassword);
    await page.$$eval(".modal .check__input", (boxes) => boxes.forEach((b) => b.checked = b.value === "NEWS"));
    await modalConfirm("Créer");
    await page.waitForFunction(() => /#\/admins\/[0-9a-f-]{36}$/.test(location.hash));
    limited = await prismaRaw.admin.findUnique({ where: { email: `limite-${tag}@test.local` } });
    must(limited && limited.role === "ADMIN" && limited.permissions.join() === "NEWS", "permissions : " + limited?.permissions);
  });

  const limitedCtx = await browser.createBrowserContext();
  const other = await newPage(limitedCtx);
  await t("permissions : l'Admin limité ne voit que ses modules ; page interdite affichée proprement ; anglais", async () => {
    await other.goto(UI, { waitUntil: "domcontentloaded" });
    await other.waitForSelector("input[name=email]");
    await other.type("input[name=email]", `limite-${tag}@test.local`);
    await other.type("input[name=password]", limitedPassword);
    await other.click("button[type=submit]");
    await other.waitForSelector(".stats", { timeout: 10000 });
    await idle(other);
    const nav = await other.$$eval(".nav__link", (as) => as.map((a) => a.getAttribute("href")));
    must(nav.join() === "#/,#/news,#/account", "menu : " + nav);
    must((await other.$$(".stat-card")).length === 1, "une seule carte");
    await go("#/events", other);
    must((await text(other)).includes("Accès refusé"), "page interdite");
    await go("#/admins", other);
    must((await text(other)).includes("Accès refusé"), "gestion des comptes interdite");
    await other.select(".topbar__lang select", "en");
    await idle(other);
    must((await text(other)).includes("Access denied") && (await other.evaluate(() => document.documentElement.lang)) === "en", "interface en anglais");
  });

  await t("session fermée côté serveur (Super Admin : « Fermer ses sessions ») : retour à la connexion avec un message", async () => {
    await go(`#/admins/${limited.id}`);
    await click("Fermer ses sessions");
    await modalConfirm("Fermer ses sessions");
    await go("#/news", other);
    await other.waitForSelector(".login .alert", { timeout: 10000 });
    must((await text(other)).includes("Your session has expired"), "message d'expiration");
    await limitedCtx.close();
  });

  await t("page Église (Super Admin) : panneaux, lien Facebook refusé puis enregistré, horaire ajouté puis retiré", async () => {
    const before = await prismaRaw.churchSetting.findUnique({ where: { id: 1 } });
    await go("#/settings");
    must((await page.$$(".form--panels fieldset.panel")).length === 5, "cinq panneaux");
    await type("[name=facebookUrl]", "https://example.com/evc");
    await page.click(".page__actions button[type=submit]");
    await page.waitForSelector(".field--invalid [name=facebookUrl]", { timeout: 8000 });
    await type("[name=facebookUrl]", `https://www.facebook.com/${tag}`);
    const rows = (await page.$$(".schedule-row")).length;
    await click("Ajouter un horaire");
    must((await page.$$(".schedule-row")).length === rows + 1, "ligne ajoutée");
    await page.click(".page__actions button[type=submit]");
    await toastSeen("Page Église enregistrée");
    await idle();
    const saved = await prismaRaw.churchSetting.findUnique({ where: { id: 1 } });
    must(saved.facebookUrl === `https://www.facebook.com/${tag}` && (await prismaRaw.serviceSchedule.count()) === rows + 1, "enregistré en base");
    await page.$$eval(".schedule-row", (els) => els.at(-1).querySelector(".icon-btn").click());
    await page.$eval("[name=facebookUrl]", (el, v) => (el.value = v), before?.facebookUrl ?? "");
    await page.click(".page__actions button[type=submit]");
    await toastSeen("Page Église enregistrée");
    await idle();
    must((await prismaRaw.serviceSchedule.count()) === rows && (await prismaRaw.churchSetting.findUnique({ where: { id: 1 } })).facebookUrl === (before?.facebookUrl ?? null), "état d'origine rétabli");
  });

  await t("membres du site (Super Admin) : compteurs, demande acceptée sur sa carte, compte désactivé après confirmation", async () => {
    const mk = (first, extra) => prismaRaw.member.create({ data: { email: `${tag}-${first.toLowerCase()}@site.test`, password: "x", firstName: first, lastName: tag, ...extra } });
    const paul = await mk("Paul", { membership: "REQUESTED", membershipRequestedAt: new Date(), phone: "+243 81 000 0000" });
    const anne = await mk("Anne", {});
    await go(`#/members?q=${tag}`);
    await page.waitForSelector(".stats .stat-card");
    must((await page.$$(".member-card")).length === 2, "deux cartes");
    must((await page.$$eval(".member-card", (els) => els.map((e) => e.dataset.id)))[0] === paul.id, "demande en premier");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "membres.png"), fullPage: true });
    await page.$eval(`.member-card[data-id="${paul.id}"] .btn--primary`, (b) => b.click());
    await toastSeen("Adhésion acceptée");
    await idle();
    must((await prismaRaw.member.findUnique({ where: { id: paul.id } })).membership === "MEMBER", "membre (base)");
    await click("Membre de l'église", page, ".segmented");
    await idle();
    must((await page.$$(".member-card")).length === 1, "filtre Membres");
    await click("Tous", page, ".segmented");
    await idle();
    await page.$$eval(`.member-card[data-id="${anne.id}"] .member-card__actions button`, (bs) => bs.at(-1).click());
    await modalConfirm("Confirmer");
    await toastSeen("Compte désactivé");
    must((await prismaRaw.member.findUnique({ where: { id: anne.id } })).isActive === false, "désactivé (base)");
    const audit = await prismaRaw.auditLog.count({ where: { entity: "members", entityId: { in: [paul.id, anne.id] } } });
    must(audit === 2, `décisions tracées (${audit})`);
  });

  await t("commentaires (Super Admin) : compteurs, commentaire masqué puis réaffiché, supprimé après confirmation, actions tracées", async () => {
    const author = await prismaRaw.member.create({ data: { email: `${tag}-lea@site.test`, password: "x", firstName: "Léa", lastName: tag } });
    const mk = (body) => prismaRaw.comment.create({ data: { memberId: author.id, targetType: "NEWS", targetId: newsId, body: `${body} ${tag}` } });
    const first = await mk("Gloire à Dieu");
    const second = await mk("Merci pour ce partage");
    await go(`#/comments?q=${tag}`);
    await page.waitForSelector(".stats .stat-card");
    await page.waitForSelector(".comment-card");
    must((await page.$$(".comment-card")).length === 2, "deux cartes");
    must((await text()).includes("Léa " + tag), "auteur affiché");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "commentaires.png"), fullPage: true });
    await page.$eval(`.comment-card[data-id="${first.id}"] .member-card__actions button`, (b) => b.click());
    await toastSeen("Commentaire masqué");
    await idle();
    must((await prismaRaw.comment.findUnique({ where: { id: first.id } })).status === "HIDDEN", "masqué (base)");
    await click("Masqué", page, ".segmented");
    await idle();
    must((await page.$$(".comment-card")).length === 1 && (await page.$(".comment-card--hidden")), "filtre Masqués");
    await page.$eval(`.comment-card[data-id="${first.id}"] .btn--primary`, (b) => b.click());
    await toastSeen("Commentaire réaffiché");
    must((await prismaRaw.comment.findUnique({ where: { id: first.id } })).status === "VISIBLE", "réaffiché (base)");
    await click("Tous", page, ".segmented");
    await idle();
    await page.$$eval(`.comment-card[data-id="${second.id}"] .member-card__actions button`, (bs) => bs.at(-1).click());
    await modalConfirm("Confirmer");
    await toastSeen("Commentaire supprimé");
    must(!(await prismaRaw.comment.findUnique({ where: { id: second.id } })), "supprimé (base)");
    const audit = await prismaRaw.auditLog.count({ where: { entity: "comments", entityId: { in: [first.id, second.id] } } });
    must(audit === 3, `actions tracées (${audit})`);
    await prismaRaw.auditLog.deleteMany({ where: { entity: "comments", entityId: { in: [first.id, second.id] } } });
  });

  await t("mode sombre : bouton de la barre du haut, mémorisé après rechargement, retour au clair", async () => {
    await go("#/settings");
    must(await page.evaluate(() => document.documentElement.dataset.theme !== "dark"), "clair au départ");
    await page.click(".theme-btn");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark"), "sombre après clic");
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    must(bg === "rgb(15, 20, 32)", `fond sombre (${bg})`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "sombre-eglise.png"), fullPage: true });
    await page.reload({ waitUntil: "domcontentloaded" });
    await go("#/");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark"), "mémorisé");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "sombre-tableau.png"), fullPage: true });
    await page.click(".theme-btn");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "light" && localStorage.getItem("evc.admin.theme") === "light"), "retour au clair");
  });

  await t("profil : notifications de l'appareil expliquées, téléphone et photo modifiés (avatar de la barre du haut), changement d'email sans mot de passe refusé", async () => {
    await go("#/account");
    await page.waitForFunction(() => document.querySelector(".push-device p")?.textContent.includes("désactivées sur le serveur"), { timeout: 8000 }).catch(() => { throw new Error("carte « Notifications sur cet appareil » absente"); });
    await type("[name=phone]", "+243 81 234 5678");
    await click("Enregistrer le profil");
    await toastSeen("Profil mis à jour");
    await idle();
    must((await page.$eval("[name=phone]", (el) => el.value)) === "+243 81 234 5678", "téléphone enregistré");
    const [chooser] = await Promise.all([page.waitForFileChooser(), page.click(".profile-photo label.btn")]);
    await chooser.accept([await image("moi")]);
    await toastSeen("Photo de profil mise à jour");
    await page.waitForSelector(".topbar .user-chip__avatar img", { timeout: 8000 });
    await idle();
    await type("[name=email]", `autre-${tag}@example.test`);
    await click("Enregistrer le profil");
    await page.waitForSelector(".field--invalid [name=emailPassword]", { timeout: 8000 });
    // Remise à l'état initial du compte de test.
    await go("#/");
    await go("#/account");
    await page.$eval("[name=phone]", (el) => (el.value = ""));
    await click("Enregistrer le profil");
    await toastSeen("Profil mis à jour");
    await idle();
    await click("Retirer la photo");
    await toastSeen("Photo retirée");
    await idle();
    must(!(await page.$(".topbar .user-chip__avatar img")), "photo retirée");
  });

  await t("compte : sessions ouvertes, mot de passe actuel faux refusé, déconnexion de partout", async () => {
    await go("#/account");
    await page.waitForSelector(".session-list__item.is-current");
    await page.type("[name=currentPassword]", "pas-le-bon-mdp");
    await page.type("[name=newPassword]", "Nouveau-mot-de-passe-1");
    await page.type("[name=confirmPassword]", "Nouveau-mot-de-passe-1");
    await click("Changer le mot de passe");
    await page.waitForSelector(".field__error:not([hidden])", { timeout: 8000 });
    must((await text()).includes("Mot de passe actuel incorrect"), "refus affiché");
  });

  await t("responsive : aucun débordement horizontal sur mobile (375), tablette (768) et ordinateur (1366) ; tiroir de navigation", async () => {
    for (const [w, h] of [[375, 812], [768, 1024], [1366, 900]]) {
      await page.setViewport({ width: w, height: h });
      for (const route of ["#/", "#/news", `#/news/${newsId}`, "#/gallery", "#/admins", "#/account"]) {
        await go(route);
        const o = await overflow();
        must(o <= 0, `${w}px ${route} : débordement de ${o}px`);
      }
    }
    await page.setViewport({ width: 375, height: 812 });
    await go("#/");
    must(!(await page.$eval(".sidebar", (s) => s.getBoundingClientRect().right > 0 && getComputedStyle(s).visibility === "visible")), "tiroir fermé");
    await page.click(".topbar__toggle");
    await sleep(300);
    must(await page.$eval(".sidebar", (s) => s.getBoundingClientRect().left >= 0 && getComputedStyle(s).visibility === "visible"), "tiroir ouvert");
    await page.keyboard.press("Escape");
    await sleep(300);
    must(!(await page.evaluate(() => document.body.classList.contains("drawer-open"))), "Échap ferme le tiroir");
    await page.setViewport({ width: 1366, height: 900 });
  });

  await t("déconnexion de partout : retour à la connexion, jeton effacé", async () => {
    await go("#/account");
    await click("Se déconnecter partout");
    await modalConfirm("Se déconnecter partout");
    await page.waitForSelector(".login", { timeout: 8000 });
    must(await page.evaluate(() => !sessionStorage.getItem("evc.admin.refresh")), "jeton effacé");
    must((await prismaRaw.adminSession.count({ where: { admin: { email: process.env.SEED_ADMIN_EMAIL }, createdAt: { gte: started }, revokedAt: null } })) === 0, "sessions fermées en base");
  });

  res.push(consoleErrors.length ? `KO  aucune erreur JavaScript -> ${consoleErrors.slice(0, 5).join(" | ")}` : "OK  aucune erreur JavaScript dans la console");
} finally {
  await browser.close();
  // --- Nettoyage : tout ce qui porte l'étiquette du test ---
  const like = { contains: tag };
  await prismaRaw.news.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.event.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.galleryAlbum.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.sermon.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.person.deleteMany({ where: { lastName: like } });
  await prismaRaw.notification.deleteMany({ where: { OR: [{ translations: { some: { title: like } } }, { createdAt: { gte: started }, type: "TEST" }] } });
  await prismaRaw.storageFile.deleteMany({ where: { originalFilename: { startsWith: tag } } });
  const memberIds = (await prismaRaw.member.findMany({ where: { lastName: tag }, select: { id: true } })).map((m) => m.id);
  await prismaRaw.auditLog.deleteMany({ where: { entity: "members", entityId: { in: memberIds } } });
  await prismaRaw.member.deleteMany({ where: { id: { in: memberIds } } });
  const adminIds = (await prismaRaw.admin.findMany({ where: { lastName: tag }, select: { id: true } })).map((a) => a.id);
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: { in: adminIds } }, { entityId: { in: adminIds } }] } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: adminIds } } });
  await prismaRaw.adminSession.deleteMany({ where: { createdAt: { gte: started }, admin: { email: process.env.SEED_ADMIN_EMAIL } } });
  const left = (await prismaRaw.news.count({ where: { translations: { some: { title: like } } } })) + (await prismaRaw.storageFile.count({ where: { originalFilename: { startsWith: tag } } })) + (await prismaRaw.admin.count({ where: { lastName: tag } }));
  res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
  await new Promise((r) => apiServer.close(r));
  uiServer.close();
  await prismaRaw.$disconnect();
  if (!res.some((r) => r.startsWith("KO"))) rmSync(tmp, { recursive: true, force: true });
  else res.push(`--  captures des échecs : ${tmp}`);
}
console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
