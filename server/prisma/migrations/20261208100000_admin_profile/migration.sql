-- Profil personnel des administrateurs : téléphone et photo (dossier de stockage profiles/admins).
ALTER TABLE "admins" ADD COLUMN "phone" TEXT,
ADD COLUMN "photoId" UUID;

CREATE INDEX "admins_photoId_idx" ON "admins"("photoId");

ALTER TABLE "admins" ADD CONSTRAINT "admins_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "storage_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
