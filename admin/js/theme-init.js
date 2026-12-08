// Thème clair / sombre appliqué avant l'affichage (script classique du <head>, sans attendre les modules) : choix mémorisé,
// sinon celui de l'appareil. Le bouton de la barre du haut le change ensuite (js/core/theme.js).
(() => {
  const saved = localStorage.getItem("evc.admin.theme");
  const theme = saved === "dark" || saved === "light" ? saved : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
})();
