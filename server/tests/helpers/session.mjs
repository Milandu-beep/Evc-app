// Ouvre une session de test pour un administrateur créé directement en base (sans mot de passe utilisable)
// et retourne un jeton d'accès valide pour elle. Depuis le Sprint 11, un jeton sans session est refusé (docs/AUTH.md).
// Les sessions sont supprimées avec leur administrateur (ON DELETE CASCADE).
export async function accessTokenFor(prismaRaw, adminId, extraClaims = {}) {
  const { signToken } = await import("../../src/utils/jwt.js");
  const session = await prismaRaw.adminSession.create({ data: { adminId, expiresAt: new Date(Date.now() + 24 * 3600 * 1000) } });
  return signToken({ ...extraClaims, id: adminId, sid: session.id });
}
