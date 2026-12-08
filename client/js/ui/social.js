import { h, mount } from "./dom.js";
import { openSheet } from "./sheet.js";
import { icon } from "./icons.js";
import { share, toast } from "./components.js";
import { t } from "../core/i18n.js";
import { relative } from "../core/format.js";
import { navigate, current as currentRoute } from "../core/router.js";
import * as member from "../core/member.js";
import * as social from "../core/social.js";

// Interactions façon Facebook (docs/SOCIAL.md). Sans compte, « J'aime » mène à l'inscription, puis ramène à l'écran d'origine ;
// les commentaires se lisent sans compte.
const here = () => {
  const { path, query } = currentRoute();
  const search = new URLSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
};
export const joinFirst = (back = here()) => navigate(`/join?then=${encodeURIComponent(back)}`);
const signedIn = () => Boolean(member.currentMember()) || member.hasAccount();

// Petit mouvement au toucher (J'aime qui rebondit, Partager qui s'incline…), rejoué à chaque fois.
export function pulse(el, cls = "is-pop") {
  el.classList.remove(cls);
  void el.offsetWidth; // relance l'animation
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

function stats(s, openComments) {
  const parts = [];
  if (s.likes) parts.push(h("span", { class: "social-stats__likes" }, h("span", { class: "social-stats__bubble", "aria-hidden": "true" }, icon("thumbsUp", { size: 12 })), String(s.likes)));
  const right = [];
  if (s.comments) right.push(h("button", { type: "button", class: "social-stats__link", onClick: openComments }, t("social.commentsCount", { count: s.comments })));
  if (s.shares) right.push(h("span", {}, t("social.sharesCount", { count: s.shares })));
  return [parts, h("span", { class: "social-stats__right" }, right)];
}

// Barre façon Facebook sous une publication : compteurs, puis J'aime · Commenter · Partager.
// « Commenter » et le nombre de commentaires ouvrent le panneau des commentaires, sans quitter le fil.
export function socialBar({ type, id, title, path }) {
  const statsRow = h("div", { class: "social-stats", hidden: true });
  const likeLabel = h("span", {}, t("social.like"));
  const likeBtn = h("button", { type: "button", class: "action action--like", "aria-pressed": "false" }, h("span", { class: "action__icon" }, icon("thumbsUp", { size: 20 })), likeLabel);
  likeBtn.addEventListener("click", async () => {
    if (!signedIn()) return joinFirst();
    pulse(likeBtn);
    try {
      await social.toggleLike(type, id);
    } catch (err) {
      toast(err.message);
    }
  });
  const openComments = (e) => {
    pulse(commentBtn, "is-bounce");
    openComments.sheet = commentsSheet({ type, id, title, opener: e?.currentTarget ?? commentBtn, focus: e?.currentTarget === commentBtn });
  };
  const commentBtn = h("button", { type: "button", class: "action action--comment" }, h("span", { class: "action__icon" }, icon("chat", { size: 20 })), h("span", {}, t("social.comment")));
  commentBtn.addEventListener("click", openComments);
  const shareBtn = h("button", { type: "button", class: "action action--share" }, h("span", { class: "action__icon" }, icon("share", { size: 20 })), h("span", {}, t("actions.share")));
  shareBtn.addEventListener("click", async () => {
    pulse(shareBtn, "is-wiggle");
    await share({ title, path });
    social.countShare(type, id);
  });
  const bar = h("div", { class: "reactions", dataset: { target: social.keyOf(type, id) } }, statsRow, h("div", { class: "post__actions" }, likeBtn, commentBtn, shareBtn));
  social.watch(type, id, bar, (s) => {
    statsRow.hidden = !(s.likes || s.comments || s.shares);
    mount(statsRow, stats(s, openComments));
    likeBtn.classList.toggle("is-on", s.liked);
    likeBtn.setAttribute("aria-pressed", String(s.liked));
    likeLabel.textContent = t(s.liked ? "social.liked" : "social.like");
  });
  bar.openComments = openComments;
  return bar;
}

// Commentaires d'une publication dans un panneau qui monte du bas (façon Facebook) : la liste défile,
// la zone de saisie reste en bas. focus : place le curseur dans la zone de saisie (bouton « Commenter »).
export function commentsSheet({ type, id, title = null, opener = null, focus = false }) {
  const sheet = openSheet({ title: t("social.comments"), opener, className: "sheet__panel--comments" });
  const list = h("ol", { class: "comments__list" });
  const more = h("button", { type: "button", class: "btn btn--soft btn--block", hidden: true }, t("social.moreComments"));
  const status = h("div", { class: "comments__empty", hidden: true }, icon("chat", { size: 40 }), h("p", {}, t("social.none")));
  const loading = h("div", { class: "comments__loading" }, h("span", { class: "loader__dot" }));
  let page = 1;

  const item = (c, fresh = false) => {
    const li = h("li", { class: ["comment", fresh && "is-new"] },
      h("span", { class: "comment__avatar", "aria-hidden": "true" }, c.author.initials),
      h("div", { class: "comment__main" },
        h("div", { class: "comment__bubble" },
          h("strong", {}, c.author.name, c.author.churchMember ? h("span", { class: "badge badge--soft comment__badge" }, t("social.churchMember")) : null),
          h("p", {}, c.body)),
        h("div", { class: "comment__meta" }, h("span", {}, relative(c.createdAt)),
          c.mine ? h("button", { type: "button", class: "comment__delete", onClick: async () => {
            try {
              await social.deleteComment(type, id, c.id);
              li.classList.add("is-leaving");
              setTimeout(() => {
                li.remove();
                status.hidden = list.children.length > 0;
              }, 200);
              toast(t("social.deleted"));
            } catch (err) {
              toast(err.message);
            }
          } }, t("social.delete")) : null)));
    return li;
  };

  async function load() {
    more.classList.add("is-loading");
    try {
      const { data, meta } = await social.comments(type, id, page);
      list.append(...data.map((c) => item(c)));
      more.hidden = page >= meta.totalPages;
      status.hidden = list.children.length > 0;
    } catch (err) {
      more.hidden = true;
      status.hidden = false;
      status.querySelector("p").textContent = err.message;
    } finally {
      loading.remove();
      more.classList.remove("is-loading");
    }
  }
  more.addEventListener("click", () => {
    page += 1;
    load();
  });

  let composer;
  if (signedIn()) {
    const input = h("textarea", { name: "body", class: "input comments__input", rows: 1, maxlength: 1000, required: true, placeholder: t("social.placeholder"), "aria-label": t("social.placeholder") });
    const send = h("button", { type: "submit", class: "comments__send", "aria-label": t("social.send"), title: t("social.send") }, icon("send", { size: 20 }), h("span", {}, t("social.send")));
    // La zone grandit avec le texte (jusqu'à 5 lignes), comme dans les messageries.
    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
      send.classList.toggle("is-ready", input.value.trim().length > 0);
    });
    composer = h("form", { class: "comments__form" }, h("span", { class: "comment__avatar comment__avatar--me", "aria-hidden": "true" }, member.currentMember() ? `${member.currentMember().firstName[0] ?? ""}${member.currentMember().lastName[0] ?? ""}`.toUpperCase() : icon("user", { size: 18 })), input, send);
    composer.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = input.value.trim();
      if (!body) {
        toast(t("social.empty"));
        return input.focus();
      }
      if (send.classList.contains("is-loading")) return;
      send.classList.add("is-loading");
      try {
        const li = item(await social.addComment(type, id, body), true);
        list.append(li);
        input.value = "";
        input.style.height = "";
        send.classList.remove("is-ready");
        status.hidden = true;
        li.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } catch (err) {
        toast(err.message);
      } finally {
        send.classList.remove("is-loading");
      }
    });
    if (focus) requestAnimationFrame(() => input.focus());
  } else {
    composer = h("a", { href: "#", class: "btn btn--primary btn--block comments__join", onClick: (e) => {
      e.preventDefault();
      sheet.close();
      joinFirst();
    } }, icon("userPlus", { size: 18 }), t("social.joinToComment"));
  }

  load();
  sheet.body.append(title ? h("p", { class: "comments__about" }, title) : null, loading, list, status, more);
  sheet.footer.append(composer);
  sheet.el.querySelector(".sheet__panel").classList.add("comments");
  return sheet;
}

// Écran de détail : la barre sociale ; ?comments=1 (lien partagé, notification, modération) ouvre les commentaires.
export function socialBlock({ type, id, title, path }) {
  const bar = socialBar({ type, id, title, path });
  if (currentRoute().query.comments) requestAnimationFrame(() => bar.openComments());
  return { bar, section: null };
}
