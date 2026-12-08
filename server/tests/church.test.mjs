import "./helpers/safety.mjs";
// Test d'intégration de la page Église (GET /church, GET / PATCH /admin/church). API HTTP réelle + vraie base.
// Les paramètres existants sont sauvegardés puis restaurés à la fin ; fichiers et comptes de test supprimés.
// Lancer : npm run test:church
import { randomBytes } from "node:crypto";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");

const tag = randomBytes(3).toString("hex");
const domain = `church-${tag}.test`;
const server = app.listen(3134);
const base = "http://localhost:3134/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 300)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null };
};
const fileIds = [];
async function makeFile(folder) {
  const f = await prismaRaw.storageFile.create({ data: { provider: "CLOUDINARY", status: "READY", publicId: `test/${tag}/${randomBytes(4).toString("hex")}`, resourceType: "IMAGE", folder, originalFilename: "x.jpg", mimeType: "image/jpeg", bytes: 1000, width: 1200, height: 400, checksum: randomBytes(32).toString("hex") } });
  fileIds.push(f.id);
  return f;
}
async function makeAdmin(role) {
  const a = await prismaRaw.admin.create({ data: { email: `${role.toLowerCase()}@${domain}`, password: "x", firstName: "T", lastName: tag, role } });
  return { ...a, token: await accessTokenFor(prismaRaw, a.id) };
}

// Sauvegarde de l'état existant (restauré à la fin)
const saved = {
  setting: await prismaRaw.churchSetting.findUnique({ where: { id: 1 }, include: { translations: true } }),
  schedules: await prismaRaw.serviceSchedule.findMany({ include: { translations: true } }),
};

