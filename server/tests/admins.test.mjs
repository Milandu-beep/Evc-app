import "./helpers/safety.mjs";
// Test d'intégration des permissions fines et de la gestion des administrateurs (Sprint 11, docs/AUTH.md §3-4).
// API HTTP réelle + vraie base. Utilise le compte SEED_ADMIN_* (Super Admin) ; crée des administrateurs temporaires
// (« …@admins-<tag>.test »), supprimés définitivement à la fin avec leurs sessions et leurs lignes d'audit.
// Le garde-fou « dernier Super Admin actif » n'est vérifiable que si le compte seed est le seul Super Admin actif (cas
// habituel) : il passe alors par le service (un acteur fictif), et le compte est remis en état si le garde-fou échouait.
// Lancer : npm run test:admins
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");

const started = new Date();
const tag = randomBytes(3).toString("hex");
const domain = `admins-${tag}.test`;
const server = app.listen(3129);
const base = "http://localhost:3129/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 300)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token = superToken, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null };
};
const login = (email, password) => call("POST", "/auth/login", { token: null, body: { email, password } });
const A = "/admin/admins";

const seedLogin = await login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
const superToken = seedLogin.b.data.token;
const superId = seedLogin.b.data.admin.id;

// Administrateur créé directement en base (permissions choisies) avec une session ouverte.
async function makeAdmin(permissions, role = "ADMIN") {
  const a = await prismaRaw.admin.create({ data: { email: `${randomBytes(3).toString("hex")}@${domain}`, password: "non-utilisé", firstName: "Test", lastName: `Admins${tag}`, role, permissions } });
  return { ...a, token: await accessTokenFor(prismaRaw, a.id) };
}

const MODULES = [
  ["EVENTS", ["/admin/events"]],
  ["NEWS", ["/admin/news"]],
  ["DAILY_MESSAGES", ["/admin/daily-messages"]],
  ["GALLERY", ["/admin/gallery/albums"]],
  ["SERMONS", ["/admin/sermons", "/admin/sermon-series"]],
  ["PEOPLE", ["/admin/people"]],
  ["NOTIFICATIONS", ["/admin/notifications"]],
];

