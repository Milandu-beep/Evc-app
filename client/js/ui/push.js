import { h, mount } from "./dom.js";
import { icon } from "./icons.js";
import { toast } from "./components.js";
import { toggle } from "./form.js";
import { t } from "../core/i18n.js";
import * as push from "../core/push.js";

// Notifications push (docs/NOTIFICATIONS.md) : invitation sur l'accueil et interrupteur dans « Mon compte ».
async function turnOn() {
  try {
    if (await push.enable()) toast(t("push.enabled"));
    else toast(t("push.deniedHelp"));
  } catch {
    toast(t("push.failed"));
  }
}

// Accueil : « Recevoir les notifications » tant que l'appareil peut s'abonner ; disparaît une fois activé ou « Plus tard ».
export function pushInvite() {
  const host = h("div", { class: "push-host" });
  const render = async () => {
    const state = push.inviteDismissed() ? null : await push.status();
    if (state !== "off") return mount(host);
    mount(host, h("section", { class: "card invite invite--push" },
      h("span", { class: "invite__icon", "aria-hidden": "true" }, icon("bell", { size: 24 })),
      h("div", {}, h("h2", {}, t("push.inviteTitle")), h("p", { class: "muted" }, t("push.inviteText"))),
      h("div", { class: "install__actions" },
        h("button", { type: "button", class: "btn btn--primary", onClick: turnOn }, icon("bell", { size: 18 }), t("push.enable")),
        h("button", { type: "button", class: "btn btn--soft", onClick: push.dismissInvite }, t("pwa.later")))));
  };
  push.onPushChange(() => host.isConnected && render());
  render();
  return host;
}

// « Mon compte » : interrupteur pour cet appareil, avec l'explication quand il ne peut pas être activé.
export function pushSetting() {
  const host = h("div", { class: "push-setting" });
  const render = async () => {
    const state = await push.status();
    const help = { on: "push.onHelp", off: "push.offHelp", denied: "push.deniedHelp", install: "push.installHelp", unavailable: "push.unavailableHelp" }[state];
    const sw = toggle({ name: "push", label: t("push.device"), help: t(help), checked: state === "on", onChange: async (v, el) => {
      el.disabled = true;
      if (v) await turnOn();
      else {
        await push.disable();
        toast(t("push.disabled"));
      }
      el.disabled = false;
    } });
    if (state !== "on" && state !== "off") sw.querySelector("input").disabled = true;
    mount(host, sw);
  };
  push.onPushChange(() => host.isConnected && render());
  render();
  return host;
}
