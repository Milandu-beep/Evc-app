import "./helpers/safety.mjs";
// Test d'intégration des sessions (Sprint 11, docs/AUTH.md §1-2) : API HTTP réelle + vraie base de données.
// Vérifie : réponse de connexion, rotation du jeton de rafraîchissement, détection de réutilisation (y compris simultanée),
// expirations, déconnexion (une, toutes), liste et fermeture des sessions, changement de mot de passe, configuration.
// Crée un administrateur temporaire, supprimé à la fin (ses sessions avec lui).
// Lancer : npm run test:sessions
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import bcrypt from "bcrypt";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const sessionService = await import("../src/services/session.service.js");

const started = new Date();
const tag = randomBytes(3).toString("hex");
const server = app.listen(3128);
const base = "http://localhost:3128/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 280)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null, h: r.headers };
};
const sha = (v) => createHash("sha256").update(v).digest("hex");
const ME = "/auth/me";
const refresh = (refreshToken) => call("POST", "/auth/refresh", { body: { refreshToken } });
// Sessions supplémentaires ouvertes par le service (le limiteur de connexion n'autorise que 10 connexions HTTP par 15 minutes).
const openSession = async () => sessionService.open(admin.id, { headers: { "user-agent": "suite-sessions" }, ip: "127.0.0.1" });
const audits = (action) => prismaRaw.auditLog.count({ where: { action, createdAt: { gte: started }, OR: [{ adminId: admin.id }, { entityId: admin.id }] } });

let password = "Test-" + randomBytes(8).toString("hex");
const email = `sessions-${tag}@test.local`;
const admin = await prismaRaw.admin.create({ data: { email, password: await bcrypt.hash(password, 10), firstName: "Test", lastName: `Sessions${tag}`, role: "ADMIN", permissions: ["NEWS", "EVENTS"] } });

