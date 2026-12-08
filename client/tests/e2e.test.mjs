// Parcours de bout en bout du site public dans Chrome sans interface (docs/PUBLIC_SITE.md §4).
// Démarre l'API (base de server/.env, faux fournisseur de stockage : rien n'est envoyé chez Cloudinary) et le site, publie des
// contenus de test par l'API d'administration, puis vérifie les écrans. Tout ce qui est créé porte une étiquette et est supprimé.
// Lancer : npm run test:e2e   (CHROME_PATH pour choisir le navigateur ; SHOTS=<dossier> pour garder des captures)
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";

const SERVER_DIR = fileURLToPath(new URL("../../server/", import.meta.url));
const CLIENT_DIR = fileURLToPath(new URL("../", import.meta.url));
process.chdir(SERVER_DIR); // .env du serveur
process.env.NOTIFICATIONS_PROVIDER = "fake";
await import(join(SERVER_DIR, "tests/helpers/safety.mjs"));
const { default: app } = await import(join(SERVER_DIR, "src/app.js"));
const { prismaRaw } = await import(join(SERVER_DIR, "src/config/prisma.js"));
const { accessTokenFor } = await import(join(SERVER_DIR, "tests/helpers/session.mjs"));
const { default: CloudinaryProvider } = await import(join(SERVER_DIR, "src/services/storage/providers/cloudinary.provider.js"));
const { serve } = await import(fileURLToPath(new URL("../../admin/scripts/serve.mjs", import.meta.url)));
const sharp = createRequire(join(SERVER_DIR, "package.json"))("sharp");

// Faux stockage : les « images » servies sont des dégradés SVG en data: (aucun accès réseau).
const COLORS = [["#29a8df", "#2f5da8"], ["#2f5da8", "#e31b23"], ["#7cc4ea", "#244b8a"], ["#f3f5f9", "#29a8df"]];
const svg = (key) => {
  const [a, b] = COLORS[[...key].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/></svg>`)}`;
};
CloudinaryProvider.prototype.put = async ({ publicId, bytes }) => ({ publicId, url: `https://stub/${publicId}`, secureUrl: `https://stub/${publicId}`, bytes });
CloudinaryProvider.prototype.destroy = async () => true;
CloudinaryProvider.prototype.urlFor = (f) => svg(f.publicId);

const CHROME = process.env.CHROME_PATH ?? ["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => existsSync(p));
if (!CHROME) {
  console.error("Chrome introuvable : définir CHROME_PATH");
  process.exit(1);
}

const tag = `site${randomBytes(3).toString("hex")}`;
const started = new Date();
const API_PORT = 3132;
const SITE_PORT = 5611;
const SITE = `http://localhost:${SITE_PORT}/`;
const API = `http://localhost:${API_PORT}/api`;
const SHOTS = process.env.SHOTS ?? null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let apiServer = app.listen(API_PORT);
let siteServer = await serve(SITE_PORT, CLIENT_DIR);
const stop = (server) => new Promise((r) => {
  server.closeAllConnections();
  server.close(r);
});
const res = [];
const consoleErrors = [];
const must = (c, m) => {
  if (!c) throw new Error(m);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Données de test, publiées par l'API d'administration ---
const admin = await prismaRaw.admin.create({ data: { email: `${tag}@site.test`, password: "x", firstName: "Test", lastName: tag, role: "SUPER_ADMIN" } });
const token = await accessTokenFor(prismaRaw, admin.id);
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json.data;
}
async function image(folder) {
  const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: { r: Math.floor(Math.random() * 255), g: 90, b: 168 } } }).png().toBuffer();
  const form = new FormData();
  form.append("folder", folder);
  form.append("file", new Blob([png], { type: "image/png" }), `${tag}-${randomBytes(3).toString("hex")}.png`);
  const r = await fetch(`${API}/storage/upload`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
  const json = await r.json();
  if (!r.ok) throw new Error(`envoi ${folder} -> ${r.status} ${json?.message}`);
  return json.data;
}
const ymd = (offsetDays) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
const ago = (hours) => new Date(Date.now() - hours * 3600000);

