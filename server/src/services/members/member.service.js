import prisma from "../../config/prisma.js";
import AppError from "../../utils/AppError.js";
import { comparePassword, hashPassword } from "../../utils/password.js";
import { HTTP_STATUS } from "../../config/constants.js";
import { members as sessions } from "../session.service.js";
import * as auditService from "../audit.service.js";
import { pageMeta } from "../content/common.js";

// Comptes des membres du site public (docs/MEMBERS.md) : inscription, connexion, profil, appartenance à l'église.
// Les actions d'un membre sur son propre compte ne sont pas écrites dans le journal d'audit (réservé à l'administration) ;
// les décisions d'un Super Admin le sont.
const ENTITY = "members";

// Hash factice : on compare toujours un mot de passe, même si l'email n'existe pas (temps de réponse identique).
const DUMMY_HASH = "$2b$12$2L4ZcSpvlPridB6JR3SxZOw60FLTpeTkL9rAIcBVgevNS1xJSyaZi";

const emailTaken = () =>
  new AppError("Un compte existe déjà avec cet email : connectez-vous plutôt", HTTP_STATUS.CONFLICT, [{ field: "email", message: "Un compte existe déjà avec cet email : connectez-vous plutôt" }]);
const gone = () => new AppError("Ce compte n'existe plus ou a été désactivé par l'église", HTTP_STATUS.UNAUTHORIZED);
const notFound = () => new AppError("Membre introuvable", HTTP_STATUS.NOT_FOUND);
const wrongPassword = () => new AppError("Mot de passe incorrect", HTTP_STATUS.FORBIDDEN, [{ field: "password", message: "Ce mot de passe ne correspond pas à votre compte" }]);

// Profil renvoyé au membre lui-même : jamais le mot de passe.
// eslint-disable-next-line no-unused-vars
export const toPublic = ({ password, sessions: _s, ...m }) => m;

// Changement de demande d'adhésion : true = demander (si pas encore membre), false = retirer sa demande en attente.
function membershipChange(current, requested, now) {
  if (requested === true && current.membership === "NONE") return { membership: "REQUESTED", membershipRequestedAt: now, membershipDecidedAt: null };
  if (requested === false && current.membership === "REQUESTED") return { membership: "NONE", membershipRequestedAt: null };
  return {};
}

export async function register({ requestMembership = false, ...input }, req) {
  if (await prisma.member.findUnique({ where: { email: input.email }, select: { id: true } })) throw emailTaken();
  const now = new Date();
  const member = await prisma.member.create({
    data: {
      ...input,
      password: await hashPassword(input.password),
      lastLoginAt: now,
      ...(requestMembership && { membership: "REQUESTED", membershipRequestedAt: now }),
    },
  }).catch((err) => {
    if (err.code === "P2002") throw emailTaken(); // deux inscriptions simultanées avec le même email
    throw err;
  });
  return { ...(await sessions.open(member.id, req)), member: toPublic(member) };
}

export async function login(email, plainPassword, req) {
  const member = await prisma.member.findUnique({ where: { email } });
  const valid = await comparePassword(plainPassword, member?.password ?? DUMMY_HASH);
  if (!member || !valid || !member.isActive) throw new AppError("Email ou mot de passe incorrect : vérifiez les deux (le mot de passe tient compte des majuscules)", HTTP_STATUS.UNAUTHORIZED);
  const updated = await prisma.member.update({ where: { id: member.id }, data: { lastLoginAt: new Date() } });
  return { ...(await sessions.open(member.id, req)), member: toPublic(updated) };
}

export async function refresh(refreshToken, req) {
  const { memberId, ...tokens } = await sessions.rotate(refreshToken, req);
  return { ...tokens, member: await getProfile(memberId) };
}

export const logout = (refreshToken, req) => sessions.logout(refreshToken, req);

export async function getProfile(id) {
  const member = await prisma.member.findUnique({ where: { id } });
  if (!member || !member.isActive) throw gone();
  return toPublic(member);
}

