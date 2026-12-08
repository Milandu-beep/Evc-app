import { route, setNotFound, onRoute, start, resolve, navigate } from "./core/router.js";
import { onLangChange } from "./core/i18n.js";
import { followSystem } from "./core/theme.js";
import { registerServiceWorker } from "./core/pwa.js";
import { t } from "./core/i18n.js";
import { h } from "./ui/dom.js";
import { show, reset, setAlternates, takeAlternate } from "./ui/layout.js";
import { renderHome } from "./pages/home.js";
import { renderNews } from "./pages/news.js";
import { renderEvents, renderEvent } from "./pages/events.js";
import { renderSermons, renderSermon } from "./pages/sermons.js";
import { renderAlbums, renderAlbum } from "./pages/gallery.js";
import { renderMessages, renderMessage } from "./pages/messages.js";
import { renderChurch } from "./pages/church.js";
import { renderJoin, renderLogin, renderMe } from "./pages/account.js";
import { renderNotifications } from "./pages/notifications.js";
import { startNotifications } from "./core/notifications.js";
import { loadMember } from "./core/member.js";
import { enrichChurch } from "./core/seo.js";

// Site public EVC (docs/PUBLIC_SITE.md). Routes par fragment : aucune configuration côté hébergeur.
route("/", renderHome);
route("/news/:slug", renderNews);
route("/events", renderEvents);
route("/events/:slug", renderEvent);
route("/sermons", renderSermons);
route("/sermons/:slug", renderSermon);
route("/gallery", renderAlbums);
route("/gallery/:slug", renderAlbum);
route("/messages", renderMessages);
route("/messages/:date", renderMessage);
route("/church", renderChurch);
route("/join", renderJoin);
route("/login", renderLogin);
route("/me", renderMe);
route("/notifications", renderNotifications);
setNotFound(() => show(t("errors.notFound"), h("div", { class: "card state" }, h("p", {}, t("errors.notFound")), h("a", { href: "#/", class: "btn btn--primary" }, t("nav.home")))));

// Nouvel écran : on remonte en haut et on oublie les slugs de l'écran précédent.
onRoute(() => {
  setAlternates(null, null);
  window.scrollTo(0, 0);
});

// Changement de langue : même contenu dans l'autre langue quand il existe, sinon l'écran courant redessiné.
onLangChange((lang) => {
  reset();
  const target = takeAlternate(lang);
  if (target) navigate(target, { replace: true });
  else resolve();
});

followSystem();
registerServiceWorker();
loadMember(); // session du membre reprise en arrière-plan (avatar du bandeau)
startNotifications(); // cloche : notifications envoyées par l'église, non vues
enrichChurch(); // fiche schema.org de l'église complétée (référencement)
start();
