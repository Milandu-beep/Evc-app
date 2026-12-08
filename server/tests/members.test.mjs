import "./helpers/safety.mjs";
// Test d'intégration des comptes des membres du site (docs/MEMBERS.md) : inscription, connexion, rotation, profil,
// demande d'adhésion, décision du Super Admin, désactivation, suppression du compte, cloisonnement avec l'administration.
// Les appels qui vérifient un mot de passe partagent le limiteur de la connexion (10 par 15 minutes) : 10 au plus ici.
// API HTTP réelle + vraie base. Tout ce qui est créé (« …@members-<tag>.test ») est supprimé.
// Lancer : npm run test:members
import { randomBytes } from "node:crypto";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");

const started = new Date();
const tag = randomBytes(3).toString("hex");
const domain = `members-${tag}.test`;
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
const PASSWORD = `Membre-${tag}-2026`;
const email = (name) => `${name}@${domain}`;
const admins = [];
async function makeAdmin(role) {
  const a = await prismaRaw.admin.create({ data: { email: `${randomBytes(3).toString("hex")}@${domain}`, password: "x", firstName: "Test", lastName: `Membres${tag}`, role } });
  admins.push(a.id);
  return { ...a, token: await accessTokenFor(prismaRaw, a.id) };
}

try {
  const superAdmin = await makeAdmin("SUPER_ADMIN");
  const admin = await makeAdmin("ADMIN");
  let marie;
  let paul;

  await t("inscription « Rejoindre la communauté » : 201, jetons, profil sans mot de passe, suit l'église par défaut", async () => {
    const r = await call("POST", "/members/register", { body: { firstName: " Marie ", lastName: "Kabila", email: email("Marie"), password: PASSWORD, phone: "+243 81 000 0000", language: "fr" } });
    must(r.s === 201, `statut ${r.s} ${JSON.stringify(r.b)}`);
    const d = r.b.data;
    must(d.token && /^[A-Za-z0-9_-]{86}$/.test(d.refreshToken) && d.sessionId, "jetons");
    must(d.member.email === email("marie") && d.member.firstName === "Marie" && d.member.membership === "NONE" && d.member.followsChurch && d.member.newsOptIn, "profil");
    must(!("password" in d.member), "pas de mot de passe");
    marie = d;
  });

  await t("inscription « Devenir membre » : demande en attente ; email déjà pris (409) ; validations (422)", async () => {
    const r = await call("POST", "/members/register", { body: { firstName: "Paul", lastName: "Mbuyi", email: email("paul"), password: PASSWORD, requestMembership: true, language: "en" } });
    must(r.s === 201 && r.b.data.member.membership === "REQUESTED" && r.b.data.member.membershipRequestedAt && r.b.data.member.language === "en", "demande");
    paul = r.b.data;
    const dup = await call("POST", "/members/register", { body: { firstName: "X", lastName: "Y", email: email("marie"), password: PASSWORD } });
    must(dup.s === 409 && dup.b.errors?.[0]?.field === "email", `doublon ${dup.s}`);
    const bad = await call("POST", "/members/register", { body: { firstName: "", lastName: "Y", email: "pas-un-email", password: "court" } });
    must(bad.s === 422 && ["firstName", "email", "password"].every((f) => bad.b.errors.some((e) => e.field === f)), "validations");
    const pwd = bad.b.errors.find((e) => e.field === "password");
    must(/au moins 6 caractères/.test(pwd.message), `minimum membre : ${pwd.message}`);
  });

  await t("cloisonnement : un jeton de membre n'ouvre pas l'administration, un jeton d'administrateur n'ouvre pas un compte membre", async () => {
    must((await call("GET", "/auth/me", { token: marie.token })).s === 401, "/auth/me");
    must((await call("GET", "/admin/news", { token: marie.token })).s === 401, "/admin/news");
    must((await call("GET", "/members/me", { token: superAdmin.token })).s === 401, "jeton admin sur /members/me");
    must((await call("GET", "/members/me")).s === 401, "sans jeton");
  });

  await t("connexion : mauvais mot de passe (401, même message qu'un email inconnu), puis connexion et rotation du jeton", async () => {
    const wrong = await call("POST", "/members/login", { body: { email: email("marie"), password: "faux-mot-de-passe" } });
    const unknown = await call("POST", "/members/login", { body: { email: email("personne"), password: PASSWORD } });
    must(wrong.s === 401 && unknown.s === 401 && wrong.b.message === unknown.b.message, "401 identiques");
    const r = await call("POST", "/members/login", { body: { email: email("MARIE"), password: PASSWORD } });
    must(r.s === 200 && r.b.data.member.id === marie.member.id, "connexion");
    const rot = await call("POST", "/members/refresh", { body: { refreshToken: r.b.data.refreshToken } });
    must(rot.s === 200 && rot.b.data.refreshToken !== r.b.data.refreshToken && rot.b.data.member.email === email("marie"), "rotation");
    must((await call("GET", "/members/me", { token: rot.b.data.token })).s === 200, "nouveau jeton utilisable");
    // Réutilisation de l'ancien jeton : la session entière est fermée.
    must((await call("POST", "/members/refresh", { body: { refreshToken: r.b.data.refreshToken } })).s === 401, "réutilisation refusée");
    must((await call("GET", "/members/me", { token: rot.b.data.token })).s === 401, "session fermée");
    // Un jeton de rafraîchissement de membre n'est pas accepté par /auth/refresh (tables séparées).
    must((await call("POST", "/auth/refresh", { body: { refreshToken: marie.refreshToken } })).s === 401, "/auth/refresh");
  });

  await t("profil : nom, téléphone effacé, suivre / ne plus suivre, demande d'adhésion puis retrait ; email sans mot de passe refusé", async () => {
    let r = await call("PATCH", "/members/me", { token: marie.token, body: { firstName: "Marie-Claire", phone: null, followsChurch: false, newsOptIn: false } });
    must(r.s === 200 && r.b.data.firstName === "Marie-Claire" && r.b.data.phone === null && !r.b.data.followsChurch && !r.b.data.newsOptIn, `modifié ${r.s}`);
    r = await call("PATCH", "/members/me", { token: marie.token, body: { requestMembership: true, followsChurch: true } });
    must(r.b.data.membership === "REQUESTED" && r.b.data.followsChurch, "demande envoyée");
    r = await call("PATCH", "/members/me", { token: marie.token, body: { requestMembership: false } });
    must(r.b.data.membership === "NONE" && r.b.data.membershipRequestedAt === null, "demande retirée");
    must((await call("PATCH", "/members/me", { token: marie.token, body: { email: email("autre") } })).s === 403, "email sans mot de passe");
    must((await call("PATCH", "/members/me", { token: marie.token, body: { language: "de" } })).s === 422, "langue inconnue");
  });

  await t("administration : liste et compteurs (Super Admin), demande acceptée, Admin sans accès (403), décision tracée", async () => {
    must((await call("GET", "/admin/members", { token: admin.token })).s === 403, "Admin : 403");
    must((await call("GET", "/admin/members", { token: marie.token })).s === 401, "membre : 401");
    const list = await call("GET", `/admin/members?membership=REQUESTED&q=${encodeURIComponent(domain)}`, { token: superAdmin.token });
    must(list.s === 200 && list.b.data.length === 1 && list.b.data[0].id === paul.member.id && !("password" in list.b.data[0]), "demande listée");
    const counts = await call("GET", "/admin/members/counts", { token: superAdmin.token });
    must(counts.s === 200 && counts.b.data.requested >= 1 && counts.b.data.total >= 2, "compteurs");
    const r = await call("PATCH", `/admin/members/${paul.member.id}`, { token: superAdmin.token, body: { membership: "MEMBER" } });
    must(r.s === 200 && r.b.data.membership === "MEMBER" && r.b.data.membershipDecidedAt, "accepté");
    must((await call("GET", "/members/me", { token: paul.token })).b.data.membership === "MEMBER", "vu par le membre");
    const audit = await prismaRaw.auditLog.findFirst({ where: { entity: "members", entityId: paul.member.id, adminId: superAdmin.id } });
    must(audit?.changes?.membership?.join() === "REQUESTED,MEMBER", "audit");
  });

  await t("désactivation par le Super Admin : sessions fermées, connexion refusée ; réactivation", async () => {
    let r = await call("PATCH", `/admin/members/${paul.member.id}`, { token: superAdmin.token, body: { isActive: false } });
    must(r.s === 200 && r.b.data.isActive === false, "désactivé");
    must((await call("GET", "/members/me", { token: paul.token })).s === 401, "jeton refusé");
    must((await call("POST", "/members/login", { body: { email: email("paul"), password: PASSWORD } })).s === 401, "connexion refusée");
    r = await call("PATCH", `/admin/members/${paul.member.id}`, { token: superAdmin.token, body: { isActive: true } });
    must(r.b.data.isActive === true, "réactivé");
  });

  await t("mot de passe : l'actuel est exigé ; les autres sessions sont fermées, la session courante reste ouverte", async () => {
    const other = (await call("POST", "/members/login", { body: { email: email("marie"), password: PASSWORD } })).b.data;
    must((await call("PATCH", "/members/me/password", { token: marie.token, body: { currentPassword: "faux", newPassword: `${PASSWORD}-2` } })).s === 403, "mauvais actuel");
    const r = await call("PATCH", "/members/me/password", { token: marie.token, body: { currentPassword: PASSWORD, newPassword: `${PASSWORD}-2` } });
    must(r.s === 200 && r.b.data.sessionsClosed >= 1, `changé ${r.s}`);
    must((await call("GET", "/members/me", { token: other.token })).s === 401, "autre session fermée");
    must((await call("GET", "/members/me", { token: marie.token })).s === 200, "session courante ouverte");
  });

  await t("suppression de son compte : mot de passe exigé, ligne et sessions effacées", async () => {
    must((await call("DELETE", "/members/me", { token: marie.token, body: { password: "faux" } })).s === 403, "mauvais mot de passe");
    must((await call("DELETE", "/members/me", { token: marie.token, body: { password: `${PASSWORD}-2` } })).s === 200, "supprimé");
    must(!(await prismaRaw.member.findUnique({ where: { id: marie.member.id } })), "ligne effacée");
    must((await prismaRaw.memberSession.count({ where: { memberId: marie.member.id } })) === 0, "sessions effacées");
    must((await call("GET", "/members/me", { token: marie.token })).s === 401, "jeton refusé");
  });
} finally {
  await prismaRaw.member.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: { in: admins } }, { entity: "members", createdAt: { gte: started }, adminId: null }] } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: admins } } });
}
const left = (await prismaRaw.member.count({ where: { email: { endsWith: `@${domain}` } } })) + (await prismaRaw.admin.count({ where: { email: { endsWith: `@${domain}` } } }));
res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