try {
  const login = await call("POST", "/auth/login", { body: { email, password } });
  const L = login.b?.data;

  await t("connexion : jeton d'accès court, jeton de rafraîchissement opaque, session, permissions effectives, no-store", async () => {
    must(login.s === 200, "login " + login.s);
    must(L.token && L.tokenType === "Bearer" && L.expiresIn === 15 * 60, "jeton d'accès / durée " + L.expiresIn);
    must(/^[A-Za-z0-9_-]{86}$/.test(L.refreshToken), "jeton de rafraîchissement");
    const days = (new Date(L.refreshExpiresAt) - Date.now()) / 86400000;
    must(days > 29.9 && days <= 30, "expiration à 30 jours : " + days);
    must(L.sessionId && JSON.stringify(L.admin.permissions) === JSON.stringify(["EVENTS", "NEWS"]), "permissions " + JSON.stringify(L.admin.permissions));
    must(!("password" in L.admin) && !("deletedAt" in L.admin), "champs internes");
    must(login.h.get("cache-control") === "no-store", "cache-control");
    const payload = JSON.parse(Buffer.from(L.token.split(".")[1], "base64url"));
    must(payload.id === admin.id && payload.sid === L.sessionId && !("role" in payload), "contenu du jeton " + JSON.stringify(payload));
    must((payload.exp - payload.iat) === 900, "exp");
    const session = await prismaRaw.adminSession.findUnique({ where: { id: L.sessionId }, include: { refreshTokens: true } });
    must(session.userAgent && session.refreshTokens.length === 1, "session en base");
    must(session.refreshTokens[0].tokenHash === sha(L.refreshToken), "empreinte SHA-256 seulement");
    const maxDays = (session.expiresAt - Date.now()) / 86400000;
    must(maxDays > 89.9 && maxDays <= 90, "limite absolue 90 jours");
    must((await call("GET", ME, { token: L.token })).s === 200, "accès");
  });

  await t("rafraîchissement : nouveau couple dans la même session ; l'ancien jeton d'accès reste valable jusqu'à son expiration", async () => {
    const r = await refresh(L.refreshToken);
    must(r.s === 200 && r.b.data.sessionId === L.sessionId, "refresh " + r.s);
    must(r.b.data.refreshToken !== L.refreshToken && r.b.data.token, "nouveau jeton");
    must(r.h.get("cache-control") === "no-store", "no-store");
    must(r.b.data.admin.id === admin.id && r.b.data.admin.permissions.length === 2, "profil relu");
    must((await call("GET", ME, { token: r.b.data.token })).s === 200, "nouveau jeton d'accès");
    must((await call("GET", ME, { token: L.token })).s === 200, "ancien jeton d'accès");
    const rows = await prismaRaw.refreshToken.findMany({ where: { sessionId: L.sessionId }, orderBy: { createdAt: "asc" } });
    must(rows.length === 2 && rows[0].usedAt && !rows[1].usedAt, "consommé / actif");
    L.next = r.b.data;
  });

  await t("RÉUTILISATION : présenter un jeton déjà consommé ferme toute la session (jetons d'accès compris) et est tracé", async () => {
    must((await refresh(L.refreshToken)).s === 401, "réutilisation refusée");
    const s = await prismaRaw.adminSession.findUnique({ where: { id: L.sessionId } });
    must(s.revokedAt && s.revokedReason === "REUSE_DETECTED", "session fermée " + s.revokedReason);
    must((await refresh(L.next.refreshToken)).s === 401, "le jeton légitime suivant est aussi refusé");
    must((await call("GET", ME, { token: L.next.token })).s === 401, "jeton d'accès coupé immédiatement");
    must((await audits("TOKEN_REUSE")) === 1, "audit TOKEN_REUSE");
  });

  await t("rafraîchissements SIMULTANÉS avec le même jeton : un seul réussit, puis la session est fermée", async () => {
    const s = await openSession();
    const both = await Promise.all([refresh(s.refreshToken), refresh(s.refreshToken)]);
    const codes = both.map((r) => r.s).sort();
    must(codes[0] === 200 && codes[1] === 401, "codes " + codes);
    const row = await prismaRaw.adminSession.findUnique({ where: { id: s.sessionId } });
    must(row.revokedReason === "REUSE_DETECTED", "session fermée");
  });

  await t("refus : jeton inconnu 401, corps invalide 422, jeton expiré 401, session trop ancienne 401, compte désactivé 401", async () => {
    must((await refresh(randomBytes(64).toString("base64url"))).s === 401, "inconnu");
    must((await call("POST", "/auth/refresh", { body: {} })).s === 422, "absent");
    must((await refresh("court")).s === 422, "mal formé");
    const a = await openSession();
    await prismaRaw.refreshToken.updateMany({ where: { sessionId: a.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    must((await refresh(a.refreshToken)).s === 401, "jeton expiré");
    const b = await openSession();
    await prismaRaw.adminSession.update({ where: { id: b.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    must((await refresh(b.refreshToken)).s === 401, "session trop ancienne");
    must((await call("GET", ME, { token: b.token })).s === 401, "jeton d'accès d'une session expirée");
    const c = await openSession();
    await prismaRaw.admin.update({ where: { id: admin.id }, data: { isActive: false } });
    must((await refresh(c.refreshToken)).s === 401, "compte désactivé");
    await prismaRaw.admin.update({ where: { id: admin.id }, data: { isActive: true } });
    must((await refresh(c.refreshToken)).s === 200, "réactivé : le jeton n'a pas été consommé");
  });

  await t("déconnexion : session fermée, jetons coupés ; idempotente et muette (jeton inconnu ou déjà fermé -> 200) ; tracée", async () => {
    const s = await openSession();
    const before = await audits("LOGOUT");
    must((await call("POST", "/auth/logout", { body: { refreshToken: s.refreshToken } })).s === 200, "logout");
    must((await call("GET", ME, { token: s.token })).s === 401, "accès coupé");
    must((await refresh(s.refreshToken)).s === 401, "refresh refusé");
    must((await call("POST", "/auth/logout", { body: { refreshToken: s.refreshToken } })).s === 200, "deuxième fois");
    must((await call("POST", "/auth/logout", { body: { refreshToken: randomBytes(64).toString("base64url") } })).s === 200, "inconnu");
    must((await call("POST", "/auth/logout", { body: {} })).s === 422, "corps invalide");
    must((await audits("LOGOUT")) === before + 1, "une seule ligne d'audit");
    const row = await prismaRaw.adminSession.findUnique({ where: { id: s.sessionId } });
    must(row.revokedReason === "LOGOUT", "motif");
  });

  await t("sessions : liste des sessions ouvertes (courante signalée), fermeture d'une session, 404 pour une autre ou déjà fermée", async () => {
    await prismaRaw.adminSession.updateMany({ where: { adminId: admin.id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "REVOKED" } });
    const a = await openSession();
    const b = await openSession();
    const list = await call("GET", "/auth/sessions", { token: a.token });
    must(list.s === 200 && list.b.data.length === 2, "2 sessions : " + list.b?.data?.length);
    must(list.b.data.filter((x) => x.current).length === 1 && list.b.data.find((x) => x.current).id === a.sessionId, "courante");
    must(list.b.data.every((x) => x.userAgent === "suite-sessions" && x.lastUsedAt && x.expiresAt), "champs");
    must(list.h.get("cache-control") === "no-store", "no-store");
    must((await call("DELETE", `/auth/sessions/${b.sessionId}`, { token: a.token })).s === 200, "fermeture");
    must((await call("GET", ME, { token: b.token })).s === 401, "session fermée coupée");
    must((await call("GET", ME, { token: a.token })).s === 200, "courante intacte");
    must((await call("DELETE", `/auth/sessions/${b.sessionId}`, { token: a.token })).s === 404, "déjà fermée");
    const superSession = await prismaRaw.adminSession.findFirst({ where: { admin: { role: "SUPER_ADMIN" } }, select: { id: true } });
    if (superSession) must((await call("DELETE", `/auth/sessions/${superSession.id}`, { token: a.token })).s === 404, "session d'un autre compte");
    must((await call("DELETE", "/auth/sessions/pas-un-uuid", { token: a.token })).s === 422, "id invalide");
    must((await call("GET", "/auth/sessions")).s === 401, "sans jeton");
    must((await audits("SESSION_REVOKE")) === 1, "audit");
  });

  await t("déconnexion de toutes les sessions : nombre fermé, tous les jetons coupés, courante comprise", async () => {
    const a = await openSession();
    const b = await openSession();
    const r = await call("POST", "/auth/logout-all", { token: a.token });
    must(r.s === 200 && r.b.data.revoked >= 2, "revoked " + JSON.stringify(r.b));
    must((await call("GET", ME, { token: a.token })).s === 401 && (await call("GET", ME, { token: b.token })).s === 401, "coupés");
    must((await refresh(b.refreshToken)).s === 401, "refresh");
    must((await prismaRaw.adminSession.count({ where: { adminId: admin.id, revokedAt: null } })) === 0, "aucune ouverte");
  });

  await t("mot de passe : actuel faux 403, identique ou trop court 422 ; succès : autres sessions fermées, courante gardée, audit sans secret", async () => {
    const a = await openSession();
    const b = await openSession();
    const P = (body) => call("PATCH", "/auth/password", { token: a.token, body });
    const next = "Nouveau-" + randomBytes(6).toString("hex");
    must((await P({ currentPassword: "mauvais-mdp", newPassword: next })).s === 403, "actuel faux");
    must((await P({ currentPassword: password, newPassword: password })).s === 422, "identique");
    must((await P({ currentPassword: password, newPassword: "court" })).s === 422, "trop court");
    must((await P({ currentPassword: password, newPassword: "é".repeat(40) })).s === 422, "plus de 72 octets");
    const ok = await P({ currentPassword: password, newPassword: next });
    must(ok.s === 200 && ok.b.data.sessionsClosed >= 1, "succès " + ok.s);
    must((await call("GET", ME, { token: a.token })).s === 200, "courante gardée");
    must((await call("GET", ME, { token: b.token })).s === 401, "autre fermée");
    const row = await prismaRaw.admin.findUnique({ where: { id: admin.id } });
    must(await bcrypt.compare(next, row.password), "enregistré");
    must(row.password.startsWith("$2b$12$"), "coût 12");
    const log = await prismaRaw.auditLog.findFirst({ where: { action: "PASSWORD_CHANGE", entityId: admin.id } });
    must(log && !JSON.stringify(log.changes).includes(next) && !JSON.stringify(log.changes).includes(password), "audit sans mot de passe");
    must((await call("POST", "/auth/login", { body: { email, password } })).s === 401, "ancien refusé");
    must((await call("POST", "/auth/login", { body: { email, password: next } })).s === 200, "nouveau accepté");
    password = next;
  });

  await t("purge : à la connexion, les sessions expirées ou fermées depuis plus de 30 jours sont supprimées", async () => {
    const old = new Date(Date.now() - 31 * 86400000);
    const a = await prismaRaw.adminSession.create({ data: { adminId: admin.id, expiresAt: old } });
    const b = await prismaRaw.adminSession.create({ data: { adminId: admin.id, expiresAt: new Date(Date.now() + 86400000), revokedAt: old, revokedReason: "LOGOUT" } });
    const recent = await prismaRaw.adminSession.create({ data: { adminId: admin.id, expiresAt: new Date(Date.now() + 86400000), revokedAt: new Date(), revokedReason: "LOGOUT" } });
    must((await call("POST", "/auth/login", { body: { email, password } })).s === 200, "login");
    const left = await prismaRaw.adminSession.findMany({ where: { id: { in: [a.id, b.id, recent.id] } }, select: { id: true } });
    must(left.length === 1 && left[0].id === recent.id, "purge " + left.length);
  });

  await t("configuration : JWT_EXPIRES_IN borné (1 minute à 24 heures), durées des sessions bornées et cohérentes", async () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const run = (env) => {
      try {
        return execFileSync(process.execPath, ["--input-type=module", "-e", "const { default: e } = await import('./src/config/env.js'); console.log(JSON.stringify(e.jwt))"], { cwd, env: { ...process.env, ...env }, stdio: "pipe" }).toString().trim();
      } catch (e) { return String(e.stderr); }
    };
    const def = JSON.parse(run({ JWT_EXPIRES_IN: "", REFRESH_TOKEN_TTL_DAYS: "", SESSION_MAX_DAYS: "" }));
    must(def.expiresIn === 900 && def.refreshTtlDays === 30 && def.sessionMaxDays === 90, "défauts " + JSON.stringify(def));
    must(JSON.parse(run({ JWT_EXPIRES_IN: "1h" })).expiresIn === 3600, "1h");
    must(run({ JWT_EXPIRES_IN: "7d" }).includes("JWT_EXPIRES_IN invalide"), "7d refusé");
    must(run({ JWT_EXPIRES_IN: "30s" }).includes("JWT_EXPIRES_IN invalide"), "30s refusé");
    must(run({ JWT_EXPIRES_IN: "abc" }).includes("JWT_EXPIRES_IN invalide"), "format");
    must(run({ REFRESH_TOKEN_TTL_DAYS: "0" }).includes("REFRESH_TOKEN_TTL_DAYS invalide"), "refresh 0");
    must(run({ REFRESH_TOKEN_TTL_DAYS: "60", SESSION_MAX_DAYS: "30" }).includes("SESSION_MAX_DAYS doit"), "incohérent");
  });
} finally {
  await prismaRaw.auditLog.deleteMany({ where: { OR: [{ adminId: admin.id }, { entityId: admin.id }] } });
  await prismaRaw.admin.deleteMany({ where: { id: admin.id } });
}
await prismaRaw.auditLog.deleteMany({ where: { createdAt: { gte: started }, entity: { in: ["admins", "admin_sessions"] }, adminId: null } });
const left = (await prismaRaw.admin.count({ where: { lastName: `Sessions${tag}` } })) + (await prismaRaw.adminSession.count({ where: { adminId: admin.id } }));
res.push(left === 0 ? "OK  nettoyage : aucun administrateur ni session de test restant" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
