// Configuration de l'interface d'administration : seul fichier à adapter au déploiement (voir docs/ADMIN_FRONTEND.md).
// apiBaseUrl : adresse de l'API, préfixe /api compris. En local (localhost, 127.0.0.1), l'API de développement ;
// partout ailleurs (Vercel), l'API hébergée sur Railway. siteUrl : adresse du site public.
(() => {
  const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  window.EVC_CONFIG = Object.freeze({
    apiBaseUrl: local ? "http://localhost:3000/api" : "https://evc-app-production.up.railway.app/api",
    siteUrl: local ? "http://localhost:5600" : "https://eglisevieceleste.vercel.app", // site public (lien « Voir sur le site »)
  });
})();
