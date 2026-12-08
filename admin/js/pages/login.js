import { login, ApiError } from "../api.js";
import { esc } from "../ui.js";

export function renderLogin(root, onSuccess, notice = "") {
  root.innerHTML = `
  <main class="login" style="margin:0;max-width:none;padding:24px">
    <form class="login-card" novalidate>
      <img src="img/logo-light.png" alt="Église Vie Céleste">
      <h1>Administration</h1>
      <p class="sub">Connectez-vous pour continuer</p>
      <div id="login-alert" role="alert">${notice ? `<div class="alert alert-warning">${esc(notice)}</div>` : ""}</div>
      <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="password">Mot de passe</label><input id="password" type="password" autocomplete="current-password" required></div>
      <button class="btn btn-primary" style="width:100%" type="submit">Se connecter</button>
    </form>
  </main>`;
  const form = root.querySelector("form"), btn = form.querySelector("button"), box = root.querySelector("#login-alert");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    box.innerHTML = "";
    const email = form.email.value.trim(), password = form.password.value;
    if (!email || !password) { box.innerHTML = `<div class="alert alert-error">Saisissez votre email et votre mot de passe.</div>`; return; }
    btn.disabled = true; btn.classList.add("loading");
    try {
      onSuccess(await login(email, password));
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 429 ? "Trop de tentatives. Réessayez dans quelques minutes."
        : e instanceof ApiError && e.status === 401 ? "Email ou mot de passe incorrect."
        : e.message;
      box.innerHTML = `<div class="alert alert-error">${esc(msg)}</div>`;
    } finally { btn.disabled = false; btn.classList.remove("loading"); }
  });
  form.email.focus();
}
