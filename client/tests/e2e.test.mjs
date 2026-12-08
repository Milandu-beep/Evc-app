// Parcours de bout en bout du site public dans Chrome sans interface (docs/PUBLIC_SITE.md §4).
// Démarre l'API (base de server/.env, faux fournisseur de stockage : rien n'est envoyé chez Cloudinary) et le site, publie des
// contenus de test par l'API d'administration, puis vérifie les écrans. Tout ce qui est créé porte une étiquette et est supprimé.
// Lancer : npm run test:e2e   (CHROME_PATH pour choisir le navigateur ; SHOTS=<dossier> pour garder des captures)
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createECDH, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";

const SERVER_DIR = fileURLToPath(new URL("../../server/", import.meta.url));
const CLIENT_DIR = fileURLToPath(new URL("../", import.meta.url));
process.chdir(SERVER_DIR); // .env du serveur
process.env.NOTIFICATIONS_PROVIDER = "webpush"; // aucun envoi : ni planificateur ni écouteurs dans ce test
await import(join(SERVER_DIR, "tests/helpers/safety.mjs"));
const { default: app } = await import(join(SERVER_DIR, "src/app.js"));
const { prismaRaw } = await import(join(SERVER_DIR, "src/config/prisma.js"));
const { accessTokenFor } = await import(join(SERVER_DIR, "tests/helpers/session.mjs"));
const { default: CloudinaryProvider } = await import(join(SERVER_DIR, "src/services/storage/providers/cloudinary.provider.js"));
const { serve } = await import(fileURLToPath(new URL("../../admin/scripts/serve.mjs", import.meta.url)));
const { initProvider } = await import(join(SERVER_DIR, "src/services/notifications/providers/index.js"));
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
// Notifications push du navigateur : clés VAPID chargées comme au démarrage du serveur (créées en base au besoin)
const pushKeyExisted = Boolean(await prismaRaw.pushKey.findUnique({ where: { id: 1 } }));
await initProvider();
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
// Couleur au hasard : deux images identiques seraient dédoublonnées par empreinte (même fichier, dossier d'origine).
async function image(folder) {
  const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: { r: randomBytes(1)[0], g: randomBytes(1)[0], b: randomBytes(1)[0] } } }).png().toBuffer();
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
const shot = async (name, { fullPage = true } = {}) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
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
    // Notifications push : abonnement simulé (forme exacte d'un vrai abonnement), permission accordée au premier clic
    const state = (window.__push = JSON.parse(sessionStorage.getItem("__push") || "{}"));
    const keep = () => sessionStorage.setItem("__push", JSON.stringify(state));
    const subscription = () => state.sub && { endpoint: state.sub.endpoint, options: { applicationServerKey: null }, toJSON: () => ({ endpoint: state.sub.endpoint, expirationTime: null, keys: state.sub.keys }), unsubscribe: async () => { state.sub = null; keep(); return true; } };
    const pushManager = {
      getSubscription: async () => subscription(),
      subscribe: async () => { state.sub = window.__pushDevice; keep(); return subscription(); },
    };
    Object.defineProperty(navigator.serviceWorker, "ready", { value: Promise.resolve({ pushManager }) });
    Object.defineProperty(Notification, "permission", { get: () => state.perm ?? "default" });
    Notification.requestPermission = async () => { state.perm = "granted"; keep(); return "granted"; };
  });
  const ecdh = createECDH("prime256v1");
  const pushDevice = { endpoint: `https://push.example.test/${tag}`, keys: { p256dh: ecdh.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") } };
  await page.evaluateOnNewDocument((d) => (window.__pushDevice = d), pushDevice);
  await page.goto(SITE, { waitUntil: "domcontentloaded" });
  await go("#/");

  await t("accueil : message du jour épinglé, bandeau des événements à venir, fil mêlé du plus récent au plus ancien", async () => {
    must((await page.title()) === "Église Vie Céleste (EVC) · Vivre sur la terre comme au ciel", "titre de l'accueil : " + (await page.title()));
    const body = await text();
    if (data.ownMessage) must(body.includes(`Rester ferme ${tag}`) && body.includes("Jean 14:1"), "message du jour");
    must(await page.$(".strip .story"), "bandeau des événements (stories)");
    must(body.includes(`Culte de louange ${tag}`), "événement à venir dans le bandeau");
    const titles = await page.$$eval(".feed .post:not(.post--event) .post__title", (els) => els.map((e) => e.textContent));
    const mine = titles.filter((x) => x.includes(tag));
    must(mine.length >= 4, `publications de la première page (${mine.length})`);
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
    const titles = (await page.$$eval(".feed .post:not(.post--event) .post__title", (els) => els.map((e) => e.textContent))).filter((x) => x.includes(tag));
    must(titles.length === 12 && new Set(titles).size === 12, `12 publications uniques (${titles.length})`);
    const news = titles.filter((x) => x.startsWith("Actualité")).map((x) => Number(x.split(" ")[1]));
    must(await page.$(".feed .post--event .post__band .datebox"), "événements publiés dans le fil, façon Facebook (date en pastille)");
    must(news.join() === "9,8,7,6,5,4,3,2,1,0", `actualités de la plus récente à la plus ancienne : ${news.join()}`);
  });

  await t("actualité : texte jamais interprété comme du HTML, paragraphes, partage (lien copié)", async () => {
    await go(`#/news/${data.news[3].translations.fr.slug}`);
    must((await text()).includes("Bienvenue à tous <b>ici</b>."), "texte brut affiché");
    must(!(await page.$(".prose b")), "aucune balise interprétée");
    must((await page.$$(".prose p")).length === 2, "deux paragraphes");
    await page.click(".post__actions .action:last-child");
    await page.waitForSelector(".toast", { timeout: 5000 });
    await shot("02-actualite");
    const back = `/news/${data.news[3].translations.fr.slug}`;
    await page.$eval(".action--like", (b) => b.click());
    await page.waitForFunction((b) => location.hash === `#/join?then=${encodeURIComponent(b)}`, { timeout: 8000 }, back);
  });

  // Langue et thème : dans le menu (bouton de droite de l'en-tête), qui s'ouvre en panneau.
  const openMenu = async () => {
    await page.click(".account-btn");
    await page.waitForSelector(".menu .lang__btn");
    await sleep(350); // le panneau finit de monter
  };
  const switchLang = async () => {
    await openMenu();
    await page.$eval(".menu .lang__btn:not(.is-active)", (b) => b.click());
  };
  const toggleDark = async () => {
    await openMenu();
    await page.$eval(".menu button.menu-item[aria-pressed]", (b) => b.click());
    await page.keyboard.press("Escape");
    await sleep(250);
  };
  await t("langue : passer en anglais garde le même contenu (slug anglais) ; lien français ouvert en anglais ; contenu non traduit", async () => {
    await go(`#/news/${data.news[9].translations.fr.slug}`);
    await switchLang();
    await page.waitForFunction((s) => location.hash === `#/news/${s}`, { timeout: 8000 }, data.news[9].translations.en.slug);
    await go(`#/news/${data.news[9].translations.en.slug}`);
    must((await text()).includes(`News 9 ${tag}`) && (await text()).includes("Feed"), "titre et interface en anglais");
    await go(`#/news/${data.news[2].translations.fr.slug}`);
    must((await text()).includes(`Actualité 2 ${tag}`), "contenu non traduit : servi en français");
    await go(`#/news/${data.news[9].translations.fr.slug}`);
    await page.waitForFunction((s) => location.hash === `#/news/${s}`, { timeout: 8000 }, data.news[9].translations.en.slug);
    await switchLang();
    await sleep(300);
    must(await page.evaluate(() => document.documentElement.lang === "fr"), "retour au français");
  });

  await t("événements : à venir (annulé signalé), passés, détail avec lieu, places et partage", async () => {
    await go("#/events");
    let body = await text();
    must(body.includes(`Culte de louange ${tag}`) && body.includes(`Retraite des jeunes ${tag}`), "événements à venir");
    must(await page.$(".post--event.is-cancelled"), "annulé signalé");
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
    const ld = await page.$eval("#ld-church", (e) => JSON.parse(e.textContent));
    must(ld["@type"] === "Church" && ld.sameAs?.includes(`https://www.facebook.com/${tag}`) && ld.alternateName.includes("EVC"), "référencement : fiche de l'église complétée par la Page Église " + JSON.stringify(ld).slice(0, 200));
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
    await toggleDark();
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark"), "sombre après clic");
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    must(bg !== "rgb(255, 255, 255)" && bg !== "rgb(240, 242, 245)", `fond sombre (${bg})`);
    await shot("08-eglise-sombre");
    await go("#/");
    await shot("09-accueil-sombre");
    await page.reload({ waitUntil: "domcontentloaded" });
    await go("#/");
    must(await page.evaluate(() => document.documentElement.dataset.theme === "dark" && localStorage.getItem("evc.site.theme") === "dark"), "mémorisé");
    await toggleDark();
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
    await page.evaluate(() => window.scrollTo(0, 0)); // l'invitation est en tête : pas sous l'en-tête collant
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

  // Comptes des membres (docs/MEMBERS.md). Les emails portent l'étiquette du test : supprimés au nettoyage.
  const memberEmail = `${tag}-marie@site.test`;
  const PASSWORD = `Membre-${tag}-2026`;
  const fill = async (selector, value) => {
    await page.$eval(selector, (el) => (el.value = ""));
    await page.type(selector, value);
  };
  const member = () => prismaRaw.member.findUnique({ where: { email: memberEmail } });
  const until = (fn, label) => page.waitForFunction(fn, { timeout: 8000 }).catch(() => { throw new Error(`attente : ${label}`); });
  const toastSeen = (text) => page.waitForFunction((x) => document.querySelector(".toasts")?.textContent.includes(x), { timeout: 8000 }, text).catch(() => { throw new Error(`message « ${text} » absent`); });

  const device = () => prismaRaw.pushSubscription.findUnique({ where: { endpoint: `https://push.example.test/${tag}` } });
  await t("notifications : invitation sur l'accueil, activées en un geste (appareil enregistré, en français), invitation retirée", async () => {
    await go("#/");
    await page.waitForSelector(".invite--push .btn--primary", { timeout: 5000 });
    await shot("16-notifications");
    await page.$eval(".invite--push .btn--primary", (b) => b.click());
    await toastSeen("Notifications activées");
    const d = await device();
    must(d && d.language === "fr" && d.memberId === null && d.adminId === null, "appareil visiteur en base : " + JSON.stringify(d));
    await until(() => !document.querySelector(".invite--push"), "invitation retirée");
  });

  await t("compte : invitation sur l'accueil, inscription « Devenir membre », initiales dans le bandeau ; email déjà pris signalé sous le champ", async () => {
    await go("#/");
    must(await page.$(".invite a[href='#/join']"), "invitation à rejoindre");
    await page.click(".invite a[href='#/join']");
    await page.waitForSelector("form.auth input[name=firstName]");
    await shot("12-rejoindre");
    await page.click("label.choice:has(input[value=member])");
    await fill("form.auth [name=firstName]", "Marie");
    await fill("form.auth [name=lastName]", "Kabila");
    await fill("form.auth [name=email]", memberEmail);
    await fill("form.auth [name=phone]", "+243 81 000 0000");
    await fill("form.auth [name=password]", "court");
    await page.click("form.auth button[type=submit]");
    await page.waitForSelector("[data-field=password] .field__error:not([hidden])", { timeout: 8000 });
    await fill("form.auth [name=password]", PASSWORD);
    await page.click("form.auth button[type=submit]");
    await toastSeen("Bienvenue, Marie");
    await until(() => location.hash === "#/", "accueil après inscription");
    await until(() => document.querySelector(".account-btn__initials")?.textContent === "MK", "initiales MK");
    const m = await member();
    must(m?.membership === "REQUESTED" && m.followsChurch && m.newsOptIn && m.phone === "+243 81 000 0000" && m.language === "fr", "compte en base");
    await go("#/");
    must(!(await page.$(".invite")), "plus d'invitation une fois inscrit");
    // Second compte avec le même email : erreur sous le champ email.
    await page.evaluate(() => localStorage.removeItem("evc.site.member"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await go("#/join");
    await fill("form.auth [name=firstName]", "Autre");
    await fill("form.auth [name=lastName]", "Personne");
    await fill("form.auth [name=email]", memberEmail);
    await fill("form.auth [name=password]", PASSWORD);
    await page.click("form.auth button[type=submit]");
    await page.waitForSelector("[data-field=email] .field__error:not([hidden])", { timeout: 8000 });
  });

  await t("compte : « Suivre » sur la page Église pour un visiteur mène à l'inscription, puis connexion et retour sur la page", async () => {
    await go("#/church");
    must((await page.$eval(".follow-btn", (b) => b.getAttribute("aria-pressed"))) === "false", "visiteur : Suivre");
    await page.click(".follow-btn");
    await until(() => location.hash === "#/join?then=/church", "hash join then");
    await page.waitForSelector(".auth__switch a");
    await page.click(".auth__switch a");
    await until(() => decodeURIComponent(location.hash) === "#/login?then=/church", "hash login then");
    await page.waitForSelector("form.auth [name=email]");
    await shot("13-connexion");
    await fill("form.auth [name=email]", memberEmail);
    await fill("form.auth [name=password]", PASSWORD);
    await page.click("form.auth button[type=submit]");
    await until(() => location.hash === "#/church", "retour page Église");
    await go("#/church");
    must((await page.$eval(".follow-btn", (b) => b.getAttribute("aria-pressed"))) === "true", "abonné");
    await page.click(".follow-btn");
    await until(() => document.querySelector(".follow-btn")?.getAttribute("aria-pressed") === "false", "Suivre désactivé");
    must((await member()).followsChurch === false, "ne suit plus (base)");
    await page.click(".follow-btn");
    await until(() => document.querySelector(".follow-btn")?.getAttribute("aria-pressed") === "true", "Suivre réactivé");
    must((await member()).followsChurch === true, "suit à nouveau (base)");
  });

  await t("notifications : l'appareil est relié au membre connecté ; « Mon compte » permet de les couper sur cet appareil", async () => {
    const m = await member();
    for (let i = 0; i < 20 && (await device())?.memberId !== m.id; i += 1) await sleep(200);
    must((await device())?.memberId === m.id, "appareil relié au membre");
    await go("#/me");
    await page.waitForSelector("label.switch:has([name=push]) input:not([disabled])");
    must(await page.$eval("[name=push]", (i) => i.checked), "interrupteur activé");
    await page.$eval("label.switch:has([name=push])", (l) => l.click());
    await toastSeen("Notifications désactivées");
    for (let i = 0; i < 20 && (await device()); i += 1) await sleep(200);
    must(!(await device()), "appareil désabonné en base");
  });

  // Réactions (docs/SOCIAL.md) : le membre connecté par le scénario précédent aime, commente, partage, puis retire.
  const reactions = async (type, id) => prismaRaw.reaction.count({ where: { targetType: type, targetId: id, member: { email: memberEmail } } });
  // L'écran change avant la réponse de l'API (affichage immédiat) : la base est relue jusqu'à 4 s.
  const settled = async (fn, expected, label) => {
    for (let i = 0; i < 20 && (await fn()) !== expected; i += 1) await sleep(200);
    must((await fn()) === expected, label);
  };
  await t("réactions : j'aime, commentaire publié puis supprimé, compteurs sur le fil, j'aime sur une photo", async () => {
    const news = data.news[9]; // la plus récente : en tête du fil
    await go(`#/news/${news.translations.fr.slug}`);
    await page.waitForSelector(".post--full .action--like");
    await page.$eval(".action--like", (b) => b.click());
    await until(() => document.querySelector(".action--like")?.getAttribute("aria-pressed") === "true", "j'aime affiché");
    await until(() => document.querySelector(".social-stats__likes")?.textContent.includes("1"), "compteur de j'aime");
    await settled(() => reactions("NEWS", news.id), 1, "j'aime en base");
    // « Commenter » ouvre le panneau des commentaires (façon Facebook), curseur dans la zone de saisie
    await page.$eval(".action--comment", (b) => b.click());
    await page.waitForSelector(".sheet .comments__form textarea");
    must(await page.$eval(".comments__send", (b) => b.textContent.includes("Commenter")), "bouton « Commenter »");
    await page.type(".sheet textarea", `Amen ${tag}`);
    await page.$eval(".sheet .comments__form button[type=submit]", (b) => b.click());
    await until(() => document.querySelector(".comments__list")?.textContent.includes("Amen"), "commentaire affiché");
    must(await prismaRaw.comment.count({ where: { targetType: "NEWS", targetId: news.id, body: `Amen ${tag}` } }) === 1, "commentaire en base");
    must(await page.$eval(".sheet .btn--block", (b) => b.getBoundingClientRect().height === 0), "« Voir plus » masqué : un seul commentaire");
    await shot("15-commentaires", { fullPage: false });
    await page.keyboard.press("Escape");
    await until(() => !document.querySelector(".sheet"), "panneau fermé");
    await go("#/");
    await until(() => [...document.querySelectorAll(".social-stats__link")].some((a) => a.textContent.includes("1 commentaire")), "compteur sur le fil");
    await page.$$eval(".social-stats__link", (as) => as.find((a) => a.textContent.includes("1 commentaire")).click());
    await until(() => document.querySelector(".sheet .comment__delete"), "commentaires ouverts depuis le fil");
    await page.$eval(".sheet .comment__delete", (b) => b.click());
    await toastSeen("Commentaire supprimé");
    await page.keyboard.press("Escape");
    await go(`#/news/${news.translations.fr.slug}?comments=1`);
    await until(() => document.querySelector(".sheet .comments__list"), "lien partagé ?comments=1 : commentaires ouverts");
    await page.keyboard.press("Escape");
    must(await prismaRaw.comment.count({ where: { targetType: "NEWS", targetId: news.id } }) === 0, "commentaire retiré");
    await page.$eval(".action--like", (b) => b.click());
    await until(() => document.querySelector(".action--like")?.getAttribute("aria-pressed") === "false", "j'aime retiré (écran)");
    await settled(() => reactions("NEWS", news.id), 0, "j'aime retiré");
    await go(`#/gallery/${data.album.translations.fr.slug}`);
    await page.waitForSelector(".thumb");
    await page.$eval(".thumb", (b) => b.click());
    await page.waitForSelector(".viewer__like");
    await page.$eval(".viewer__like", (b) => b.click());
    await until(() => document.querySelector(".viewer__like")?.getAttribute("aria-pressed") === "true", "photo aimée");
    await settled(() => prismaRaw.reaction.count({ where: { targetType: "PHOTO", member: { email: memberEmail } } }), 1, "j'aime de la photo en base");
    await page.keyboard.press("Escape");
  });

  await t("cloche : notifications envoyées listées avec le logo de l'église, compteur des non vues, vue au toucher puis page ouverte", async () => {
    const n = await prismaRaw.notification.create({ data: { type: "NEWS", status: "SENT", sentAt: new Date(), audience: "ALL",
      translations: { create: [{ language: "fr", title: `Cloche ${tag}`, message: "Une nouvelle actualité", url: `/news/${data.news[9].translations.fr.slug}` }] } } });
    try {
      await page.evaluate(() => localStorage.removeItem("evc.site.notificationsSeen"));
      await page.reload({ waitUntil: "domcontentloaded" });
      await go("#/");
      await until(() => document.querySelector(".bell__count:not([hidden])"), "compteur de la cloche");
      await page.click(".bell");
      await page.waitForSelector(".notif.is-unread");
      must((await text()).includes(`Cloche ${tag}`) && (await page.$(".notif__avatar img[src='assets/icon-96.png']")), "notification avec le logo de l'église");
      await shot("17-cloche", { fullPage: false });
      await page.$$eval(".notif", (bs, x) => bs.find((b) => b.textContent.includes(x)).click(), `Cloche ${tag}`);
      await page.waitForFunction((x) => location.hash === `#/news/${x}`, { timeout: 8000 }, data.news[9].translations.fr.slug);
      must(await page.evaluate((id) => JSON.parse(localStorage.getItem("evc.site.notificationsSeen")).includes(id), n.id), "marquée vue sur l'appareil");
    } finally {
      await prismaRaw.notification.delete({ where: { id: n.id } });
    }
  });

  await t("mot de passe : l'œil affiche puis masque ce qui est tapé", async () => {
    await go("#/me");
    const sel = "[data-field=currentPassword]";
    await page.waitForSelector(`${sel} .reveal__btn`);
    await page.$eval(`${sel} .reveal__btn`, (b) => b.click());
    must(await page.$eval(`${sel} input`, (i) => i.type === "text"), "affiché");
    await page.$eval(`${sel} .reveal__btn`, (b) => b.click());
    must(await page.$eval(`${sel} input`, (i) => i.type === "password"), "masqué");
  });

  await t("compte : « Mon compte » (statut, informations, nouvelles, demande retirée), déconnexion, puis suppression du compte", async () => {
    await go("#/me");
    must((await text()).includes("Demande d'adhésion envoyée"), "statut de la demande");
    await shot("14-mon-compte");
    await fill("form.card [name=phone]", "+243 99 111 2222");
    await page.$$eval("form.card button[type=submit]", (bs) => bs[0].click());
    await toastSeen("Modifications enregistrées");
    await page.$eval("label.switch:has([name=newsOptIn])", (l) => l.click());
    await sleep(600);
    let m = await member();
    must(m.phone === "+243 99 111 2222" && m.newsOptIn === false, "informations et nouvelles en base");
    await page.$eval(".membership .btn", (b) => b.click()); // clic direct : le bandeau collant peut recouvrir le bouton
    await until(() => document.body.innerText.includes("Communauté Vie Céleste"), "demande retirée (écran)");
    must((await member()).membership === "NONE", "demande retirée");
    await page.$$eval(".btn--outline", (bs) => bs.find((b) => b.textContent.includes("Se déconnecter")).click());
    await until(() => location.hash === "#/" && !localStorage.getItem("evc.site.member"), "déconnexion");
    must(!(await page.$eval(".account-btn", (a) => a.classList.contains("is-member"))), "bandeau : plus d'initiales");
    await go("#/me");
    await until(() => location.hash.startsWith("#/login"), "redirigé vers la connexion");
    await page.waitForSelector("form.auth [name=email]");
    await fill("form.auth [name=email]", memberEmail);
    await fill("form.auth [name=password]", PASSWORD);
    await page.click("form.auth button[type=submit]");
    await until(() => location.hash === "#/me", "retour sur Mon compte");
    await go("#/me");
    await page.click(".danger summary");
    await page.type(".danger [name=password]", PASSWORD);
    await page.click(".danger button[type=submit]");
    await toastSeen("Votre compte a été supprimé");
    must(!(await member()), "plus de compte en base");
  });

  await t("responsive : aucun débordement horizontal (320, 375, 768, 1366) ; onglet actif", async () => {
    for (const [w, h] of [[320, 640], [375, 812], [768, 1024], [1366, 900]]) {
      await page.setViewport({ width: w, height: h });
      for (const route of ["#/", `#/news/${data.news[0].translations.fr.slug}`, "#/events", `#/sermons/${data.sermon.translations.fr.slug}`, "#/gallery", `#/gallery/${data.album.translations.fr.slug}`, "#/church", "#/church?tab=about", "#/church?tab=photos", "#/join", "#/login"]) {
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
    // Notification push livrée au service worker par Chrome (DevTools) : affichée avec son titre et la page à ouvrir
    await offCtx.overridePermissions(SITE.slice(0, -1), ["notifications"]);
    const cdp = await off.createCDPSession();
    const registered = new Promise((r) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => e.registrations.length && r(e.registrations[0].registrationId)));
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: SITE.slice(0, -1), registrationId: await registered, data: JSON.stringify({ title: `Culte ${tag}`, body: "Dimanche 9 h", path: "/events/culte", tag: "t1" }) });
    await off.waitForFunction((x) => navigator.serviceWorker.ready.then((r) => r.getNotifications()).then((ns) => ns.some((n) => n.title === x && n.data?.path === "/events/culte" && n.badge.endsWith("badge-96.png"))), { timeout: 8000 }, `Église Vie Céleste · Culte ${tag}`)
      .catch(() => { throw new Error("notification push non affichée par le service worker"); });
    await cdp.detach();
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
  // Les compteurs de partage ne sont pas liés aux publications (cible polymorphe) : retirés avec elles.
  const targets = [...(data.news ?? []), data.sermon, data.album, data.event, data.cancelled, data.past].filter(Boolean).map((x) => x.id);
  await prismaRaw.shareCount.deleteMany({ where: { targetId: { in: targets } } });
  await prismaRaw.galleryAlbum.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.sermon.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.news.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.event.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.dailyMessage.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.notification.deleteMany({ where: { translations: { some: { title: like } } } });
  await prismaRaw.storageFile.deleteMany({ where: { originalFilename: { startsWith: tag } } });
  await prismaRaw.pushSubscription.deleteMany({ where: { endpoint: { contains: tag } } });
  if (!pushKeyExisted) await prismaRaw.pushKey.deleteMany({ where: { id: 1 } });
  await prismaRaw.member.deleteMany({ where: { email: { startsWith: tag } } });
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
