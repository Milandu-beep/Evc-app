import "./helpers/safety.mjs";
// Test d'intégration des interactions sociales (docs/SOCIAL.md) : « j'aime », commentaires, partages, compteurs groupés,
// cibles non publiques refusées, modération par le Super Admin. API HTTP réelle + vraie base. Tout ce qui est créé est supprimé.
// Lancer : npm run test:social
import { randomBytes, randomUUID } from "node:crypto";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");

const started = new Date();
const tag = randomBytes(3).toString("hex");
const domain = `social-${tag}.test`;
const server = app.listen(3135);
const base = "http://localhost:3135/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 300)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null };
};
const PASSWORD = `Social-${tag}-2026`;
const admins = [];
async function makeAdmin(role) {
  const a = await prismaRaw.admin.create({ data: { email: `${randomBytes(3).toString("hex")}@${domain}`, password: "x", firstName: "Test", lastName: `Social${tag}`, role } });
  admins.push(a.id);
  return { ...a, token: await accessTokenFor(prismaRaw, a.id) };
}
const register = async (first, extra = {}) =>
  (await call("POST", "/members/register", { body: { firstName: first, lastName: "Kabila", email: `${first.toLowerCase()}@${domain}`, password: PASSWORD, ...extra } })).b.data;
const news = (title, status) => prismaRaw.news.create({ data: { status, publishedAt: status === "PUBLISHED" ? new Date() : null, translations: { create: [{ language: "fr", title: `${title} ${tag}`, slug: `${title.toLowerCase()}-${tag}`, content: "Texte." }] } } });

