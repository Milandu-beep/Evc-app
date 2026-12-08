import "./helpers/safety.mjs";
// Test d'intégration du profil personnel des administrateurs (PATCH /auth/me) et des champs de profil gérés par le
// Super Admin (/admin/admins). API HTTP réelle + vraie base. Les fichiers « photo » sont créés directement en base
// (aucun envoi chez le fournisseur). Tout ce qui est créé (« …@profile-<tag>.test », fichiers, audit) est supprimé.
// Lancer : npm run test:profile
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");
const { default: CloudinaryProvider } = await import("../src/services/storage/providers/cloudinary.provider.js");
const { default: sharp } = await import("sharp");
// Faux fournisseur : aucun appel réseau vers Cloudinary.
CloudinaryProvider.prototype.put = async ({ publicId, bytes }) => ({ publicId, url: "http://stub/" + publicId, secureUrl: "https://stub/" + publicId, bytes });
CloudinaryProvider.prototype.destroy = async () => true;
CloudinaryProvider.prototype.urlFor = (f, o = {}) => `https://stub/${o.thumbnail ? "thumb/" : ""}${f.publicId}`;

const started = new Date();
const tag = randomBytes(3).toString("hex");
const domain = `profile-${tag}.test`;
const server = app.listen(3133);
const base = "http://localhost:3133/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 300)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null };
};

const PASSWORD = `Profil-${tag}-2026`;
async function makeAdmin(role = "ADMIN") {
  const a = await prismaRaw.admin.create({ data: { email: `${randomBytes(3).toString("hex")}@${domain}`, password: await bcrypt.hash(PASSWORD, 4), firstName: "Test", lastName: `Profil${tag}`, role, permissions: ["NEWS"] } });
  return { ...a, token: await accessTokenFor(prismaRaw, a.id) };
}
const fileIds = [];
async function makeFile(folder = "profiles/admins", resourceType = "IMAGE") {
  const f = await prismaRaw.storageFile.create({ data: { provider: "CLOUDINARY", status: "READY", publicId: `test/${tag}/${randomBytes(4).toString("hex")}`, resourceType, folder, originalFilename: "photo.jpg", mimeType: "image/jpeg", bytes: 1000, width: 200, height: 200, checksum: randomBytes(32).toString("hex") } });
  fileIds.push(f.id);
  return f;
}

