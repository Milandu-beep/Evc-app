import { getLang } from "./i18n.js";

// Dates à l'heure de l'église (charte §11 ; API : APP_TIMEZONE, Kinshasa).
export const TIME_ZONE = "Africa/Kinshasa";
const locale = () => (getLang() === "en" ? "en-GB" : "fr-FR");
const fmt = (options) => new Intl.DateTimeFormat(locale(), { timeZone: TIME_ZONE, ...options });

export const dateTime = (iso) => (iso ? fmt({ weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");
// « jeu. 10 déc. · 18:00 » : date courte d'un événement (carte du fil).
export const shortDateTime = (iso) => (iso ? `${fmt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(iso))} · ${fmt({ hour: "2-digit", minute: "2-digit" }).format(new Date(iso))}` : "");
export const time = (iso) => (iso ? fmt({ hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");

// "AAAA-MM-JJ" (jour de calendrier, sans heure) -> Date à midi UTC (même jour partout)
export const ymdDate = (ymd) => {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
export const day = (ymd, options = { day: "numeric", month: "long", year: "numeric" }) =>
  ymd ? new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...options }).format(ymdDate(ymd)) : "";

// Pastille de calendrier d'un événement : { day: "14", month: "déc." }
export function badgeDate(iso) {
  const d = new Date(iso);
  return { day: fmt({ day: "numeric" }).format(d), month: fmt({ month: "short" }).format(d).replace(".", "") };
}

// « il y a 3 heures », « hier », puis la date au-delà d'une semaine (style fil d'actualités).
export function relative(input) {
  if (!input) return "";
  const date = typeof input === "string" && input.length === 10 ? ymdDate(input) : new Date(input);
  const seconds = (date.getTime() - Date.now()) / 1000;
  const abs = Math.abs(seconds);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (typeof input === "string" && input.length === 10) {
    const days = Math.round(seconds / 86400);
    return Math.abs(days) < 7 ? rtf.format(days, "day") : day(input);
  }
  if (abs < 60) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86400) return rtf.format(Math.round(seconds / 86400), "day");
  return fmt({ day: "numeric", month: "long", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).format(date);
}

export function duration(seconds) {
  if (!seconds) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export const number = (n) => new Intl.NumberFormat(locale()).format(n ?? 0);
