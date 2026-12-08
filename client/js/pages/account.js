import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show } from "../ui/layout.js";
import { spinner, toast, pageHeader } from "../ui/components.js";
import { field, toggle, onSubmit, showErrors } from "../ui/form.js";
import { navigate, isCurrent } from "../core/router.js";
import { t, getLang } from "../core/i18n.js";
import * as member from "../core/member.js";
import { pushSetting } from "../ui/push.js";

// Comptes des membres (docs/MEMBERS.md) : #/join (inscription), #/login (connexion), #/me (mon compte).
// ?then=/church : écran à rouvrir après l'inscription ou la connexion (chemin interne seulement).
const nextPath = (query) => (/^\/(?!\/)[\w\-/?=&.%]*$/.test(query.then ?? "") ? query.then : "/");
const withThen = (path, query) => (query.then ? `${path}?then=${encodeURIComponent(query.then)}` : path);

const brandHead = (title, lead) => h("div", { class: "auth__head" },
  h("img", { src: "assets/icon-96.png", alt: "", width: 64, height: 64, class: "auth__logo" }),
  h("h1", {}, title), h("p", { class: "muted" }, lead));

export async function renderJoin(params, query) {
  if (await member.loadMember()) return navigate(nextPath(query), { replace: true });
  const kind = query.type === "member" ? "member" : "community";
  const choice = (value, title, text) => h("label", { class: "choice" },
    h("input", { type: "radio", name: "kind", value, checked: value === kind, class: "choice__input" }),
    h("span", { class: "choice__box" }, icon(value === "member" ? "church" : "users", { size: 22 }),
      h("span", {}, h("strong", {}, title), h("small", {}, text))));
  const form = h("form", { class: "card auth", novalidate: true },
    brandHead(t("member.joinTitle"), t("member.joinLead")),
    h("fieldset", { class: "choices" }, h("legend", { class: "field__label" }, t("member.choice")),
      choice("community", t("member.communityTitle"), t("member.communityText")),
      choice("member", t("member.memberTitle"), t("member.memberText"))),
    h("div", { class: "auth__row" },
      field({ name: "firstName", label: t("member.firstName"), autocomplete: "given-name", required: true, maxlength: 80 }),
      field({ name: "lastName", label: t("member.lastName"), autocomplete: "family-name", required: true, maxlength: 80 })),
    field({ name: "email", label: t("member.email"), type: "email", autocomplete: "email", required: true, inputmode: "email" }),
    field({ name: "phone", label: t("member.phone"), type: "tel", autocomplete: "tel", inputmode: "tel" }),
    field({ name: "password", label: t("member.password"), type: "password", autocomplete: "new-password", required: true, minlength: 10, hint: t("member.passwordHint") }),
    toggle({ name: "newsOptIn", label: t("member.newsOptIn"), checked: true }),
    h("button", { type: "submit", class: "btn btn--primary btn--block" }, icon("userPlus", { size: 18 }), t("member.create")),
    h("p", { class: "auth__switch" }, t("member.haveAccount"), " ", h("a", { href: `#${withThen("/login", query)}` }, t("member.signIn"))));
  onSubmit(form, async (v) => {
    const profile = await member.register({
      firstName: v.firstName, lastName: v.lastName, email: v.email, password: v.password, phone: v.phone || null,
      language: getLang(), requestMembership: v.kind === "member", newsOptIn: v.newsOptIn === "on",
    });
    toast(t("member.welcome", { name: profile.firstName }));
    navigate(nextPath(query), { replace: true });
  });
  show(t("member.joinTitle"), form);
}

export async function renderLogin(params, query) {
  if (await member.loadMember()) return navigate(nextPath(query), { replace: true });
  const form = h("form", { class: "card auth", novalidate: true },
    brandHead(t("member.loginTitle"), t("member.loginLead")),
    field({ name: "email", label: t("member.email"), type: "email", autocomplete: "email", required: true, inputmode: "email" }),
    field({ name: "password", label: t("member.password"), type: "password", autocomplete: "current-password", required: true }),
    h("button", { type: "submit", class: "btn btn--primary btn--block" }, t("member.signIn")),
    h("p", { class: "auth__switch" }, t("member.noAccount"), " ", h("a", { href: `#${withThen("/join", query)}` }, t("member.join"))));
  onSubmit(form, async (v) => {
    const profile = await member.login(v.email.trim().toLowerCase(), v.password);
    toast(t("member.welcomeBack", { name: profile.firstName }));
    navigate(nextPath(query), { replace: true });
  });
  show(t("member.loginTitle"), form);
}

export const initials = (m) => `${m.firstName?.[0] ?? ""}${m.lastName?.[0] ?? ""}`.toUpperCase();

