import { h, paragraphs } from "../ui/dom.js";
import { show, setAlternates, redirectToLanguage } from "../ui/layout.js";
import { spinner, errorState, picture, postHeader, shareButton, pageHeader } from "../ui/components.js";
import { isCurrent } from "../core/router.js";
import { t } from "../core/i18n.js";
import * as api from "../core/api.js";

// Actualité complète (texte brut de l'API, mis en paragraphes, jamais interprété comme du HTML).
export async function renderNews({ slug }, query, token) {
  show(t("kinds.news"), spinner());
  let n;
  try {
    ({ data: n } = await api.getBySlug(`/news/${encodeURIComponent(slug)}`));
  } catch (err) {
    if (isCurrent(token)) show(t("kinds.news"), pageHeader(t("kinds.news"), "#/"), errorState(err));
    return;
  }
  if (!isCurrent(token)) return;
  if (redirectToLanguage("/news/", n)) return;
  setAlternates("/news/", n.alternates);
  show(n.title,
    pageHeader(t("kinds.news"), "#/"),
    h("article", { class: "card post post--full" },
      postHeader({ kind: "news", date: n.publishedAt, badge: n.isFeatured ? t("badges.featured") : null }),
      h("h1", { class: "post__title post__title--big" }, n.title),
      n.coverImage ? h("div", { class: "post__media" }, picture(n.coverImage, { alt: n.title, thumb: false, eager: true })) : null,
      h("div", { class: "prose" }, paragraphs(n.content)),
      h("div", { class: "post__actions" }, shareButton(n.title, `/news/${n.slug}`))));
}
