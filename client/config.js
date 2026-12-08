// Configuration du site public : seul fichier à adapter au déploiement (voir docs/PUBLIC_SITE.md).
// apiBaseUrl : adresse de l'API, préfixe /api compris. En local (localhost, 127.0.0.1), l'API de développement ;
// partout ailleurs (Vercel), l'API hébergée sur Railway. social : liens des réseaux (un lien vide n'est pas affiché).
(() => {
  const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  window.EVC_CONFIG = Object.freeze({
    apiBaseUrl: local ? "http://localhost:3000/api" : "https://evc-app-production.up.railway.app/api",
    social: Object.freeze({ facebook: "", youtube: "", tiktok: "" }),
  });
})();