try {
  // En premier : les tests suivants créent des Super Admins temporaires.
  const otherSupers = await prismaRaw.admin.count({ where: { role: "SUPER_ADMIN", isActive: true, deletedAt: null, NOT: { id: superId } } });
  if (otherSupers > 0) res.push("--  dernier Super Admin : non vérifié (plusieurs Super Admins actifs dans cette base)");
  else await t("dernier Super Admin actif : ni rétrogradé, ni désactivé, ni supprimé (409), même par un autre Super Admin", async () => {
    const adminService = await import("../src/services/admins/admin.service.js");
    const req = { user: { id: "00000000-0000-4000-8000-000000000000", role: "SUPER_ADMIN" }, headers: {} };
    try {
      for (const [label, fn] of [
        ["rétrogradation", () => adminService.update(superId, { role: "ADMIN" }, req)],
        ["désactivation", () => adminService.update(superId, { isActive: false }, req)],
        ["suppression", () => adminService.remove(superId, req)],
      ]) {
        let status = null;
        try { await fn(); } catch (e) { status = e.statusCode; }
        must(status === 409, `${label} : ${status}`);
      }
    } finally {
      await prismaRaw.admin.update({ where: { id: superId }, data: { role: "SUPER_ADMIN", isActive: true, deletedAt: null } });
    }
  });

  await t("permissions : chaque module exige SA permission (403 détaillé sinon) ; tableau de bord et compte ouverts à tous", async () => {
    for (const [perm, paths] of MODULES) {
      const only = await makeAdmin([perm]);
      for (const [other, otherPaths] of MODULES) {
        for (const p of otherPaths) {
          const r = await call("GET", p, { token: only.token });
          if (other === perm) must(r.s === 200, `${perm} -> ${p} : ${r.s}`);
          else must(r.s === 403 && r.b.message === `Permission requise : ${other}` && r.b.errors?.[0]?.message === other, `${perm} -> ${p} : ${r.s} ${r.b?.message}`);
        }
      }
      must((await call("GET", "/admin/dashboard", { token: only.token })).s === 200, "dashboard " + perm);
      must(paths.length > 0, "chemins");
    }
    const none = await makeAdmin([]);
    must((await call("GET", "/admin/dashboard", { token: none.token })).s === 200, "dashboard sans permission");
    const me = await call("GET", "/auth/me", { token: none.token });
    must(me.s === 200 && me.b.data.permissions.length === 0, "me sans permission");
  });

  await t("stockage : exige au moins une permission ; Super Admin : toutes les permissions, même avec une liste vide", async () => {
    const none = await makeAdmin([]);
    must((await call("POST", "/storage/upload", { token: none.token })).s === 403, "sans permission");
    const news = await makeAdmin(["NEWS"]);
    must((await call("POST", "/storage/upload", { token: news.token })).s === 422, "avec une permission : passe au contrôle du fichier");
    const sa = await makeAdmin([], "SUPER_ADMIN");
    for (const [, paths] of MODULES) for (const p of paths) must((await call("GET", p, { token: sa.token })).s === 200, "super admin " + p);
    const me = await call("GET", "/auth/me", { token: sa.token });
    must(me.b.data.permissions.length === MODULES.length, "permissions effectives du Super Admin");
  });

  await t("gestion des administrateurs : réservée au Super Admin (Admin 403, sans jeton 401) ; liste des permissions", async () => {
    const full = await makeAdmin(["EVENTS", "NEWS", "DAILY_MESSAGES", "GALLERY", "SERMONS", "PEOPLE", "NOTIFICATIONS"]);
    must((await call("GET", A, { token: full.token })).s === 403, "Admin");
    must((await call("POST", A, { token: full.token, body: {} })).s === 403, "Admin création");
    must((await call("GET", A, { token: null })).s === 401, "sans jeton");
    const p = await call("GET", `${A}/permissions`);
    must(p.s === 200 && p.b.data.join() === MODULES.map(([m]) => m).join(), "permissions " + JSON.stringify(p.b.data));
  });

  const pwd = "Admin-" + randomBytes(6).toString("hex");
  let created;
  await t("création : 201, rôle ADMIN et toutes les permissions par défaut, mot de passe jamais renvoyé, connexion possible", async () => {
    const r = await call("POST", A, { body: { email: `  Nouveau@${domain} `, firstName: "Jean", lastName: `Admins${tag}`, password: pwd } });
    must(r.s === 201, "création " + r.s + JSON.stringify(r.b));
    created = r.b.data;
    must(created.email === `nouveau@${domain}` && created.role === "ADMIN" && created.isActive, "valeurs");
    must(created.permissions.length === MODULES.length && created.openSessions === 0, "permissions / sessions");
    must(!("password" in created), "mot de passe absent");
    const row = await prismaRaw.admin.findUnique({ where: { id: created.id } });
    must(row.password.startsWith("$2b$12$") && (await bcrypt.compare(pwd, row.password)), "hash bcrypt 12");
    must((await login(created.email, pwd)).s === 200, "connexion");
    must((await call("GET", `${A}/${created.id}`)).b.data.openSessions === 1, "1 session ouverte");
  });

  await t("création : email déjà pris 409 ; données invalides 422 (email, mot de passe, rôle, permission inconnue) ; permissions dédoublonnées", async () => {
    const body = { email: `nouveau@${domain}`, firstName: "X", lastName: `Admins${tag}`, password: pwd };
    must((await call("POST", A, { body })).s === 409, "doublon");
    must((await call("POST", A, { body: { ...body, email: "pas-un-email" } })).s === 422, "email");
    must((await call("POST", A, { body: { ...body, email: `b@${domain}`, password: "court" } })).s === 422, "mot de passe");
    must((await call("POST", A, { body: { ...body, email: `b@${domain}`, role: "ROOT" } })).s === 422, "rôle");
    must((await call("POST", A, { body: { ...body, email: `b@${domain}`, permissions: ["NEWS", "ADMINS"] } })).s === 422, "permission inconnue");
    must((await call("POST", A, { body: { ...body, email: `b@${domain}`, permissions: "NEWS" } })).s === 422, "pas un tableau");
    const r = await call("POST", A, { body: { ...body, email: `c@${domain}`, permissions: ["NEWS", "EVENTS", "NEWS"] } });
    must(r.s === 201 && r.b.data.permissions.join() === "EVENTS,NEWS", "dédoublonnage " + JSON.stringify(r.b.data?.permissions));
    const e = await call("POST", A, { body: { ...body, email: `d@${domain}`, permissions: [] } });
    must(e.s === 201 && e.b.data.permissions.length === 0, "liste vide permise");
  });

  await t("liste : filtres (rôle, actif, recherche), pagination, sans mot de passe ; détail 404 / 422", async () => {
    const r = await call("GET", `${A}?q=Admins${tag}&limit=2&page=1`);
    must(r.s === 200 && r.b.data.length === 2 && r.b.meta.total >= 4, "pagination " + JSON.stringify(r.b.meta));
    must(r.b.data.every((a) => !("password" in a)), "sans mot de passe");
    const supers = await call("GET", `${A}?role=SUPER_ADMIN&q=${domain}&limit=100`);
    must(supers.b.data.every((a) => a.role === "SUPER_ADMIN") && supers.b.data.length >= 1, "filtre rôle");
    must((await call("GET", `${A}?role=ROOT`)).s === 422, "rôle invalide");
    must((await call("GET", `${A}/00000000-0000-4000-8000-000000000000`)).s === 404, "inconnu");
    must((await call("GET", `${A}/abc`)).s === 422, "id invalide");
  });

  await t("modification : noms, rôle, permissions (effet immédiat, audit avant/après) ; désactivation : sessions fermées", async () => {
    const s = await login(created.email, pwd);
    const tok = s.b.data.token;
    must((await call("GET", "/admin/news", { token: tok })).s === 200, "news avant");
    const r = await call("PATCH", `${A}/${created.id}`, { body: { firstName: "Paul", permissions: ["EVENTS"] } });
    must(r.s === 200 && r.b.data.firstName === "Paul" && r.b.data.permissions.join() === "EVENTS", "modifié");
    must((await call("GET", "/admin/news", { token: tok })).s === 403, "retrait immédiat");
    must((await call("GET", "/admin/events", { token: tok })).s === 200, "permission gardée");
    const log = await prismaRaw.auditLog.findFirst({ where: { action: "UPDATE", entity: "admins", entityId: created.id }, orderBy: { createdAt: "desc" } });
    must(log.changes.firstName === true && log.changes.permissions.to.join() === "EVENTS" && log.changes.permissions.from.length === MODULES.length, "audit " + JSON.stringify(log.changes));
    must((await call("PATCH", `${A}/${created.id}`, { body: { isActive: "non" } })).s === 422, "isActive invalide");
    const off = await call("PATCH", `${A}/${created.id}`, { body: { isActive: false } });
    must(off.s === 200 && off.b.data.isActive === false && off.b.data.openSessions === 0, "désactivé");
    must((await call("GET", "/auth/me", { token: tok })).s === 401, "jeton coupé");
    must((await call("POST", "/auth/refresh", { token: null, body: { refreshToken: s.b.data.refreshToken } })).s === 401, "refresh coupé");
    const reason = await prismaRaw.adminSession.findUnique({ where: { id: s.b.data.sessionId } });
    must(reason.revokedReason === "ACCOUNT_DISABLED", "motif");
    must((await call("PATCH", `${A}/${created.id}`, { body: { isActive: true, role: "SUPER_ADMIN" } })).b.data.role === "SUPER_ADMIN", "promotion");
    const promoted = await login(created.email, pwd);
    must((await call("GET", "/admin/news", { token: promoted.b.data.token })).s === 200, "Super Admin : toutes les permissions");
    must((await call("GET", A, { token: promoted.b.data.token })).s === 200, "accès à la gestion des admins");
    must((await call("PATCH", `${A}/${created.id}`, { body: { role: "ADMIN" } })).b.data.role === "ADMIN", "rétrogradation");
    must((await call("GET", A, { token: promoted.b.data.token })).s === 403, "rétrogradation immédiate");
  });

  await t("garde-fous : un Super Admin ne peut ni changer son rôle, ni se désactiver, ni se supprimer (409)", async () => {
    must((await call("PATCH", `${A}/${superId}`, { body: { role: "ADMIN" } })).s === 409, "rôle");
    must((await call("PATCH", `${A}/${superId}`, { body: { isActive: false } })).s === 409, "désactivation");
    must((await call("DELETE", `${A}/${superId}`)).s === 409, "suppression");
    const me = await prismaRaw.admin.findUnique({ where: { id: superId } });
    must(me.role === "SUPER_ADMIN" && me.isActive && !me.deletedAt, "inchangé");
    must((await call("PATCH", `${A}/${superId}`, { body: { role: "SUPER_ADMIN", firstName: me.firstName } })).s === 200, "même rôle : permis");
  });

  await t("nouveau mot de passe (Super Admin) : toutes les sessions du compte fermées, ancien refusé, nouveau accepté, audit sans secret", async () => {
    const s = await login(created.email, pwd);
    const next = "Reset-" + randomBytes(6).toString("hex");
    must((await call("POST", `${A}/${created.id}/password`, { body: { password: "court" } })).s === 422, "trop court");
    const r = await call("POST", `${A}/${created.id}/password`, { body: { password: next } });
    must(r.s === 200 && r.b.data.sessionsClosed >= 1, "reset " + JSON.stringify(r.b));
    must((await call("GET", "/auth/me", { token: s.b.data.token })).s === 401, "session fermée");
    must((await login(created.email, pwd)).s === 401 && (await login(created.email, next)).s === 200, "mots de passe");
    const log = await prismaRaw.auditLog.findFirst({ where: { action: "PASSWORD_CHANGE", entityId: created.id } });
    must(log.changes.by === "superAdmin" && !JSON.stringify(log.changes).includes(next), "audit");
  });

  await t("fermeture des sessions par le Super Admin : nombre fermé, jetons coupés, tracé", async () => {
    const victim = await makeAdmin(["NEWS"]);
    const r = await call("POST", `${A}/${victim.id}/revoke-sessions`);
    must(r.s === 200 && r.b.data.sessionsClosed === 1, "revoke " + JSON.stringify(r.b));
    must((await call("GET", "/admin/news", { token: victim.token })).s === 401, "coupé");
    must((await prismaRaw.auditLog.count({ where: { action: "SESSION_REVOKE", entityId: victim.id } })) === 1, "audit");
  });

  await t("suppression logique : sessions fermées, connexion refusée, email réservé (409) ; restauration désactivée puis réactivation", async () => {
    const victim = await makeAdmin(["NEWS"]);
    must((await call("DELETE", `${A}/${victim.id}`)).s === 200, "suppression");
    must((await call("GET", "/admin/news", { token: victim.token })).s === 401, "jeton coupé");
    must((await call("GET", `${A}?q=${victim.email}`)).b.data.length === 0, "absent de la liste");
    const del = await call("GET", `${A}?deleted=true&q=${victim.email}`);
    must(del.b.data.length === 1 && del.b.data[0].deletedAt, "corbeille");
    must((await call("DELETE", `${A}/${victim.id}`)).s === 404, "déjà supprimé");
    must((await call("PATCH", `${A}/${victim.id}`, { body: { firstName: "X" } })).s === 404, "non modifiable");
    must((await call("POST", A, { body: { email: victim.email, firstName: "X", lastName: `Admins${tag}`, password: pwd } })).s === 409, "email réservé");
    const r = await call("POST", `${A}/${victim.id}/restore`);
    must(r.s === 200 && r.b.data.isActive === false && !r.b.data.deletedAt, "restauré désactivé");
    must((await call("POST", `${A}/${victim.id}/restore`)).s === 409, "pas supprimé");
    must((await call("PATCH", `${A}/${victim.id}`, { body: { isActive: true } })).b.data.isActive === true, "réactivé");
    const actions = (await prismaRaw.auditLog.findMany({ where: { entity: "admins", entityId: victim.id }, select: { action: true } })).map((a) => a.action).sort().join();
    must(actions === "DELETE,RESTORE,UPDATE", "audit " + actions);
  });

  await t("journal d'audit : aucun mot de passe ; activité du tableau de bord : admins et admin_sessions réservés au Super Admin", async () => {
    const rows = await prismaRaw.auditLog.findMany({ where: { createdAt: { gte: started }, entity: { in: ["admins", "admin_sessions"] } } });
    must(rows.length > 0 && rows.every((r) => !/password"\s*:\s*"|\$2b\$/.test(JSON.stringify(r.changes ?? {}))), "aucun secret");
    const plain = await makeAdmin(["NEWS"]);
    must((await call("GET", "/admin/dashboard/activity?entity=admin_sessions", { token: plain.token })).s === 403, "admin_sessions : 403 pour un Admin");
    must((await call("GET", "/admin/dashboard/activity?entity=admins", { token: plain.token })).s === 403, "admins : 403 pour un Admin");
    const all = await call("GET", "/admin/dashboard/activity?limit=100", { token: plain.token });
    must(all.s === 200 && all.b.data.every((l) => !["admins", "admin_sessions"].includes(l.entity)), "lignes masquées");
    must((await call("GET", "/admin/dashboard/activity?action=PASSWORD_CHANGE")).s === 200, "nouvelles actions filtrables");
    must((await call("GET", "/admin/dashboard/activity?entity=admin_sessions")).s === 200, "Super Admin : admin_sessions");
  });
} finally {
  const ids = (await prismaRaw.admin.findMany({ where: { email: { endsWith: `@${domain}` } }, select: { id: true } })).map((a) => a.id);
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: { in: ids } }, { entityId: { in: ids } }] } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: ids } } });
  await prismaRaw.auditLog.deleteMany({ where: { createdAt: { gte: started }, entity: { in: ["admins", "admin_sessions"] }, adminId: superId } });
  await prismaRaw.adminSession.deleteMany({ where: { adminId: superId, createdAt: { gte: started } } });
}
const left = await prismaRaw.admin.count({ where: { email: { endsWith: `@${domain}` } } });
res.push(left === 0 ? "OK  nettoyage : aucun administrateur de test restant" : `KO  nettoyage : ${left} administrateurs restants`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
