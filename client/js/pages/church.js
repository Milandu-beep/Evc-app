import { h } from "../ui/dom.js";
import { icon } from "../ui/icons.js";
import { show } from "../ui/layout.js";
import { pageHeader } from "../ui/components.js";
import { t } from "../core/i18n.js";

// Église : présentation, mission, horaires, adresse, contact et réseaux (charte §2, §11, §12). Textes dans les fichiers de langue.
const EMAIL = "eglisevieceleste2018@gmail.com";
const SCHEDULE = [
  { day: "tuesday", hours: "17:30 – 19:30" },
  { day: "friday", hours: "17:30 – 19:30" },
  { day: "sunday", hours: "08:30 – 11:00" },
];

export function renderChurch() {
  const social = Object.entries(window.EVC_CONFIG?.social ?? {}).filter(([, url]) => url);
  show(t("nav.church"),
    pageHeader(t("nav.church")),
    h("section", { class: "card about" },
      h("img", { src: "assets/logo-light.png", alt: t("app.church"), class: "about__logo", width: 220, height: 110 }),
      h("p", { class: "about__slogan" }, t("app.slogan")),
      h("p", {}, t("church.about"))),
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("book", { size: 20 }), t("church.mission")),
      h("p", { class: "mission" }, t("church.missionText"))),
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("clock", { size: 20 }), t("church.schedule")),
      h("ul", { class: "schedule" }, SCHEDULE.map((s) => h("li", {}, h("strong", {}, t(`days.${s.day}`)), h("span", {}, s.hours))))),
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("mapPin", { size: 20 }), t("church.address")),
      h("p", {}, t("church.addressLine")),
      h("p", { class: "muted" }, t("church.landmark"))),
    h("section", { class: "card" },
      h("h2", { class: "card__title" }, icon("mail", { size: 20 }), t("church.contact")),
      h("p", {}, h("a", { href: `mailto:${EMAIL}` }, EMAIL)),
      social.length ? h("ul", { class: "social" }, social.map(([name, url]) => h("li", {}, h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "btn btn--outline" }, icon("link", { size: 18 }), t(`social.${name}`))))) : null));
}
