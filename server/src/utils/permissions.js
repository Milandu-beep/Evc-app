import { ALL_PERMISSIONS, ROLES } from "../config/constants.js";

// Permissions effectives d'un administrateur : toutes pour un Super Admin, sinon sa liste (ordre canonique, sans doublon).
export const effectivePermissions = ({ role, permissions }) =>
  role === ROLES.SUPER_ADMIN ? [...ALL_PERMISSIONS] : ALL_PERMISSIONS.filter((p) => permissions?.includes(p));
