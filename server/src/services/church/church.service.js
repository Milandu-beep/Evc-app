import prisma from "../../config/prisma.js";
import AppError from "../../utils/AppError.js";
import { HTTP_STATUS } from "../../config/constants.js";
import { CHURCH_DEFAULTS, CHURCH_IMAGE_FOLDERS } from "../../config/church.js";
import { coverDto } from "../content/dto.js";
import * as audit from "../audit.service.js";

// Paramètres de l'église (une seule ligne, id = 1) : identité, présentation FR/EN, coordonnées, réseaux, horaires,
// logo et couverture. Lecture publique pour la page Église du site ; modification par le Super Admin. Voir docs/CHURCH.md.
const ID = 1;
const LANGS = ["fr", "en"];
const TEXT_FIELDS = ["slogan", "about", "mission", "address", "addressReference"];
const FIELDS = ["name", "email", "phone", "whatsapp", "facebookUrl", "youtubeUrl", "tiktokUrl", "logoId", "coverId"];
const INCLUDE = { logo: true, cover: true, translations: true };
const DAY_ORDER = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const scheduleOrder = (a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime);

// Crée la ligne et les horaires avec les valeurs de la charte la première fois (idempotent, sûr en concurrence).
async function ensure(tx = prisma) {
  const existing = await tx.churchSetting.findUnique({ where: { id: ID }, include: INCLUDE });
  if (existing) return existing;
  await tx.churchSetting.createMany({ data: [{ id: ID, name: CHURCH_DEFAULTS.name, email: CHURCH_DEFAULTS.email }], skipDuplicates: true });
  await tx.churchSettingTranslation.createMany({
    data: LANGS.map((language) => ({ settingId: ID, language, ...CHURCH_DEFAULTS.translations[language] })), skipDuplicates: true,
  });
  if (!(await tx.serviceSchedule.count())) {
    for (const s of CHURCH_DEFAULTS.schedules) {
      await tx.serviceSchedule.create({ data: { dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime,
        translations: { create: LANGS.map((language) => ({ language, label: s.label[language] })) } } });
    }
  }
  return tx.churchSetting.findUnique({ where: { id: ID }, include: INCLUDE });
}

const schedules = (where = {}) => prisma.serviceSchedule.findMany({ where, include: { translations: true } });

// --- Lecture publique : une langue (repli sur le français) ---
export async function getPublic(lang) {
  const s = await ensure();
  const byLang = Object.fromEntries(s.translations.map((t) => [t.language, t]));
  const pick = (field) => byLang[lang]?.[field] ?? byLang.fr?.[field] ?? null;
  const rows = (await schedules({ isActive: true })).sort(scheduleOrder);
  return {
    name: s.name,
    language: lang,
    ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, pick(f)])),
    email: s.email,
    phone: s.phone,
    whatsapp: s.whatsapp,
    social: { facebook: s.facebookUrl, youtube: s.youtubeUrl, tiktok: s.tiktokUrl },
    logo: coverDto(s.logo),
    cover: coverDto(s.cover),
    schedules: rows.map((r) => {
      const label = r.translations.find((t) => t.language === lang) ?? r.translations.find((t) => t.language === "fr");
      return { dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, label: label?.label ?? null };
    }),
    updatedAt: s.updatedAt,
  };
}

// --- Administration : toutes les langues ---
function adminDto(s, rows) {
  return {
    ...Object.fromEntries(FIELDS.filter((f) => !f.endsWith("Id")).map((f) => [f, s[f]])),
    logo: coverDto(s.logo),
    cover: coverDto(s.cover),
    translations: Object.fromEntries(s.translations.map((t) => [t.language, Object.fromEntries(TEXT_FIELDS.map((f) => [f, t[f]]))])),
    schedules: rows.sort(scheduleOrder).map((r) => ({
      id: r.id, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isActive: r.isActive,
      label: Object.fromEntries(r.translations.map((t) => [t.language, t.label])),
    })),
    updatedAt: s.updatedAt,
  };
}

export async function getAdmin() {
  return adminDto(await ensure(), await schedules());
}

async function assertImage(field, id) {
  if (!id) return;
  const file = await prisma.storageFile.findUnique({ where: { id } });
  if (!file || file.status !== "READY" || file.resourceType !== "IMAGE" || file.folder !== CHURCH_IMAGE_FOLDERS[field]) {
    throw new AppError("Données invalides", HTTP_STATUS.UNPROCESSABLE, [
      { field, message: `Image introuvable, non prête ou hors du dossier ${CHURCH_IMAGE_FOLDERS[field]}` },
    ]);
  }
}

// Modification partielle. translations.<lang> : champs fournis seulement (null efface) ; schedules : liste complète
// qui remplace les horaires existants.
export async function update(input, req) {
  const current = await ensure();
  for (const field of Object.keys(CHURCH_IMAGE_FOLDERS)) if (input[field] !== undefined) await assertImage(field, input[field]);
  const changed = [];
  await prisma.$transaction(async (tx) => {
    const data = {};
    for (const f of FIELDS) if (input[f] !== undefined && input[f] !== current[f]) data[f] = input[f];
    if (Object.keys(data).length) await tx.churchSetting.update({ where: { id: ID }, data });
    changed.push(...Object.keys(data));
    for (const lang of LANGS) {
      const t = input.translations?.[lang];
      if (!t) continue;
      const values = Object.fromEntries(TEXT_FIELDS.filter((f) => t[f] !== undefined).map((f) => [f, t[f]]));
      if (!Object.keys(values).length) continue;
      await tx.churchSettingTranslation.upsert({ where: { settingId_language: { settingId: ID, language: lang } }, create: { settingId: ID, language: lang, ...values }, update: values });
      changed.push(...Object.keys(values).map((f) => `${lang}.${f}`));
    }
    if (input.schedules) {
      await tx.serviceSchedule.deleteMany({});
      for (const s of input.schedules) {
        await tx.serviceSchedule.create({ data: { dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, isActive: s.isActive ?? true,
          translations: { create: LANGS.filter((l) => s.label?.[l]).map((language) => ({ language, label: s.label[language] })) } } });
      }
      changed.push("schedules");
    }
  });
  if (changed.length) await audit.record({ action: "UPDATE", entity: "church_settings", entityId: ID, changes: { fields: changed }, req });
  return getAdmin();
}