try {
  const sa = await makeAdmin("SUPER_ADMIN");
  const admin = await makeAdmin("ADMIN");

  await t("lecture publique : valeurs de la charte créées au premier accès, langue et repli", async () => {
    await prismaRaw.serviceSchedule.deleteMany({});
    await prismaRaw.churchSetting.deleteMany({});
    const fr = await call("GET", "/church?lang=fr");
    must(fr.s === 200 && fr.b.data.name === "Église Vie Céleste" && fr.b.data.slogan === "Vivre sur la terre comme au ciel", "valeurs initiales");
    must(fr.b.data.schedules.map((s) => s.dayOfWeek).join() === "TUESDAY,FRIDAY,SUNDAY" && fr.b.data.schedules[2].startTime === "08:30", "horaires de la charte, dans l'ordre de la semaine");
    must(!("logoId" in fr.b.data) && fr.b.data.social && fr.b.data.logo === null, "aucun champ interne");
    const en = await call("GET", "/church?lang=en");
    must(en.b.data.slogan === "Living on earth as in heaven" && en.b.data.schedules[2].label === "Sunday service", "anglais");
    await prismaRaw.churchSettingTranslation.updateMany({ where: { language: "en" }, data: { about: null } });
    must((await call("GET", "/church?lang=en")).b.data.about.startsWith("L'Église"), "repli sur le français");
  });

  await t("droits : Super Admin seulement (Admin 403, anonyme 401)", async () => {
    must((await call("GET", "/admin/church", { token: admin.token })).s === 403, "Admin 403");
    must((await call("PATCH", "/admin/church", { token: admin.token, body: { name: "X" } })).s === 403, "Admin PATCH 403");
    must((await call("GET", "/admin/church")).s === 401, "anonyme 401");
    const g = await call("GET", "/admin/church", { token: sa.token });
    must(g.s === 200 && g.b.data.translations.fr.slogan && g.b.data.schedules.length === 3 && g.b.data.schedules[0].label.fr, "détail toutes langues");
  });

  await t("modification : réseaux, coordonnées, textes, logo et couverture, horaires remplacés ; audit", async () => {
    const logo = await makeFile("branding/logos");
    const cover = await makeFile("branding/covers");
    const r = await call("PATCH", "/admin/church", { token: sa.token, body: {
      facebookUrl: "https://www.facebook.com/eglisevieceleste", youtubeUrl: "https://youtube.com/@evc", tiktokUrl: "", phone: "+243 81 000 0000",
      logoId: logo.id, coverId: cover.id,
      translations: { fr: { about: "Nouvelle présentation." }, en: { slogan: "Heaven on earth" } },
      schedules: [{ dayOfWeek: "SUNDAY", startTime: "09:00", endTime: "12:00", label: { fr: "Culte", en: "Service" } }, { dayOfWeek: "WEDNESDAY", startTime: "18:00", endTime: "20:00", isActive: false, label: { fr: "Prière" } }],
    } });
    must(r.s === 200, `PATCH ${r.s} ${JSON.stringify(r.b).slice(0, 200)}`);
    const d = r.b.data;
    must(d.facebookUrl === "https://www.facebook.com/eglisevieceleste" && d.tiktokUrl === null && d.logo?.id === logo.id && d.cover?.id === cover.id, "champs enregistrés");
    must(d.translations.fr.about === "Nouvelle présentation." && d.translations.fr.slogan === "Vivre sur la terre comme au ciel" && d.translations.en.slogan === "Heaven on earth", "textes partiels");
    must(d.schedules.length === 2 && d.schedules[0].dayOfWeek === "WEDNESDAY", "horaires remplacés et triés");
    const pub = (await call("GET", "/church?lang=fr")).b.data;
    must(pub.schedules.length === 1 && pub.social.facebook.includes("facebook") && pub.cover?.url, "public : horaires actifs, réseaux, couverture");
    const log = await prismaRaw.auditLog.findFirst({ where: { entity: "church_settings", adminId: sa.id }, orderBy: { createdAt: "desc" } });
    must(log?.changes?.fields?.includes("facebookUrl") && log.changes.fields.includes("schedules"), "audit");
  });

  await t("validations : liens d'un autre site, https obligatoire, horaires incohérents, image hors dossier", async () => {
    const bad = async (body, field) => {
      const r = await call("PATCH", "/admin/church", { token: sa.token, body });
      must(r.s === 422 && JSON.stringify(r.b.errors).includes(field), `${field} : ${r.s} ${JSON.stringify(r.b?.errors)}`);
    };
    await bad({ facebookUrl: "https://evil.example.com/page" }, "facebookUrl");
    await bad({ youtubeUrl: "http://youtube.com/@evc" }, "youtubeUrl");
    await bad({ schedules: [{ dayOfWeek: "SUNDAY", startTime: "11:00", endTime: "09:00" }] }, "endTime");
    await bad({ schedules: [{ dayOfWeek: "FUNDAY", startTime: "09:00", endTime: "10:00" }] }, "dayOfWeek");
    await bad({ phone: "abc" }, "phone");
    await bad({ coverId: (await makeFile("events/covers")).id }, "coverId");
    await bad({ translations: { fr: { about: "x".repeat(3001) } } }, "about");
  });
} finally {
  // Restauration de l'état d'origine
  await prismaRaw.serviceSchedule.deleteMany({});
  await prismaRaw.churchSetting.deleteMany({});
  if (saved.setting) {
    const { translations, updatedAt, ...row } = saved.setting;
    await prismaRaw.churchSetting.create({ data: { ...row, translations: { create: translations.map(({ id, settingId, ...t }) => t) } } });
  }
  for (const s of saved.schedules) {
    const { translations, ...row } = s;
    await prismaRaw.serviceSchedule.create({ data: { ...row, translations: { create: translations.map(({ id, scheduleId, ...t }) => t) } } });
  }
  const ids = (await prismaRaw.admin.findMany({ where: { email: { endsWith: `@${domain}` } }, select: { id: true } })).map((a) => a.id);
  await prismaRaw.auditLog.deleteMany({ where: { adminId: { in: ids } } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: ids } } });
  await prismaRaw.storageFile.deleteMany({ where: { id: { in: fileIds } } });
}
const left = (await prismaRaw.admin.count({ where: { email: { endsWith: `@${domain}` } } })) + (await prismaRaw.storageFile.count({ where: { id: { in: fileIds } } }));
res.push(left === 0 ? "OK  nettoyage : état d'origine restauré, aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
