// Corps des requêtes de création et de modification, déduit des valeurs du formulaire.
// - Création : seules les valeurs renseignées sont envoyées.
// - Modification : seules les valeurs CHANGÉES sont envoyées (le serveur ne voit jamais de champ inchangé, ce qui évite
//   par exemple de remplacer les intervenants d'une prédication sans le vouloir) ; un champ vidé part à null.
// - Traductions : une langue facultative entièrement vidée est supprimée ("en": null) ; une langue nouvelle part en entier.
const isEmpty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || (isEmpty(a) && isEmpty(b));

function compact(obj) {
  return Object.fromEntries(Object.entries(obj ?? {}).filter(([, v]) => !isEmpty(v)));
}

export function buildPayload(values, initial = null, { requiredLanguages = ["fr"] } = {}) {
  const { translations = null, ...scalars } = values;
  const out = {};

  for (const [key, value] of Object.entries(scalars)) {
    if (!initial) {
      if (!isEmpty(value) || value === false) out[key] = value;
    } else if (!same(value, initial[key])) out[key] = isEmpty(value) && !Array.isArray(value) ? null : value;
  }

  if (translations) {
    const tr = {};
    for (const [lang, fields] of Object.entries(translations)) {
      const filled = compact(fields);
      const before = initial?.translations?.[lang] ?? null;
      const existed = before && Object.values(before).some((v) => !isEmpty(v));
      if (!Object.keys(filled).length) {
        if (existed && !requiredLanguages.includes(lang)) tr[lang] = null;
        continue;
      }
      if (!existed) {
        tr[lang] = filled;
        continue;
      }
      const changed = {};
      for (const [name, value] of Object.entries(fields)) {
        if (!same(value, before[name])) changed[name] = isEmpty(value) && !Array.isArray(value) ? null : value;
      }
      if (Object.keys(changed).length) tr[lang] = changed;
    }
    if (Object.keys(tr).length) out.translations = tr;
  }
  return out;
}
