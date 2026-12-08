// Thème clair / sombre appliqué avant l'affichage (script classique du <head>, sans attendre les modules) : choix mémorisé,
// sinon celui du téléphone. Le bouton de l'en-tête le change ensuite (js/core/theme.js).
(() => {
  const saved = localStorage.getItem("evc.site.theme");
  const theme = saved === "dark" || saved === "light" ? saved : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
})();