try {
  const me = await makeAdmin();
  const photo = await makeFile();

  await t("profil : un Admin modifie son nom, son téléphone et sa photo ; le profil renvoie la photo en URL, jamais photoId", async () => {
    const r = await call("PATCH", "/auth/me", { token: me.token, body: { firstName: "Marie", lastName: "Kabila", phone: "+243 81 234 5678", photoId: photo.id } });
    must(r.s === 200, `statut ${r.s} ${JSON.stringify(r.b)}`);
    const p = r.b.data;
    must(p.firstName === "Marie" && p.lastName === "Kabila" && p.phone === "+243 81 234 5678", "champs");
    must(p.photo?.id === photo.id && typeof p.photo.url === "string" && !("photoId" in p) && !("password" in p), "photo calculée, pas de secret");
    const again = await call("GET", "/auth/me", { token: me.token });
    must(again.b.data.photo?.id === photo.id && again.b.data.phone === "+243 81 234 5678", "relu par /auth/me");
  });

  await t("profil : rôle et permissions ignorés ; téléphone vidé ; photo retirée (null)", async () => {
    const r = await call("PATCH", "/auth/me", { token: me.token, body: { role: "SUPER_ADMIN", permissions: ["EVENTS"], phone: "", photoId: null } });
    must(r.s === 200 && r.b.data.role === "ADMIN" && r.b.data.permissions.join() === "NEWS", "rôle/permissions inchangés");
    must(r.b.data.phone === null && r.b.data.photo === null, "effacés");
  });

  await t("profil : validations (nom vide, téléphone invalide, photo hors profiles/admins ou introuvable)", async () => {
    must((await call("PATCH", "/auth/me", { token: me.token, body: { firstName: "" } })).s === 422, "nom vide");
    must((await call("PATCH", "/auth/me", { token: me.token, body: { phone: "abc" } })).s === 422, "téléphone");
    const other = await makeFile("news/covers");
    const wrong = await call("PATCH", "/auth/me", { token: me.token, body: { photoId: other.id } });
    must(wrong.s === 422 && wrong.b.errors?.[0]?.field === "photoId", "mauvais dossier : " + wrong.s);
    must((await call("PATCH", "/auth/me", { token: me.token, body: { photoId: "00000000-0000-4000-8000-000000000000" } })).s === 422, "introuvable");
    must((await call("PATCH", "/auth/me", { body: { firstName: "X" } })).s === 401, "sans jeton");
  });

  await t("profil : changer d'email exige le mot de passe actuel (403) ; email pris (409) ; puis connexion avec le nouvel email", async () => {
    const newEmail = `nouveau-${tag}@${domain}`;
    must((await call("PATCH", "/auth/me", { token: me.token, body: { email: newEmail } })).s === 403, "sans mot de passe");
    must((await call("PATCH", "/auth/me", { token: me.token, body: { email: newEmail, currentPassword: "faux-mot-de-passe" } })).s === 403, "mauvais mot de passe");
    const other = await makeAdmin();
    must((await call("PATCH", "/auth/me", { token: me.token, body: { email: other.email, currentPassword: PASSWORD } })).s === 409, "email pris");
    const ok = await call("PATCH", "/auth/me", { token: me.token, body: { email: newEmail.toUpperCase(), currentPassword: PASSWORD } });
    must(ok.s === 200 && ok.b.data.email === newEmail, "email changé (minuscules)");
    must((await call("POST", "/auth/login", { body: { email: newEmail, password: PASSWORD } })).s === 200, "connexion");
  });

  await t("Super Admin : crée un administrateur avec téléphone et photo, puis modifie son email et sa photo", async () => {
    const sa = await makeAdmin("SUPER_ADMIN");
    const p1 = await makeFile();
    const created = await call("POST", "/admin/admins", { token: sa.token, body: { email: `cree-${tag}@${domain}`, firstName: "Jean", lastName: "Mbala", password: PASSWORD, phone: "+243 99 000 0000", photoId: p1.id, permissions: ["EVENTS"] } });
    must(created.s === 201 || created.s === 200, `création ${created.s} ${JSON.stringify(created.b)}`);
    const a = created.b.data;
    must(a.phone === "+243 99 000 0000" && a.photo?.id === p1.id, "profil complet à la création");
    const p2 = await makeFile();
    const upd = await call("PATCH", `/admin/admins/${a.id}`, { token: sa.token, body: { email: `modifie-${tag}@${domain}`, photoId: p2.id, phone: null } });
    must(upd.s === 200 && upd.b.data.email === `modifie-${tag}@${domain}` && upd.b.data.photo?.id === p2.id && upd.b.data.phone === null, `modification ${upd.s} ${JSON.stringify(upd.b.data)}`);
    must((await call("PATCH", `/admin/admins/${a.id}`, { token: sa.token, body: { email: me.email.includes("nouveau") ? me.email : `nouveau-${tag}@${domain}` } })).s === 409, "email pris : 409");
    const list = await call("GET", `/admin/admins?search=modifie-${tag}`, { token: sa.token });
    must(list.s === 200 && list.b.data.some((x) => x.id === a.id && x.photo?.id === p2.id), "photo dans la liste");
    must((await call("POST", "/admin/admins", { token: me.token, body: { email: `x-${tag}@${domain}`, firstName: "X", lastName: "Y", password: PASSWORD } })).s === 403, "un Admin ne crée pas d'administrateur");
  });

  await t("photo : un Admin SANS permission de module envoie sa photo (rangée dans profiles/admins) ; fichier requis", async () => {
    const nobody = await prismaRaw.admin.create({ data: { email: `sansperm-${tag}@${domain}`, password: await bcrypt.hash(PASSWORD, 4), firstName: "Sans", lastName: "Permission", role: "ADMIN", permissions: [] } });
    const token = await accessTokenFor(prismaRaw, nobody.id);
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 47, g: 93, b: 168 } } }).png().toBuffer();
    const form = new FormData();
    form.append("file", new Blob([png], { type: "image/png" }), "moi.png");
    form.append("folder", "events");
    const r = await fetch(base + "/auth/me/photo", { method: "POST", headers: { authorization: "Bearer " + token }, body: form });
    const b = await r.json();
    must(r.status === 200 && b.data.photo?.url?.startsWith("https://stub/") && !("photoId" in b.data), `envoi ${r.status} ${JSON.stringify(b).slice(0, 200)}`);
    const f = await prismaRaw.storageFile.findUnique({ where: { id: b.data.photo.id } });
    fileIds.push(f.id);
    must(f.folder === "profiles/admins", "dossier imposé");
    const empty = await fetch(base + "/auth/me/photo", { method: "POST", headers: { authorization: "Bearer " + token }, body: new FormData() });
    must(empty.status === 422, `sans fichier ${empty.status}`);
    must((await fetch(base + "/auth/me/photo", { method: "POST", body: form })).status === 401, "non connecté : 401");
  });

  await t("journal d'audit : modification de son profil tracée sans secret", async () => {
    const rows = await prismaRaw.auditLog.findMany({ where: { entityId: me.id, action: "UPDATE", createdAt: { gte: started } } });
    must(rows.length >= 1 && rows.every((r) => r.changes?.by === "self" && !/password|\$2b\$/.test(JSON.stringify(r.changes))), "audit");
  });
} finally {
  const ids = (await prismaRaw.admin.findMany({ where: { email: { endsWith: `@${domain}` } }, select: { id: true } })).map((a) => a.id);
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: { in: ids } }, { entityId: { in: ids } }] } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: ids } } });
  await prismaRaw.admin.updateMany({ where: { id: { in: ids } }, data: { photoId: null } });
  await prismaRaw.auditLog.deleteMany({ where: { entityId: { in: fileIds } } });
  await prismaRaw.storageFile.deleteMany({ where: { id: { in: fileIds } } });
}
const left = await prismaRaw.admin.count({ where: { email: { endsWith: `@${domain}` } } }) + await prismaRaw.storageFile.count({ where: { id: { in: fileIds } } });
res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
