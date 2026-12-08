import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { share, toast } from "./components.js";
import { t } from "../core/i18n.js";
import { relative } from "../core/format.js";
import { navigate, current as currentRoute } from "../core/router.js";
import * as member from "../core/member.js";
import * as social from "../core/social.js";

// Barre façon Facebook sous chaque publication (docs/SOCIAL.md) : compteurs, puis J'aime · Commenter · Partager.
// Sans compte, « J'aime » et « Commenter » mènent à l'inscription, puis ramènent à l'écran d'origine.
const here = () => {
  const { path, query } = currentRoute();
  const search = new URLSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
};
export const joinFirst = (back = here()) => navigate(`/join?then=${encodeURIComponent(back)}`);
const signedIn = () => Boolean(member.currentMember()) || member.hasAccount();

function stats(s, commentsHref) {
  const parts = [];
  if (s.likes) parts.push(h("span", { class: "social-stats__likes" }, h("span", { class: "social-stats__bubble", "aria-hidden": "true" }, icon("thumbsUp", { size: 12 })), String(s.likes)));
  const right = [];
  if (s.comments) right.push(commentsHref ? h("a", { href: commentsHref }, t("social.commentsCount", { count: s.comments })) : h("span", {}, t("social.commentsCount", { count: s.comments })));
  if (s.shares) right.push(h("span", {}, t("social.sharesCount", { count: s.shares })));
  return [parts, h("span", { class: "social-stats__right" }, right)];
}

// type/id : cible ; title/path : partage ; commentsHref : écran de la publication (#comments), null sur la page elle-même.
export function socialBar({ type, id, title, path, commentsHref = null, onComment = null }) {
  const statsRow = h("div", { class: "social-stats", hidden: true });
  const likeLabel = h("span", {}, t("social.like"));
  const likeBtn = h("button", { type: "button", class: "action action--like", "aria-pressed": "false" }, icon("thumbsUp", { size: 18 }), likeLabel);
  likeBtn.addEventListener("click", async () => {
    if (!signedIn()) return joinFirst();
    try {
      await social.toggleLike(type, id);
    } catch (err) {
      toast(err.message);
    }
  });
  const commentBtn = commentsHref
    ? h("a", { href: commentsHref, class: "action" }, icon("chat", { size: 18 }), h("span", {}, t("social.comment")))
    : h("button", { type: "button", class: "action", onClick: () => (signedIn() ? onComment?.() : joinFirst()) }, icon("chat", { size: 18 }), h("span", {}, t("social.comment")));
  const shareBtn = h("button", { type: "button", class: "action", onClick: async () => {
    await share({ title, path });
    social.countShare(type, id);
  } }, icon("share", { size: 18 }), h("span", {}, t("actions.share")));
  const bar = h("div", { class: "reactions", dataset: { target: social.keyOf(type, id) } }, statsRow, h("div", { class: "post__actions" }, likeBtn, commentBtn, shareBtn));
  social.watch(type, id, bar, (s) => {
    statsRow.hidden = !(s.likes || s.comments || s.shares);
    mount(statsRow, stats(s, commentsHref));
    likeBtn.classList.toggle("is-on", s.liked);
    likeBtn.setAttribute("aria-pressed", String(s.liked));
    likeLabel.textContent = t(s.liked ? "social.liked" : "social.like");
  });
  return bar;
}

// Commentaires d'une publication, sous la publication (ancre #comments) : liste, « Voir plus », zone de saisie pour un membre.
export function commentsSection({ type, id }) {
  const list = h("ol", { class: "comments__list" });
  const more = h("button", { type: "button", class: "btn btn--soft btn--block", hidden: true }, t("social.moreComments"));
  const status = h("p", { class: "muted comments__empty", hidden: true }, t("social.none"));
  let page = 1;

  const item = (c) => {
    const li = h("li", { class: "comment" },
      h("span", { class: "comment__avatar", "aria-hidden": "true" }, c.author.initials),
      h("div", { class: "comment__main" },
        h("div", { class: "comment__bubble" },
          h("strong", {}, c.author.name, c.author.churchMember ? h("span", { class: "badge badge--soft comment__badge" }, t("social.churchMember")) : null),
          h("p", {}, c.body)),
        h("div", { class: "comment__meta" }, h("span", {}, relative(c.createdAt)),
          c.mine ? h("button", { type: "button", class: "comment__delete", onClick: async () => {
            try {
              await social.deleteComment(type, id, c.id);
              li.remove();
              status.hidden = list.children.length > 0;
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
      list.append(...data.map(item));
      more.hidden = page >= meta.totalPages;
      status.hidden = list.children.length > 0;
    } catch (err) {
      more.hidden = true;
      status.hidden = false;
      status.textContent = err.message;
    } finally {
      more.classList.remove("is-loading");
    }
  }
  more.addEventListener("click", () => {
    page += 1;
    load();
  });

  let composer;
  if (signedIn()) {
    const input = h("textarea", { name: "body", class: "input comments__input", rows: 2, maxlength: 1000, required: true, placeholder: t("social.placeholder"), "aria-label": t("social.placeholder") });
    const send = h("button", { type: "submit", class: "btn btn--primary" }, t("social.send"));
    composer = h("form", { class: "comments__form" }, input, send);
    composer.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = input.value.trim();
      if (!body || send.classList.contains("is-loading")) return;
      send.classList.add("is-loading");
      try {
        list.append(item(await social.addComment(type, id, body)));
        input.value = "";
        status.hidden = true;
      } catch (err) {
        toast(err.message);
      } finally {
        send.classList.remove("is-loading");
      }
    });
  } else {
    composer = h("p", { class: "comments__join" }, h("a", { href: "#", onClick: (e) => {
      e.preventDefault();
      joinFirst();
    } }, t("social.joinToComment")));
  }

  load();
  return h("section", { class: "card comments", id: "comments", "aria-labelledby": "comments-title" },
    h("h2", { class: "card__title", id: "comments-title" }, icon("chat", { size: 20 }), t("social.comments")),
    list, status, more, composer);
}

// Écran de détail : la barre sociale (Commenter place le curseur dans la zone de saisie) et les commentaires dessous.
export function socialBlock({ type, id, title, path }) {
  const section = commentsSection({ type, id });
  const bar = socialBar({ type, id, title, path, onComment: () => section.querySelector("textarea")?.focus() });
  if (currentRoute().query.comments) requestAnimationFrame(() => section.scrollIntoView({ block: "start" }));
  return { bar, section };
}
