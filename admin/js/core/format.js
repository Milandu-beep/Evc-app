import { getLang } from "./i18n.js";

// Dates affichées et saisies à l'heure de l'église (charte §11 ; API : APP_TIMEZONE, Kinshasa par défaut).
export const TIME_ZONE = "Africa/Kinshasa";
const locale = () => (getLang() === "en" ? "en-GB" : "fr-FR");

const parts = (date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );

// Écart (ms) entre l'heure de l'église et l'UTC à un instant donné
const offsetAt = (date) => {
  const p = parts(date);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
};

const pad = (n) => String(n).padStart(2, "0");

// ISO -> valeur d'un <input type="datetime-local"> (heure de l'église)
export function toLocalInput(iso) {
  if (!iso) return "";
  const p = parts(new Date(iso));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

// Valeur d'un <input type="datetime-local"> (heure de l'église) -> ISO UTC
export function fromLocalInput(value) {
  if (!value) return null;
  const [d, time] = value.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  return new Date(guess - offsetAt(new Date(guess))).toISOString();
}

export const dateTime = (iso) =>
  iso ? new Intl.DateTimeFormat(locale(), { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "—";

// "AAAA-MM-JJ" (jour de calendrier, sans heure) -> texte
export const day = (ymd, options = { dateStyle: "medium" }) => {
  if (!ymd) return "—";
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...options }).format(new Date(Date.UTC(y, m - 1, d)));
};

export const weekday = (ymd) => day(ymd, { weekday: "short", day: "numeric", month: "short" });

export const number = (n) => new Intl.NumberFormat(locale()).format(n ?? 0);

export function bytes(n) {
  const units = getLang() === "en" ? ["B", "KB", "MB", "GB"] : ["o", "Ko", "Mo", "Go"];
  if (!n) return `0 ${units[0]}`;
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(n / 1024 ** i)} ${units[i]}`;
}

export function duration(seconds) {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export const todayYmd = () => {
  const p = parts(new Date());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};
