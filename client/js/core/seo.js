import * as api from "./api.js";

// Référencement (docs/SEO.md) : la fiche schema.org de l'église (index.html, #ld-church) est complétée avec ce que
// l'administration a réglé dans « Page Église » : adresse, téléphone, email, réseaux sociaux, horaires des cultes.
const DAYS = { MONDAY: "Monday", TUESDAY: "Tuesday", WEDNESDAY: "Wednesday", THURSDAY: "Thursday", FRIDAY: "Friday", SATURDAY: "Saturday", SUNDAY: "Sunday" };

export function churchData(base, c) {
  const sameAs = Object.values(c.social ?? {}).filter(Boolean);
  return {
    ...base,
    name: c.name || base.name,
    ...(c.slogan && { slogan: c.slogan }),
    ...(c.about && { description: c.about.slice(0, 300) }),
    ...(c.phone && { telephone: c.phone }),
    ...(c.email && { email: c.email }),
    ...(c.logo?.url && { logo: c.logo.url }),
    ...(c.address && { address: { ...base.address, streetAddress: c.address } }),
    ...(sameAs.length && { sameAs }),
    ...(c.schedules?.length && {
      openingHoursSpecification: c.schedules.map((s) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAYS[s.dayOfWeek]}`, opens: s.startTime, ...(s.endTime && { closes: s.endTime }) })),
    }),
  };
}

export async function enrichChurch() {
  const el = document.getElementById("ld-church");
  if (!el) return;
  try {
    const { data } = await api.get("/church", { lang: "fr" });
    el.textContent = JSON.stringify(churchData(JSON.parse(el.textContent), data));
  } catch {
    /* hors connexion : la fiche de base reste */
  }
}