// Modification de son profil. Changer d'email (identifiant de connexion) exige le mot de passe actuel.
export async function updateProfile(id, fields) {
  const input = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)); // champs absents : ignorés
  const current = await prisma.member.findUnique({ where: { id } });
  if (!current || !current.isActive) throw gone();
  const data = {};
  for (const key of ["firstName", "lastName", "phone", "language", "followsChurch", "newsOptIn"]) {
    if (key in input && input[key] !== current[key]) data[key] = input[key];
  }
  if ("requestMembership" in input) Object.assign(data, membershipChange(current, input.requestMembership, new Date()));
  if ("email" in input && input.email !== current.email) {
    if (!input.currentPassword || !(await comparePassword(input.currentPassword, current.password))) {
      throw new AppError("Mot de passe actuel incorrect", HTTP_STATUS.FORBIDDEN, [{ field: "currentPassword", message: "Ce n'est pas votre mot de passe actuel" }]);
    }
    if (await prisma.member.findUnique({ where: { email: input.email }, select: { id: true } })) throw emailTaken();
    data.email = input.email;
  }
  if (!Object.keys(data).length) return toPublic(current);
  return toPublic(await prisma.member.update({ where: { id }, data }));
}

// Nouveau mot de passe : les autres sessions sont fermées, la session courante reste ouverte.
export async function changePassword(member, currentPassword, newPassword) {
  const row = await prisma.member.findUnique({ where: { id: member.id }, select: { password: true } });
  if (!row || !(await comparePassword(currentPassword, row.password))) {
    throw new AppError("Mot de passe actuel incorrect", HTTP_STATUS.FORBIDDEN, [{ field: "currentPassword", message: "Ce n'est pas votre mot de passe actuel" }]);
  }
  await prisma.member.update({ where: { id: member.id }, data: { password: await hashPassword(newPassword) } });
  return { sessionsClosed: await sessions.revokeAll(member.id, "PASSWORD_CHANGED", { exceptSessionId: member.sessionId }) };
}

// Suppression de son compte : mot de passe exigé ; la ligne et ses sessions sont effacées (aucune donnée gardée).
export async function deleteAccount(id, password) {
  const row = await prisma.member.findUnique({ where: { id }, select: { password: true } });
  if (!row) throw gone();
  if (!(await comparePassword(password, row.password))) throw wrongPassword();
  await prisma.member.delete({ where: { id } });
}

// ---------------------------------------------------------------------------
// Administration (Super Admin)
// ---------------------------------------------------------------------------
export async function list({ page, limit, q, membership }) {
  const and = [];
  if (membership) and.push({ membership });
  if (q) and.push({ OR: ["email", "firstName", "lastName", "phone"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) });
  const where = and.length ? { AND: and } : {};
  // Demandes en attente d'abord, puis les plus récents.
  const [total, rows] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.findMany({ where, orderBy: [{ membershipRequestedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * limit, take: limit }),
  ]);
  return { items: rows.map(toPublic), meta: pageMeta(page, limit, total) };
}

export async function counts() {
  const groups = await prisma.member.groupBy({ by: ["membership"], _count: { _all: true } });
  const by = Object.fromEntries(groups.map((g) => [g.membership, g._count._all]));
  return { total: groups.reduce((n, g) => n + g._count._all, 0), community: by.NONE ?? 0, requested: by.REQUESTED ?? 0, members: by.MEMBER ?? 0 };
}

// Décision d'un Super Admin : appartenance (accepter, retirer) et activation. Désactiver ferme ses sessions.
export async function update(id, fields, req) {
  const input = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  const current = await prisma.member.findUnique({ where: { id } });
  if (!current) throw notFound();
  const data = {};
  if ("membership" in input && input.membership !== current.membership) {
    Object.assign(data, { membership: input.membership, membershipDecidedAt: new Date() });
    if (input.membership === "NONE") data.membershipRequestedAt = null;
  }
  if ("isActive" in input && input.isActive !== current.isActive) data.isActive = input.isActive;
  if (!Object.keys(data).length) return toPublic(current);
  const member = await prisma.member.update({ where: { id }, data });
  const sessionsClosed = data.isActive === false ? await sessions.revokeAll(id, "ACCOUNT_DISABLED") : 0;
  await auditService.record({
    action: "UPDATE", entity: ENTITY, entityId: id, req,
    changes: { ...("membership" in data && { membership: [current.membership, data.membership] }), ...("isActive" in data && { isActive: data.isActive, sessionsClosed }) },
  });
  return toPublic(member);
}