function membershipBlock(m, rerender) {
  const act = async (requestMembership, btn) => {
    btn.classList.add("is-loading");
    try {
      await member.updateMe({ requestMembership });
      rerender();
    } catch (err) {
      toast(err.message);
      btn.classList.remove("is-loading");
    }
  };
  const text = { NONE: "member.noneText", REQUESTED: "member.requestedText", MEMBER: "member.memberStatusText" }[m.membership];
  const button = m.membership === "MEMBER" ? null : h("button", {
    type: "button", class: ["btn", m.membership === "NONE" ? "btn--primary" : "btn--soft"],
    onClick: (e) => act(m.membership === "NONE", e.currentTarget),
  }, m.membership === "NONE" ? t("member.requestMembership") : t("member.cancelRequest"));
  return h("div", { class: "membership" }, h("p", {}, t(text)), button);
}

export async function renderMe(params, query, token) {
  show(t("member.account"), spinner());
  const m = await member.loadMember();
  if (!isCurrent(token)) return;
  if (!m) return navigate("/login?then=/me", { replace: true });
  const rerender = () => renderMe(params, query, token);

  const prefs = h("section", { class: "card" }, h("h2", { class: "card__title" }, icon("church", { size: 20 }), t("member.myChurch")),
    membershipBlock(m, rerender),
    toggle({ name: "followsChurch", label: t("member.followChurch"), help: t("member.followHelp"), checked: m.followsChurch, onChange: (v, el) => savePref({ followsChurch: v }, el) }),
    toggle({ name: "newsOptIn", label: t("member.newsOptIn"), help: t("member.newsHelp"), checked: m.newsOptIn, onChange: (v, el) => savePref({ newsOptIn: v }, el) }),
    pushSetting());

  const info = onSubmit(h("form", { class: "card", novalidate: true }, h("h2", { class: "card__title" }, icon("user", { size: 20 }), t("member.info")),
    h("div", { class: "auth__row" },
      field({ name: "firstName", label: t("member.firstName"), value: m.firstName, autocomplete: "given-name", required: true, maxlength: 80 }),
      field({ name: "lastName", label: t("member.lastName"), value: m.lastName, autocomplete: "family-name", required: true, maxlength: 80 })),
    field({ name: "phone", label: t("member.phone"), type: "tel", value: m.phone ?? "", autocomplete: "tel", inputmode: "tel" }),
    h("button", { type: "submit", class: "btn btn--primary" }, t("member.save"))), async (v) => {
    await member.updateMe({ firstName: v.firstName, lastName: v.lastName, phone: v.phone || null });
    toast(t("member.saved"));
  });

  const password = onSubmit(h("form", { class: "card", novalidate: true }, h("h2", { class: "card__title" }, icon("lock", { size: 20 }), t("member.security")),
    field({ name: "currentPassword", label: t("member.currentPassword"), type: "password", autocomplete: "current-password", required: true }),
    field({ name: "newPassword", label: t("member.newPassword"), type: "password", autocomplete: "new-password", required: true, minlength: 10, hint: t("member.passwordHint") }),
    h("button", { type: "submit", class: "btn btn--soft" }, t("member.changePassword"))), async (v) => {
    await member.changePassword(v.currentPassword, v.newPassword);
    password.reset();
    toast(t("member.passwordChanged"));
  });

  const remove = onSubmit(h("form", { class: "card danger", novalidate: true },
    h("details", {}, h("summary", {}, t("member.danger")),
      h("p", { class: "muted" }, t("member.dangerText")),
      field({ name: "password", label: t("member.password"), type: "password", autocomplete: "current-password", required: true }),
      h("button", { type: "submit", class: "btn btn--danger" }, t("member.confirmDelete")))), async (v) => {
    await member.deleteAccount(v.password);
    toast(t("member.deleted"));
    navigate("/", { replace: true });
  });

  show(t("member.account"),
    pageHeader(t("member.account")),
    h("section", { class: "card me" },
      h("span", { class: "me__avatar", "aria-hidden": "true" }, initials(m)),
      h("div", { class: "me__names" }, h("h2", {}, `${m.firstName} ${m.lastName}`), h("p", { class: "muted" }, m.email),
        h("span", { class: ["badge", m.membership === "MEMBER" ? "badge--accent" : "badge--soft"] }, t(`member.status.${m.membership}`)))),
    prefs, info, password,
    h("button", { type: "button", class: "btn btn--outline btn--block", onClick: async () => {
      await member.logout();
      toast(t("member.signedOut"));
      navigate("/", { replace: true });
    } }, icon("logout", { size: 18 }), t("member.signOut")),
    remove);

  async function savePref(patch, input) {
    input.disabled = true;
    try {
      await member.updateMe(patch);
    } catch (err) {
      input.checked = !input.checked;
      showErrors(prefs, err);
    } finally {
      input.disabled = false;
    }
  }
}
