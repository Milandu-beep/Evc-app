import { api } from "../api.js";
import { esc, fmtDateTime, fmtDate, fmtNumber, fmtBytes } from "../ui.js";
import { ALERTS, MODULES, ACTIONS, ENTITIES } from "../i18n.js";

export const title = "Tableau de bord";

const kpi = (label, value, sub = "") =>
  `<div class="card kpi-card"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="delta">${esc(sub)}</div></div>`;

function alertsHtml(alerts) {
  if (!alerts.length) return `<div class="alert alert-success">Rien à signaler : tout est en ordre.</div>`;
  const cls = { critical: "alert-error", warning: "alert-warning", info: "alert-info" };
  return alerts.map((a) => {
    const text = (ALERTS[a.code] || (() => a.code))(a);
    const dates = a.data?.dates?.length ? ` (${a.data.dates.map(fmtDate).join(", ")})` : "";
    return `<div class="alert ${cls[a.severity] || "alert-info"}">${esc(text + dates)}</div>`;
  }).join("");
}

function listHtml(items, render, empty) {
  if (!items?.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<ul class="list">${items.map(render).join("")}</ul>`;
}

export async function render(root, ctx) {
  root.innerHTML = `<div class="page-head"><h1>Tableau de bord</h1></div>
    <div class="grid kpi">${'<div class="card"><div class="skeleton"></div></div>'.repeat(4)}</div>`;

  const [dash, activity] = await Promise.all([
    api.get("/admin/dashboard", { lang: "fr", days: 7 }),
    api.get("/admin/dashboard/activity", { limit: 8 }),
  ]);
  const s = dash.summary, ag = dash.agenda;
  const published = (m) => fmtNumber(m.byState?.PUBLISHED ?? 0);

  const cards = [
    kpi("Événements publiés", published(s.events), `${fmtNumber(s.events.publishedRecently)} sur 30 jours`),
    kpi("Actualités publiées", published(s.news), `${fmtNumber(s.news.publishedRecently)} sur 30 jours`),
    kpi("Prédications publiées", published(s.sermons), `${fmtNumber(s.sermons.stats.views)} vues`),
    kpi("Messages du jour publiés", published(s.dailyMessages)),
    kpi("Albums publiés", fmtNumber(s.gallery.albums.byState?.PUBLISHED ?? 0), `${fmtNumber(s.gallery.items.photos)} photos · ${fmtNumber(s.gallery.items.videos)} vidéos`),
    kpi("Notifications envoyées", fmtNumber(s.notifications.byStatus?.SENT ?? 0), `${fmtNumber(s.notifications.sentRecently)} sur 30 jours`),
    kpi("Stockage", fmtBytes(s.storage.bytes), `${fmtNumber(s.storage.files)} fichiers`),
  ];
  if (s.admins) cards.push(kpi("Administrateurs actifs", fmtNumber(s.admins.active), `sur ${fmtNumber(s.admins.total)}`));

  root.innerHTML = `
    <div class="page-head"><h1>Tableau de bord</h1><span class="crumbs">Mis à jour ${esc(fmtDateTime(dash.generatedAt))}</span></div>
    <section aria-label="Alertes">${alertsHtml(dash.alerts)}</section>
    <section class="grid kpi" aria-label="Indicateurs">${cards.join("")}</section>
    <div class="grid two">
      <section class="card"><h2>Agenda · ${esc(ag.days)} prochains jours</h2>
        ${listHtml(ag.events, (e) => `<li><span>${esc(e.title)}<br><span class="meta">${esc(e.location || "")}</span></span><span class="meta">${esc(fmtDateTime(e.startsAt))}</span></li>`, "Aucun événement à venir.")}
      </section>
      <section class="card"><h2>Publications programmées</h2>
        ${listHtml(ag.publications, (p) => `<li><span>${esc(p.title)}<br><span class="meta">${esc(MODULES[p.module] || p.module)}</span></span><span class="meta">${esc(fmtDateTime(p.publishAt))}</span></li>`, "Aucune publication programmée.")}
      </section>
      <section class="card"><h2>Messages du jour</h2>
        ${listHtml(ag.dailyMessages, (d) => `<li><span>${esc(fmtDate(d.date))}</span><span class="badge ${d.covered ? "ok" : "bad"}">${d.covered ? "Couvert" : "Manquant"}</span></li>`, "—")}
      </section>
      <section class="card"><h2>Activité récente</h2>
        ${listHtml(activity.items || activity, (a) => {
          const who = a.admin ? `${a.admin.firstName} ${a.admin.lastName}` : "Automatique";
          return `<li><span>${esc(who)} ${esc(ACTIONS[a.action] || a.action)} ${esc(ENTITIES[a.entity] || a.entity)}</span><span class="meta">${esc(fmtDateTime(a.createdAt))}</span></li>`;
        }, "Aucune activité.")}
      </section>
    </div>`;
}
