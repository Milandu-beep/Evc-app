-- Page Église (Sprint 13) : photo de couverture et texte de présentation.
ALTER TABLE "church_settings" ADD COLUMN "coverId" UUID;
ALTER TABLE "church_setting_translations" ADD COLUMN "about" TEXT;
ALTER TABLE "church_settings" ADD CONSTRAINT "church_settings_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "storage_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