try {
  const superAdmin = await makeAdmin("SUPER_ADMIN");
  const admin = await makeAdmin("ADMIN");
  const published = await news("Publiee", "PUBLISHED");
  const draft = await news("Brouillon", "DRAFT");
  const marie = await register("Marie");
  const paul = await register("Paul", { requestMembership: false });
  await prismaRaw.member.update({ where: { id: paul.member.id }, data: { membership: "MEMBER" } });
  const N = `NEWS:${published.id}`;
  let commentId;

  await t("j'aime : réservé aux membres (401), idempotent, compté ; retiré ; jeton d'administrateur refusé", async () => {
    must((await call("PUT", `/social/likes/NEWS/${published.id}`)).s === 401, "visiteur");
    must((await call("PUT", `/social/likes/NEWS/${published.id}`, { token: superAdmin.token })).s === 401, "administrateur");
    let r = await call("PUT", `/social/likes/NEWS/${published.id}`, { token: marie.token });
    must(r.s === 200 && r.b.data.likes === 1 && r.b.data.liked, `aimé ${r.s}`);
    r = await call("PUT", `/social/likes/NEWS/${published.id}`, { token: marie.token });
    must(r.b.data.likes === 1, "idempotent");
    r = await call("PUT", `/social/likes/NEWS/${published.id}`, { token: paul.token });
    must(r.b.data.likes === 2, "deux j'aime");
    r = await call("DELETE", `/social/likes/NEWS/${published.id}`, { token: paul.token });
    must(r.b.data.likes === 1 && !r.b.data.liked, "retiré");
  });

  await t("cibles : brouillon, cible inconnue ou type invalide refusés (404 / 422)", async () => {
    must((await call("PUT", `/social/likes/NEWS/${draft.id}`, { token: marie.token })).s === 404, "brouillon");
    must((await call("PUT", `/social/likes/SERMON/${published.id}`, { token: marie.token })).s === 404, "mauvais type");
    must((await call("PUT", `/social/likes/NEWS/${randomUUID()}`, { token: marie.token })).s === 404, "inconnue");
    must((await call("PUT", `/social/likes/FOO/${published.id}`, { token: marie.token })).s === 422, "type invalide");
    must((await call("POST", `/social/comments/NEWS/${draft.id}`, { token: marie.token, body: { body: "Amen" } })).s === 404, "commentaire sur brouillon");
  });

  await t("commentaires : publiés par un membre (texte jamais du HTML), auteur « Prénom I. », badge membre, ordre chronologique", async () => {
    must((await call("POST", `/social/comments/NEWS/${published.id}`, { body: { body: "Amen" } })).s === 401, "visiteur");
    must((await call("POST", `/social/comments/NEWS/${published.id}`, { token: marie.token, body: { body: "   " } })).s === 422, "vide");
    must((await call("POST", `/social/comments/NEWS/${published.id}`, { token: marie.token, body: { body: "x".repeat(1001) } })).s === 422, "trop long");
    const r = await call("POST", `/social/comments/NEWS/${published.id}`, { token: marie.token, body: { body: "  Gloire à Dieu <b>!</b>  " } });
    must(r.s === 201 && r.b.data.body === "Gloire à Dieu <b>!</b>" && r.b.data.author.name === "Marie K." && r.b.data.mine, `publié ${r.s}`);
    commentId = r.b.data.id;
    await call("POST", `/social/comments/NEWS/${published.id}`, { token: paul.token, body: { body: "Amen" } });
    const list = await call("GET", `/social/comments/NEWS/${published.id}`, { token: paul.token });
    must(list.s === 200 && list.b.data.length === 2 && list.b.data[0].id === commentId && list.b.data[1].author.churchMember, "liste");
    must(!list.b.data[0].mine && list.b.data[1].mine && !JSON.stringify(list.b.data).includes(domain), "mine, pas d'email");
    must(list.b.meta.total === 2, "total");
  });

  await t("partages : comptés pour tous ; compteurs groupés avec « liked » du membre connecté ; cibles invalides refusées", async () => {
    must((await call("POST", `/social/shares/NEWS/${published.id}`)).b.data.shares === 1, "partage");
    await call("POST", `/social/shares/NEWS/${published.id}`);
    const other = `NEWS:${randomUUID()}`;
    let r = await call("GET", `/social/summary?targets=${N},${other},${N}`, { token: marie.token });
    must(r.s === 200 && Object.keys(r.b.data).length === 2, "doublons retirés");
    must(r.b.data[N].likes === 1 && r.b.data[N].comments === 2 && r.b.data[N].shares === 2 && r.b.data[N].liked, `compteurs ${JSON.stringify(r.b.data[N])}`);
    must(r.b.data[other].likes === 0 && !r.b.data[other].liked, "cible sans activité");
    r = await call("GET", `/social/summary?targets=${N}`);
    must(r.s === 200 && r.b.data[N].liked === false, "visiteur : liked faux");
    must((await call("GET", `/social/summary?targets=${N}`, { token: "jeton-invalide" })).s === 401, "jeton invalide : 401");
    must((await call("GET", "/social/summary?targets=NEWS:pas-un-uuid")).s === 422, "cible invalide");
  });

  await t("modération (Super Admin) : liste avec titre et lien, masquer (disparaît du site), réafficher, supprimer ; Admin 403 ; tracé", async () => {
    must((await call("GET", "/admin/comments", { token: admin.token })).s === 403, "Admin : 403");
    const list = await call("GET", `/admin/comments?q=${encodeURIComponent("Gloire à Dieu")}`, { token: superAdmin.token });
    const row = list.b.data.find((c) => c.id === commentId);
    must(row && row.target.title === `Publiee ${tag}` && row.target.path === `/news/publiee-${tag}` && row.member.email === `marie@${domain}`, "ligne");
    must((await call("PATCH", `/admin/comments/${commentId}`, { token: superAdmin.token, body: { status: "HIDDEN" } })).s === 200, "masqué");
    let site = await call("GET", `/social/comments/NEWS/${published.id}`);
    must(site.b.data.length === 1 && (await call("GET", `/social/summary?targets=${N}`)).b.data[N].comments === 1, "masqué du site");
    await call("PATCH", `/admin/comments/${commentId}`, { token: superAdmin.token, body: { status: "VISIBLE" } });
    site = await call("GET", `/social/comments/NEWS/${published.id}`);
    must(site.b.data.length === 2, "réaffiché");
    const counts = await call("GET", "/admin/comments/counts", { token: superAdmin.token });
    must(counts.s === 200 && counts.b.data.visible >= 2, "compteurs");
    const paulComment = site.b.data[1].id;
    must((await call("DELETE", `/admin/comments/${paulComment}`, { token: superAdmin.token })).s === 200, "supprimé");
    const audit = await prismaRaw.auditLog.count({ where: { entity: "comments", entityId: { in: [commentId, paulComment] }, adminId: superAdmin.id } });
    must(audit === 3, `tracé (${audit})`);
  });

  await t("suppression de son commentaire ; celui d'un autre : 404 ; supprimer son compte efface ses j'aime et commentaires", async () => {
    const r = await call("POST", `/social/comments/NEWS/${published.id}`, { token: paul.token, body: { body: "À supprimer" } });
    must((await call("DELETE", `/social/comments/${r.b.data.id}`, { token: marie.token })).s === 404, "pas le sien");
    must((await call("DELETE", `/social/comments/${r.b.data.id}`, { token: paul.token })).s === 200, "le sien");
    await call("DELETE", "/members/me", { token: marie.token, body: { password: PASSWORD } });
    const s = (await call("GET", `/social/summary?targets=${N}`)).b.data[N];
    must(s.likes === 0 && s.comments === 0, `effacés avec le compte ${JSON.stringify(s)}`);
  });
} finally {
  const ids = (await prismaRaw.news.findMany({ where: { translations: { some: { title: { contains: tag } } } }, select: { id: true } })).map((n) => n.id);
  await prismaRaw.comment.deleteMany({ where: { targetId: { in: ids } } });
  await prismaRaw.reaction.deleteMany({ where: { targetId: { in: ids } } });
  await prismaRaw.shareCount.deleteMany({ where: { targetId: { in: ids } } });
  await prismaRaw.news.deleteMany({ where: { id: { in: ids } } });
  await prismaRaw.member.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: { in: admins } }, { entity: "comments", createdAt: { gte: started } }] } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: admins } } });
}
const left = (await prismaRaw.member.count({ where: { email: { endsWith: `@${domain}` } } })) + (await prismaRaw.news.count({ where: { translations: { some: { title: { contains: tag } } } } }));
res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