const data = {};
async function seed() {
  // 10 actualités (la plus récente en dernier), dont une bilingue avec du texte qui ressemble à du HTML
  data.news = [];
  for (let i = 0; i < 10; i += 1) {
    const cover = i % 3 === 0 ? await image("news/covers") : null;
    const n = await call("POST", "/admin/news", {
      notifyOnPublish: false, isFeatured: i === 9, coverImageId: cover?.id,
      translations: {
        fr: { title: `Actualité ${i} ${tag}`, content: `Bienvenue à tous <b>ici</b>.\n\nDeuxième paragraphe ${i}.` },
        ...(i === 9 && { en: { title: `News ${i} ${tag}`, content: "Welcome to everyone." } }),
      },
    });
    await call("POST", `/admin/news/${n.id}/publish`);
    await prismaRaw.news.update({ where: { id: n.id }, data: { publishedAt: ago(96 - i * 2) } }); // de 4 jours à 78 h : après la prédication (hier) et l'album (avant-hier)
    data.news.push(n);
  }
  // Événements : deux à venir (dont un annulé), un passé
  const evCover = await image("events/covers");
  const mk = async (title, days, extra = {}) => {
    const e = await call("POST", "/admin/events", { type: "SERVICE", notifyOnPublish: false, startsAt: new Date(Date.now() + days * 86400000).toISOString(),
      translations: { fr: { title: `${title} ${tag}`, description: "Tous sont les bienvenus.\nVenez nombreux.", location: "147 Kigoma" } }, ...extra });
    await call("POST", `/admin/events/${e.id}/publish`);
    return e;
  };
  data.event = await mk("Culte de louange", 2, { coverImageId: evCover.id, capacity: 150 });
  data.cancelled = await mk("Retraite des jeunes", 5);
  await call("POST", `/admin/events/${data.cancelled.id}/cancel`, { reason: "test" });
  data.past = await mk("Conférence", -3, { endsAt: new Date(Date.now() - 3 * 86400000 + 3600000).toISOString() }).catch(async () => null);
  // Message du jour (seulement si aucun n'existe déjà pour aujourd'hui dans cette base)
  const today = ymd(0);
  data.ownMessage = !(await prismaRaw.dailyMessage.findFirst({ where: { date: new Date(`${today}T00:00:00Z`), deletedAt: null } }));
  if (data.ownMessage) {
    const m = await call("POST", "/admin/daily-messages", { date: today, sendNotification: false,
      translations: { fr: { title: `Rester ferme ${tag}`, content: "Que votre cœur ne se trouble point.\n\nCroyez en Dieu.", verseReference: "Jean 14:1", verseText: "Que votre cœur ne se trouble point." } } });
    await call("POST", `/admin/daily-messages/${m.id}/publish`);
  }
  // Prédication avec YouTube (hier) et album photo (avant-hier)
  data.sermon = await call("POST", "/admin/sermons", { date: ymd(-1), notifyOnPublish: false, youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
    translations: { fr: { title: `La foi qui déplace ${tag}`, description: "Une prédication sur la foi.", verseReferences: ["Marc 11:22"] } } });
  await call("POST", `/admin/sermons/${data.sermon.id}/publish`);
  data.album = await call("POST", "/admin/gallery/albums", { date: ymd(-2), translations: { fr: { title: `Baptêmes ${tag}`, description: "Les baptêmes du dimanche." } } });
  const files = [await image("gallery"), await image("gallery"), await image("gallery")];
  await call("POST", `/admin/gallery/albums/${data.album.id}/items`, { storageFileIds: files.map((f) => f.id) });
  await call("POST", `/admin/gallery/albums/${data.album.id}/publish`);
  // Page Église : couverture et réseaux réglés par l'admin (valeurs d'origine remises au nettoyage)
  data.churchBefore = await call("GET", "/admin/church");
  const churchCover = await image("branding/covers");
  await call("PATCH", "/admin/church", { coverId: churchCover.id, facebookUrl: `https://www.facebook.com/${tag}`, tiktokUrl: null, whatsapp: "+242 06 000 00 00" });
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
let page;
const go = async (hash) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await sleep(150);
  await page.waitForFunction(() => !document.querySelector(".loader, .card--skeleton, .btn.is-loading"), { timeout: 15000 });
  await sleep(150);
};
const text = () => page.evaluate(() => document.body.innerText);
const shot = async (name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const t = async (name, fn) => {
  try {
    await fn();
    res.push(`OK  ${name}`);
  } catch (e) {
    res.push(`KO  ${name} -> ${String(e.message).slice(0, 300)}`);
  }
};

try {
  await seed();
  const ctx = await browser.createBrowserContext();
  await ctx.overridePermissions(SITE.slice(0, -1), ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: SHOTS ? 2 : 1 });
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().endsWith("/config.js")) return r.respond({ status: 200, contentType: "text/javascript", body: `window.EVC_CONFIG = Object.freeze({ apiBaseUrl: "${API}" });` });
    if (/youtube|ytimg/.test(r.url())) return r.respond({ status: 204, body: "" });
    return r.continue();
  });
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  // Cet onglet intercepte les requêtes, ce qui gêne le service worker : il n'en installe pas (le service worker est vérifié à part,
  // dans le scénario « hors connexion »).
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem("evc.site.lang", "fr");
    Object.defineProperty(navigator.serviceWorker, "register", { value: () => Promise.reject(new Error("désactivé pour ce test")) });
  });
  await page.goto(SITE, { waitUntil: "domcontentloaded" });
  await go("#/");

  await t("accueil : message du jour épinglé, bandeau des événements à venir, fil mêlé du plus récent au plus ancien", async () => {
    const body = await text();
    if (data.ownMessage) must(body.includes(`Rester ferme ${tag}`) && body.includes("Jean 14:1"), "message du jour");
    must(await page.$(".strip .event-mini"), "bandeau des événements");
    must(body.includes(`Culte de louange ${tag}`), "événement à venir dans le bandeau");
    const titles = await page.$$eval(".feed .post__title", (els) => els.map((e) => e.textContent));
    const mine = titles.filter((x) => x.includes(tag));
    must(mine.length === 8, `8 publications dans la première page (${mine.length})`);
    must(mine[0] === `La foi qui déplace ${tag}` && mine[1] === `Baptêmes ${tag}` && mine[2] === `Actualité 9 ${tag}` && mine[3] === `Actualité 8 ${tag}`, `ordre : ${mine.slice(0, 4).join(" | ")}`);
    must(await page.$(".post__head .badge--accent"), "badge « À la une »");
    await shot("01-accueil");
  });

  await t("accueil : « Voir plus » ajoute la suite sans doublon, toujours dans l'ordre chronologique", async () => {
    let guard = 0;
    while ((await page.$(".btn--more")) && guard++ < 10) {
      await page.click(".btn--more");
      await sleep(200);
      await page.waitForFunction(() => !document.querySelector(".btn.is-loading"), { timeout: 10000 });
    }
    const titles = (await page.$$eval(".feed .post__title", (els) => els.map((e) => e.textContent))).filter((x) => x.includes(tag));
    must(titles.length === 12 && new Set(titles).size === 12, `12 publications uniques (${titles.length})`);
    const news = titles.filter((x) => x.startsWith("Actualité")).map((x) => Number(x.split(" ")[1]));
    must(news.join() === "9,8,7,6,5,4,3,2,1,0", `actualités de la plus récente à la plus ancienne : ${news.join()}`);
  });

  await t("actualité : texte jamais interprété comme du HTML, paragraphes, partage (lien copié)", async () => {
    await go(`#/news/${data.news[3].translations.fr.slug}`);
    must((await text()).includes("Bienvenue à tous <b>ici</b>."), "texte brut affiché");
    must(!(await page.$(".prose b")), "aucune balise interprétée");
    must((await page.$$(".prose p")).length === 2, "deux paragraphes");
    await page.click(".post__actions .action");
    await page.waitForSelector(".toast", { timeout: 5000 });
    await shot("02-actualite");
  });

  await t("langue : passer en anglais garde le même contenu (slug anglais) ; lien français ouvert en anglais ; contenu non traduit", async () => {
    await go(`#/news/${data.news[9].translations.fr.slug}`);
    await page.click(".lang__btn:not(.is-active)");
    await page.waitForFunction((s) => location.hash === `#/news/${s}`, { timeout: 8000 }, data.news[9].translations.en.slug);
    await go(`#/news/${data.news[9].translations.en.slug}`);
    must((await text()).includes(`News 9 ${tag}`) && (await text()).includes("Home"), "titre et interface en anglais");
    await go(`#/news/${data.news[2].translations.fr.slug}`);
    must((await text()).includes(`Actualité 2 ${tag}`), "contenu non traduit : servi en français");
    await go(`#/news/${data.news[9].translations.fr.slug}`);
    await page.waitForFunction((s) => location.hash === `#/news/${s}`, { timeout: 8000 }, data.news[9].translations.en.slug);
    await page.click(".lang__btn:not(.is-active)");
    await sleep(300);
    must(await page.evaluate(() => document.documentElement.lang === "fr"), "retour au français");
  });

  await t("événements : à venir (annulé signalé), passés, détail avec lieu, places et partage", async () => {
    await go("#/events");
    let body = await text();
    must(body.includes(`Culte de louange ${tag}`) && body.includes(`Retraite des jeunes ${tag}`), "événements à venir");
    must(await page.$(".event.is-cancelled"), "annulé signalé");
    await shot("03-evenements");
    await page.click(".segmented__btn:not(.is-active)");
    await go("#/events?when=past");
    if (data.past) must((await text()).includes(`Conférence ${tag}`), "événement passé");
    await go(`#/events/${data.event.translations.fr.slug}`);
    body = await text();
    must(body.includes("147 Kigoma") && body.includes("150 places restantes"), "lieu et places");
    await go(`#/events/${data.cancelled.translations.fr.slug}`);
    must((await text()).includes("Cet événement est annulé."), "bandeau d'annulation");
  });

  await t("prédications : recherche, détail, YouTube chargé seulement au toucher, vue comptée", async () => {
    await go(`#/sermons?q=${encodeURIComponent("déplace " + tag)}`);
    must((await page.$$(".feed .post")).length === 1, "un résultat");
    await go(`#/sermons?q=${tag}zzz`);
    must((await text()).includes("Aucune prédication ne correspond"), "aucun résultat");
    await go(`#/sermons/${data.sermon.translations.fr.slug}`);
    must(!(await page.$("iframe")), "pas d'iframe avant le toucher");
    await shot("04-predication");
    await page.click(".player--video .media-play");
    await page.waitForSelector(".player--video iframe[src*='youtube-nocookie.com/embed/dQw4w9WgXcQ']", { timeout: 5000 });
    await sleep(300);
    const s = await prismaRaw.sermon.findUnique({ where: { id: data.sermon.id } });
    must(s.viewCount >= 1 && s.playCount >= 1, `compteurs vues ${s.viewCount} / écoutes ${s.playCount}`);
  });

  await t("galerie : albums, album ouvert, visionneuse (flèches, Échap, focus rendu)", async () => {
    await go("#/gallery");
    must((await text()).includes(`Baptêmes ${tag}`), "album listé");
    await go(`#/gallery/${data.album.translations.fr.slug}`);
    must((await page.$$(".thumb")).length === 3, "trois miniatures");
    await shot("05-album");
    await page.click(".thumb");
    await page.waitForSelector(".viewer img");
    must((await page.$eval(".viewer__caption", (e) => e.textContent)).includes("1 / 3"), "1 / 3");
    await page.keyboard.press("ArrowRight");
    must((await page.$eval(".viewer__caption", (e) => e.textContent)).includes("2 / 3"), "2 / 3");
    await page.keyboard.press("Escape");
    must(!(await page.$(".viewer")) && (await page.evaluate(() => document.activeElement?.classList.contains("thumb"))), "fermée, focus rendu");
  });

  await t("messages du jour : archive et lecture ; page introuvable", async () => {
    if (data.ownMessage) {
      await go("#/messages");
      must((await text()).includes(`Rester ferme ${tag}`), "archive");
      await go(`#/messages/${ymd(0)}`);
      must((await text()).includes("Croyez en Dieu."), "message complet");
    }
    await go("#/nulle-part");
    must((await text()).includes("n'existe pas"), "page introuvable");
    await go(`#/news/${tag}-inexistant`);
    must(await page.$(".state--error"), "actualité inexistante");
  });

  await t("page Église façon Facebook : couverture et logo agrandis, publications, À propos (réseaux de l'admin), photos", async () => {
    await go("#/church");
    must(await page.$(".profile__cover-img:not(.profile__cover-img--empty)"), "photo de couverture");
    must(await page.$(".page-actions a[href^='https://wa.me/']"), "bouton Écrire (WhatsApp)");
    must((await page.$$(".page-body .feed .post")).length > 0, "publications de l'église");
    await shot("06-eglise");
    await page.click(".profile__cover-img-btn");
    await page.waitForSelector(".viewer img");
    must(await page.$(".viewer__share"), "partage dans la visionneuse");
    await page.keyboard.press("Escape");
    await page.click(".page-tabs__link[href='#/church?tab=about']");
    await go("#/church?tab=about");
    const body = await text();
    must(body.includes("Mardi") && body.includes("08:30 – 11:00") && body.includes("147 Kigoma"), "horaires et adresse");
    must(await page.$(`.social a[href='https://www.facebook.com/${tag}']`) && !body.includes("TikTok"), "réseaux réglés dans l'admin");
    must((await page.$eval(".page-tabs__link.is-active", (e) => e.getAttribute("href"))) === "#/church?tab=about", "onglet À propos actif");
    await shot("07-eglise-apropos");
    await go("#/church?tab=photos");
    must((await page.$$(".thumbs--page .thumb")).length >= 3, "photos de la galerie");
    await page.click(".thumbs--page .thumb");
    await page.waitForSelector(".viewer img");
    await page.keyboard.press("Escape");
  });

  await t("mode sombre : bouton du bandeau, mémorisé après rechargement, retour au clair", async () => {
    await go("#/church");
    must(await page.evaluate(() => document.documentElement.dataset.theme !== "dark"), "clair au départ");
    await page.click(".theme-btn");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark"), "sombre après clic");
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    must(bg !== "rgb(255, 255, 255)" && bg !== "rgb(240, 242, 245)", `fond sombre (${bg})`);
    await shot("08-eglise-sombre");
    await go("#/");
    await shot("09-accueil-sombre");
    await page.reload({ waitUntil: "domcontentloaded" });
    await go("#/");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark" && localStorage.getItem("evc.site.theme") === "dark"), "mémorisé");
    await page.click(".theme-btn");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "light"), "retour au clair");
  });

  await t("installation : invitation en tête du fil, « Plus tard » mémorisé", async () => {
    await go("#/");
    must(!(await page.$(".install")), "pas d'invitation sans proposition du navigateur");
    must(await page.$eval(".offline-bar", (e) => e.getBoundingClientRect().height === 0), "pas de bandeau hors connexion en ligne");
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = () => (window.__prompted = true);
      e.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(e);
    });
    await page.waitForSelector(".install .btn--primary", { timeout: 5000 });
    await shot("10-installer");
    await page.click(".install .btn--primary");
    await sleep(200);
    must(await page.evaluate(() => window.__prompted === true), "fenêtre d'installation du navigateur ouverte");
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = () => null;
      e.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(e);
    });
    await page.waitForSelector(".install .btn--soft", { timeout: 5000 });
    await page.click(".install .btn--soft");
    await sleep(100);
    must(!(await page.$(".install")) && (await page.evaluate(() => localStorage.getItem("evc.site.installDismissed") === "1")), "« Plus tard » mémorisé");
  });

  await t("responsive : aucun débordement horizontal (320, 375, 768, 1366) ; onglet actif", async () => {
    for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1366, 900]]) {
      await page.setViewport({ width: w, height: h });
      for (const route of ["#/", `#/news/${data.news[0].translations.fr.slug}`, "#/events", `#/sermons/${data.sermon.translations.fr.slug}`, "#/gallery", `#/gallery/${data.album.translations.fr.slug}`, "#/church", "#/church?tab=about", "#/church?tab=photos"]) {
        await go(route);
        const o = await overflow();
        must(o <= 0, `${w}px ${route} : débordement de ${o}px`);
      }
    }
    await go("#/gallery");
    must((await page.$eval(".tabs__link.is-active", (e) => e.getAttribute("href"))) === "#/gallery", "onglet Galerie actif");
  });

  // Hors connexion : un onglet sans interception des requêtes (sinon Chrome contourne le service worker). L'adresse de l'API de test
  // est fixée avant config.js (propriété non modifiable). On coupe ensuite l'API ET le site : tout vient alors des réserves.
  await t("hors connexion : service worker actif, fil et page Église rouverts sans réseau, bandeau hors connexion", async () => {
    const offCtx = await browser.createBrowserContext();
    const off = await offCtx.newPage();
    await off.setViewport({ width: 390, height: 844, deviceScaleFactor: SHOTS ? 2 : 1 });
    off.on("pageerror", (e) => consoleErrors.push(`pageerror (hors connexion) : ${e.message}`));
    await off.evaluateOnNewDocument((api) => {
      Object.defineProperty(window, "EVC_CONFIG", { value: Object.freeze({ apiBaseUrl: api }), writable: false });
      localStorage.setItem("evc.site.lang", "fr");
    }, API);
    await off.goto(SITE, { waitUntil: "load" });
    await off.waitForFunction(() => navigator.serviceWorker?.controller, { timeout: 15000 });
    const visit = async (hash) => {
      await off.evaluate((h) => (window.location.hash = h), hash);
      await sleep(150);
      await off.waitForFunction(() => !document.querySelector(".loader, .card--skeleton, .btn.is-loading"), { timeout: 15000 });
      await sleep(150);
    };
    await visit("#/church");
    await visit("#/");
    must((await off.evaluate(() => document.body.innerText)).includes(`Actualité 9 ${tag}`), "fil chargé en ligne");
    await stop(apiServer);
    await stop(siteServer);
    try {
      await off.setOfflineMode(true);
      await off.reload({ waitUntil: "domcontentloaded" });
      await visit("#/");
      const body = await off.evaluate(() => document.body.innerText);
      must(body.includes(`Actualité 9 ${tag}`) && body.includes(`La foi qui déplace ${tag}`), "fil servi par la réserve");
      must(await off.$eval(".offline-bar", (e) => e.getBoundingClientRect().height > 0), "bandeau hors connexion visible");
      if (SHOTS) await off.screenshot({ path: join(SHOTS, "11-hors-connexion.png"), fullPage: false });
      await visit("#/church");
      must(await off.$(".profile__names h1") && (await off.$$(".page-body .feed .post")).length > 0, "page Église servie par la réserve");
      await off.setOfflineMode(false);
      await sleep(200);
      must(await off.$eval(".offline-bar", (e) => e.getBoundingClientRect().height === 0), "bandeau masqué au retour du réseau");
    } finally {
      apiServer = app.listen(API_PORT);
      siteServer = await serve(SITE_PORT, CLIENT_DIR);
      await offCtx.close();
    }
  });

  res.push(consoleErrors.length ? `KO  aucune erreur JavaScript -> ${consoleErrors.slice(0, 5).join(" | ")}` : "OK  aucune erreur JavaScript dans la console");
} catch (e) {
  res.push(`KO  préparation -> ${String(e.message).slice(0, 300)}`);
} finally {
  await browser.close();
  // --- Nettoyage : tout ce qui porte l'étiquette du test ---
  const b = data.churchBefore;
  if (b) await call("PATCH", "/admin/church", { coverId: b.cover?.id ?? null, facebookUrl: b.facebookUrl, tiktokUrl: b.tiktokUrl, whatsapp: b.whatsapp }).catch((e) => res.push(`KO  page Église remise -> ${e.message}`));
  const like = { contains: tag };
  await prismaRaw.galleryAlbum.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.sermon.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.news.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.event.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.dailyMessage.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.notification.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.storageFile.deleteMany({ where: { originalFilename: { startsWith: tag } } });
  await prismaRaw.auditLog.deleteMany({ where: { adminId: admin.id } });
  await prismaRaw.admin.delete({ where: { id: admin.id } });
  const left = (await prismaRaw.news.count({ where: { translations: { some: { title: like } } } })) + (await prismaRaw.storageFile.count({ where: { originalFilename: { startsWith: tag } } })) + (await prismaRaw.admin.count({ where: { lastName: tag } }));
  res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
  await new Promise((r) => apiServer.close(r));
  siteServer.close();
  await prismaRaw.$disconnect();
}
console.log(res.join("\n"));
process.exit(res.some((r) => r.startsWith("KO")) ? 1 : 0);
