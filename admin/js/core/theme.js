// Mode clair / sombre (docs/ADMIN_FRONTEND.md). Le thème initial est posé par js/theme-init.js avant l'affichage.
const KEY = "evc.admin.theme";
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

// Sans choix mémorisé, l'administration suit le réglage de l'appareil, même s'il change pendant la session.
export function followSystem(onChange) {
  apply(getTheme());
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (localStorage.getItem(KEY)) return;
    apply(e.matches ? "dark" : "light");
    onChange?.();
  });
}
