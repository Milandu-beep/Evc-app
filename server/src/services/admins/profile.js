import prisma from "../../config/prisma.js";
import AppError from "../../utils/AppError.js";
import { HTTP_STATUS } from "../../config/constants.js";

// Photo de profil d'un administrateur : image prête, envoyée dans le dossier « profiles/admins ».
export async function assertProfilePhoto(id) {
  if (!id) return;
  const file = await prisma.storageFile.findUnique({ where: { id } });
  if (!file || file.status !== "READY" || file.resourceType !== "IMAGE" || file.folder !== "profiles/admins") {
    throw new AppError("Données invalides", HTTP_STATUS.UNPROCESSABLE, [
      { field: "photoId", message: "Image introuvable, non prête ou hors du dossier profiles/admins" },
    ]);
  }
}
