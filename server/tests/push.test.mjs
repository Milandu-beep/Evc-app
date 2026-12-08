import "./helpers/safety.mjs";
// Test d'intégration des notifications push du navigateur (docs/NOTIFICATIONS.md) : clés VAPID créées une fois, abonnement
// d'un appareil (visiteur, membre, administrateur), audiences, langue, appareils expirés retirés, reprise sans doublon.
// Les envois passent par un faux service push qui chiffre vraiment le contenu (web-push) sans appel réseau.
// Lancer : npm run test:push
import { createECDH, randomBytes } from "node:crypto";
import { generateRequestDetails } from "web-push";

const { default: app } = await import("../src/app.js");
const { prismaRaw } = await import("../src/config/prisma.js");
const { accessTokenFor } = await import("./helpers/session.mjs");
const { WebPushProvider, getProvider, setProvider } = await import("../src/services/notifications/providers/index.js");
const { ProviderError } = await import("../src/services/notifications/providers/provider.js");

const tag = randomBytes(3).toString("hex");
const domain = `push-${tag}.test`;
const server = app.listen(3136);
const base = "http://localhost:3136/api";
const res = [];
const t = async (name, fn) => { try { await fn(); res.push("OK  " + name); } catch (e) { res.push("KO  " + name + " -> " + String(e.message).slice(0, 300)); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { s: r.status, b: text ? JSON.parse(text) : null };
};
// Un vrai abonnement de navigateur : clé publique P-256 et secret d'authentification de 16 octets.
const device = (name, language) => {
  const ecdh = createECDH("prime256v1");
  return { endpoint: `https://push.${domain}/${name}-${randomBytes(6).toString("hex")}`, keys: { p256dh: ecdh.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") }, ...(language && { language }) };
};
const message = (id, audience = "ALL") => ({
  notificationId: id, audience, type: "NEWS", defaultLanguage: "fr",
  contents: { fr: { title: "Actualité", body: "Culte de louange", path: "/news/culte" }, en: { title: "News", body: "Worship service", path: "/news/worship" } },
  data: { type: "NEWS" },
});
const uuid = () => crypto.randomUUID();

const keyBefore = await prismaRaw.pushKey.findUnique({ where: { id: 1 } });
const initial = getProvider();
const admins = [];

try {
  const admin = await prismaRaw.admin.create({ data: { email: `admin@${domain}`, password: "x", firstName: "Test", lastName: `Push${tag}`, role: "ADMIN", permissions: [] } });
  admins.push(admin.id);
  const adminToken = await accessTokenFor(prismaRaw, admin.id);
  const reg = await call("POST", "/members/register", { body: { firstName: "Marie", lastName: "Kabila", email: `marie@${domain}`, password: `Push-${tag}-2026` } });
  const memberToken = reg.b.data.token ?? reg.b.data.accessToken;

  // Faux service push : vérifie que le contenu se chiffre avec les clés de l'appareil, puis répond selon l'endpoint.
  const calls = [];
  const sendImpl = async (sub, payload, options) => {
    generateRequestDetails(sub, payload, options); // lève si clés VAPID ou clés de l'appareil invalides
    calls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload), options });
    if (sub.endpoint.includes("/gone-")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    if (sub.endpoint.includes("/down-")) throw Object.assign(new Error("Unavailable"), { statusCode: 503 });
    return { statusCode: 201 };
  };
  const provider = new WebPushProvider({ sendImpl });

  await t("fournisseur par défaut : webpush, désactivé tant que ses clés ne sont pas chargées", async () => {
    must(initial.name === "webpush" && initial.enabled === false && initial.publicKey === null, `${initial.name} ${initial.enabled}`);
  });

  await t("clés VAPID : créées une seule fois et gardées en base ; deux serveurs lisent la même clé", async () => {
    await provider.init();
    const other = await new WebPushProvider({ sendImpl }).init();
    must(provider.enabled && provider.publicKey && provider.publicKey === other.publicKey, "même clé");
    must((await prismaRaw.pushKey.count()) === 1, "une seule ligne");
    const fromEnv = await new WebPushProvider({ publicKey: "pub", privateKey: "priv" }).init();
    must(fromEnv.publicKey === "pub", "clés de l'environnement prioritaires");
  });

  await t("configuration publique : clé publique donnée au site quand le push est actif", async () => {
    setProvider(provider);
    const cfg = await call("GET", "/notifications/config");
    must(cfg.s === 200 && cfg.b.data.provider === "webpush" && cfg.b.data.enabled === true && cfg.b.data.publicKey === provider.publicKey, JSON.stringify(cfg.b.data));
    must(!JSON.stringify(cfg.b).includes(provider.keys.privateKey), "jamais la clé privée");
  });

  const visitor = device("visitor", "en");
  const member = device("member");
  const adminDevice = device("admin");
  const gone = device("gone");

  await t("abonnement : visiteur, membre (lié à son compte), administrateur ; réabonner met à jour ; données invalides 422", async () => {
    let r = await call("POST", "/push/subscriptions", { body: visitor });
    must(r.s === 200 && r.b.data.linked === "visitor" && r.b.data.language === "en", JSON.stringify(r.b));
    r = await call("POST", "/push/subscriptions", { token: memberToken, body: member });
    must(r.s === 200 && r.b.data.linked === "member", "membre : " + JSON.stringify(r.b));
    r = await call("POST", "/admin/push/subscriptions", { token: adminToken, body: adminDevice });
    must(r.s === 200 && r.b.data.linked === "admin", "admin : " + JSON.stringify(r.b));
    must((await call("POST", "/admin/push/subscriptions", { body: adminDevice })).s === 401, "admin sans jeton : 401");
    await call("POST", "/push/subscriptions", { body: gone });
    r = await call("POST", "/push/subscriptions", { body: { ...visitor, language: "fr" } });
    must(r.s === 200 && (await prismaRaw.pushSubscription.count({ where: { endpoint: visitor.endpoint } })) === 1 && r.b.data.language === "fr", "mis à jour, pas dupliqué");
    await call("POST", "/push/subscriptions", { body: { ...visitor, language: "en" } });
    for (const [body, label] of [[{ ...visitor, endpoint: "http://push.test/x" }, "http"], [{ ...visitor, keys: { ...visitor.keys, p256dh: "court" } }, "p256dh"], [{ ...visitor, keys: { ...visitor.keys, auth: "?!" } }, "auth"], [{ ...visitor, language: "de" }, "langue"], [{}, "vide"]]) {
      must((await call("POST", "/push/subscriptions", { body })).s === 422, `422 : ${label}`);
    }
  });

  await t("compteurs (permission NOTIFICATIONS) : appareils du site, membres, visiteurs, administrateurs", async () => {
    must((await call("GET", "/admin/push/counts", { token: adminToken })).s === 403, "sans permission : 403");
    await prismaRaw.admin.update({ where: { id: admin.id }, data: { permissions: ["NOTIFICATIONS"] } });
    const c = (await call("GET", "/admin/push/counts", { token: adminToken })).b.data;
    must(c.devices >= 3 && c.members >= 1 && c.admins >= 1, JSON.stringify(c));
  });

  const ours = (list) => list.filter((c) => c.endpoint.includes(domain));

  await t("envoi à tous : chaque appareil du site dans sa langue, lien de la page, jamais les appareils d'administration ; appareil expiré retiré", async () => {
    calls.length = 0;
    const id = uuid();
    const out = await provider.send(message(id));
    const mine = ours(calls);
    const byName = (n) => mine.find((c) => c.endpoint.includes(`/${n}-`));
    must(byName("visitor")?.payload.title === "News" && byName("visitor").payload.path === "/news/worship", "visiteur en anglais");
    must(byName("member")?.payload.title === "Actualité" && byName("member").payload.tag === id, "membre en français");
    must(!byName("admin"), "pas l'appareil d'administration");
    must(byName("visitor").options.vapidDetails.publicKey === provider.publicKey && byName("visitor").options.TTL === 86400, "clés VAPID et durée de vie");
    must(out.recipients >= 2 && out.providerMessageId === `webpush:${id}`, JSON.stringify(out));
    must((await prismaRaw.pushSubscription.count({ where: { endpoint: gone.endpoint } })) === 0, "appareil expiré (410) supprimé");
  });

  await t("reprise de la même notification : aucun appareil déjà servi ne la reçoit deux fois", async () => {
    const id = uuid();
    await provider.send(message(id));
    calls.length = 0;
    await provider.send(message(id));
    must(ours(calls).length === 0, `renvoyée à ${ours(calls).length} appareil(s)`);
  });

  await t("audiences : ADMINS (notification de test) → appareils d'administration ; MEMBERS → membres ; VISITORS → visiteurs", async () => {
    const run = async (audience) => {
      calls.length = 0;
      await provider.send(message(uuid(), audience));
      return ours(calls).map((c) => c.endpoint.split("/").pop().split("-")[0]).sort().join(",");
    };
    must((await run("ADMINS")) === "admin", "ADMINS");
    must((await run("MEMBERS")) === "member", "MEMBERS");
    must((await run("VISITORS")) === "visitor", "VISITORS");
  });

  await t("service push injoignable pour tous : erreur passagère (nouvelle tentative) ; appareil compté en échec", async () => {
    const only = provider;
    const down = device("down");
    await call("POST", "/push/subscriptions", { body: down });
    // Les autres appareils ont déjà reçu cette notification : seul l'appareil en panne reste à servir
    const id = uuid();
    await prismaRaw.pushSubscription.updateMany({ where: { endpoint: { contains: domain, not: down.endpoint } }, data: { lastNotificationId: id } });
    let err = null;
    try {
      await only.send(message(id));
    } catch (e) {
      err = e;
    }
    must(err instanceof ProviderError && err.retryable === true, "erreur passagère : " + err?.message);
    must((await prismaRaw.pushSubscription.findUnique({ where: { endpoint: down.endpoint } })).failures === 1, "échec compté");
  });

  await t("désabonnement : l'appareil est retiré ; supprimer le compte du membre retire ses appareils", async () => {
    must((await call("DELETE", "/push/subscriptions", { body: { endpoint: visitor.endpoint } })).b.data.removed === 1, "retiré");
    must((await call("DELETE", "/push/subscriptions", { body: { endpoint: visitor.endpoint } })).b.data.removed === 0, "déjà retiré");
    await call("DELETE", "/members/me", { token: memberToken, body: { password: `Push-${tag}-2026` } });
    must((await prismaRaw.pushSubscription.count({ where: { endpoint: member.endpoint } })) === 0, "appareils du membre retirés");
  });
} finally {
  setProvider(initial);
  await prismaRaw.pushSubscription.deleteMany({ where: { endpoint: { contains: domain } } });
  await prismaRaw.member.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  await prismaRaw.auditLog.deleteMany({ where: { adminId: { in: admins } } });
  await prismaRaw.admin.deleteMany({ where: { id: { in: admins } } });
  if (!keyBefore) await prismaRaw.pushKey.deleteMany({ where: { id: 1 } }); // clés créées par le test uniquement
}
const left = (await prismaRaw.pushSubscription.count({ where: { endpoint: { contains: domain } } })) + (await prismaRaw.member.count({ where: { email: { endsWith: `@${domain}` } } }));
res.push(left === 0 ? "OK  nettoyage : aucune donnée de test restante" : `KO  nettoyage : ${left} lignes restantes`);
await new Promise((r) => server.close(r));
await prismaRaw.$disconnect();
console.log(res.join("\n"));
