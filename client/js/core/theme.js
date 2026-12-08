// Mode clair / sombre (docs/PUBLIC_SITE.md §1). Le thème initial est posé par js/theme-init.js avant l'affichage.
const KEY = "evc.site.theme";
const COLORS = { light: "#2f5da8", dark: "#16213a" };

export const getTheme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLORS[theme]);
}

export function toggleTheme() {
  const next = getTheme() === "dark" ? "light" : "dark";
  localStorage.setItem(KEY, next);
  apply(next);
  return next;
}

// Sans choix mémorisé, le site suit le réglage du téléphone, même s'il change pendant la visite.
export function followSystem(onChange) {
  apply(getTheme());
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (localStorage.getItem(KEY)) return;
    apply(e.matches ? "dark" : "light");
    onChange?.();
  });
}
