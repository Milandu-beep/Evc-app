import { h, uid } from "./dom.js";
import { icon } from "./icons.js";
import { toast } from "./toast.js";
import { t, LANGUAGES } from "../core/i18n.js";
import { fromLocalInput, toLocalInput, bytes } from "../core/format.js";
import * as api from "../core/api.js";

// Champs de formulaire (UI_SYSTEM « Champs ») : libellé au-dessus, aide discrète, erreur sous le champ.
// Chaque champ expose { name, el, get(), set(value), setError(message), focus() }.
// Définition : { name, type, label (clé i18n), help, required, max, min, options, nullable, folder, accept, rows }.

const label = (def) => (def.label ? t(def.label) : def.name);

function shell(def, control, id, extra = null) {
  const error = h("p", { class: "field__error", id: `${id}-error`, hidden: true });
  const help = def.help ? h("p", { class: "field__help", id: `${id}-help` }, t(def.help)) : null;
  const wrapper = h(
    "div",
    { class: ["field", `field--${def.type ?? "text"}`, def.wide && "field--wide"], dataset: { field: def.path ?? def.name } },
    def.type === "checkbox" ? null : h("label", { class: "field__label", for: id }, label(def), def.required ? h("span", { class: "field__required", "aria-hidden": "true" }, " *") : null),
    control,
    extra,
    help,
    error,
  );
  const describedBy = [help && `${id}-help`, `${id}-error`].filter(Boolean).join(" ");
  const focusable = control.matches?.("input, select, textarea") ? control : control.querySelector?.("input, select, textarea, button");
  focusable?.setAttribute("aria-describedby", describedBy);
  return {
    wrapper,
    setError(message) {
      error.hidden = !message;
      error.textContent = message ?? "";
      wrapper.classList.toggle("field--invalid", Boolean(message));
      focusable?.setAttribute("aria-invalid", message ? "true" : "false");
    },
    focus: () => focusable?.focus(),
  };
}

// Mot de passe : bouton « œil » pour afficher ou masquer ce qui est tapé.
function reveal(input) {
  const button = h("button", { type: "button", class: "reveal__btn", "aria-label": t("form.showPassword"), "aria-pressed": "false" }, icon("eye", { size: 18 }));
  button.addEventListener("click", () => {
    const shown = input.type === "password";
    input.type = shown ? "text" : "password";
    button.setAttribute("aria-pressed", String(shown));
    button.setAttribute("aria-label", t(shown ? "form.hidePassword" : "form.showPassword"));
    button.replaceChildren(icon(shown ? "eyeOff" : "eye", { size: 18 }));
    input.focus();
  });
  return h("div", { class: "reveal" }, input, button);
}

const optionsOf = (def) => (typeof def.options === "function" ? def.options() : def.options ?? []);
const optionLabel = (option) => (option.labelKey ? t(option.labelKey) : option.label ?? String(option.value));

// ---------------------------------------------------------------------------
// Champs simples
// ---------------------------------------------------------------------------
function inputField(def) {
  const id = uid();
  const types = { text: "text", email: "email", password: "password", url: "url", number: "number", date: "date", datetime: "datetime-local", color: "color", search: "search", tel: "tel" };
  const input = h("input", {
    id,
    name: def.path ?? def.name,
    type: types[def.type] ?? "text",
    class: "input",
    required: def.required,
    maxlength: def.max && def.type !== "number" ? def.max : null,
    minlength: def.minLength ?? null,
    min: def.type === "number" ? def.min : null,
    max: def.type === "number" ? def.max : null,
    step: def.step ?? null,
    placeholder: def.placeholder ? t(def.placeholder) : null,
    autocomplete: def.autocomplete ?? (def.type === "password" ? "current-password" : "off"),
    readOnly: def.readOnly,
  });
  const s = shell(def, def.type === "password" ? reveal(input) : input, id);
  // Une couleur n'a pas de valeur « vide » dans le navigateur : on ne l'envoie que si elle a été choisie.
  let colorSet = false;
  if (def.type === "color") input.addEventListener("input", () => (colorSet = true));
  return {
    name: def.name,
    el: s.wrapper,
    get() {
      if (def.type === "color") return colorSet ? input.value : null;
      const v = input.value.trim();
      if (def.type === "number") return v === "" ? null : Number(v);
      if (def.type === "datetime") return fromLocalInput(v);
      if (def.type === "password") return input.value;
      return v === "" ? null : v;
    },
    set(value) {
      if (def.type === "datetime") input.value = toLocalInput(value);
      else if (def.type === "date") input.value = value ? String(value).slice(0, 10) : "";
      else if (def.type === "color") {
        colorSet = Boolean(value);
        input.value = value ?? "#2f5da8";
      } else input.value = value ?? "";
    },
    setError: s.setError,
    focus: s.focus,
    input,
  };
}

function textareaField(def) {
  const id = uid();
  const area = h("textarea", { id, name: def.path ?? def.name, class: "input textarea", rows: def.rows ?? 4, maxlength: def.max ?? null, required: def.required });
  const counter = def.max ? h("span", { class: "field__counter", "aria-hidden": "true" }) : null;
  const update = () => counter && (counter.textContent = `${area.value.length} / ${def.max}`);
  area.addEventListener("input", update);
  const s = shell(def, area, id, counter);
  const lines = def.type === "lines";
  return {
    name: def.name,
    el: s.wrapper,
    get() {
      if (lines) return area.value.split("\n").map((l) => l.trim()).filter(Boolean);
      const v = area.value.trim();
      return v === "" ? null : area.value.replace(/\s+$/, "");
    },
    set(value) {
      area.value = lines ? (value ?? []).join("\n") : value ?? "";
      update();
    },
    setError: s.setError,
    focus: s.focus,
  };
}

function selectField(def) {
  const id = uid();
  const select = h("select", { id, name: def.path ?? def.name, class: "input select", required: def.required });
  let wanted = ""; // valeur demandée, conservée tant que les options chargées depuis l'API ne sont pas arrivées
  const fill = (options) => {
    select.replaceChildren(
      def.required && def.noEmpty ? null : h("option", { value: "" }, def.emptyLabel ? t(def.emptyLabel) : "—"),
      ...options.map((o) => h("option", { value: o.value }, optionLabel(o))),
    );
    select.value = wanted;
  };
  fill(optionsOf(def));
  // Options chargées depuis l'API (ex. séries, personnes, événements)
  if (typeof def.load === "function") def.load().then(fill).catch(() => {});
  select.addEventListener("change", () => (wanted = select.value));
  const s = shell(def, select, id);
  return {
    name: def.name,
    el: s.wrapper,
    // « wanted » et non select.value : avant l'arrivée des options, la valeur relue doit rester celle de la fiche.
    get: () => (wanted === "" ? null : wanted),
    set(value) {
      wanted = value ?? "";
      select.value = wanted;
    },
    setError: s.setError,
    focus: s.focus,
    input: select,
  };
}

function checkboxField(def) {
  const id = uid();
  const input = h("input", { id, type: "checkbox", class: "switch__input", name: def.path ?? def.name });
  const control = h("label", { class: "switch", for: id }, input, h("span", { class: "switch__track", "aria-hidden": "true" }), h("span", { class: "switch__label" }, label(def)));
  const s = shell(def, control, id);
  return { name: def.name, el: s.wrapper, get: () => input.checked, set: (v) => (input.checked = Boolean(v)), setError: s.setError, focus: s.focus, input };
}

// Plusieurs cases (catégories, permissions)
function checksField(def) {
  const id = uid();
  const boxes = optionsOf(def).map((o) => {
    const boxId = uid();
    const input = h("input", { id: boxId, type: "checkbox", value: o.value, class: "check__input" });
    return { input, el: h("label", { class: "check", for: boxId }, input, h("span", {}, optionLabel(o))) };
  });
  const group = h("div", { class: "checks", role: "group", id, "aria-label": label(def) }, boxes.map((b) => b.el));
  const s = shell(def, group, id);
  return {
    name: def.name,
    el: s.wrapper,
    get: () => boxes.filter((b) => b.input.checked).map((b) => b.input.value),
    set: (values) => boxes.forEach((b) => (b.input.checked = (values ?? []).includes(b.input.value))),
    setError: s.setError,
    focus: s.focus,
    setDisabled: (disabled) => boxes.forEach((b) => (b.input.disabled = disabled)),
  };
}

// Tags : saisie séparée par des virgules ; normalisés par l'API.
function tagsField(def) {
  const f = inputField({ ...def, type: "text", placeholder: def.placeholder ?? "form.tagsPlaceholder" });
  return {
    ...f,
    get: () => (f.input.value.split(",").map((s) => s.trim()).filter(Boolean)),
    set: (value) => (f.input.value = (value ?? []).join(", ")),
  };
}

// ---------------------------------------------------------------------------
// Fichier (StorageService) : envoi immédiat, la valeur du champ est l'identifiant du fichier.
// ---------------------------------------------------------------------------
const ACCEPT = { image: "image/jpeg,image/png,image/webp", audio: "audio/mpeg,.mp3", video: "video/mp4,video/webm", pdf: "application/pdf" };

export async function uploadFile(file, folder) {
  const form = new FormData();
  form.append("folder", folder);
  form.append("file", file);
  return api.upload("/storage/upload", form);
}

function uploadField(def) {
  const id = uid();
  const kind = def.kind ?? "image";
  let value = null;
  const input = h("input", { id, type: "file", class: "visually-hidden", accept: ACCEPT[kind] });
  const preview = h("div", { class: "upload__preview" });
  const status = h("span", { class: "upload__status", "aria-live": "polite" });
  const removeBtn = h("button", { type: "button", class: "btn btn--ghost btn--small", onClick: () => render(null) }, icon("trash", { size: 16 }), t("form.remove"));
  const pick = h("label", { class: "btn btn--outline btn--small", for: id }, icon("upload", { size: 16 }), t("form.choose"));

  function render(file) {
    value = file;
    preview.replaceChildren();
    removeBtn.hidden = !file || def.required;
    if (!file) {
      preview.append(h("div", { class: "upload__empty" }, icon(kind === "image" ? "image" : kind === "audio" ? "music" : kind === "video" ? "video" : "file", { size: 28 }), h("span", {}, t("form.noFile"))));
      return;
    }
    if (kind === "image" && (file.thumbnailUrl || file.url)) preview.append(h("img", { src: file.thumbnailUrl ?? file.url, alt: t("form.preview"), class: "upload__image", loading: "lazy" }));
    else preview.append(h("div", { class: "upload__file" }, icon(kind === "audio" ? "music" : kind === "video" ? "video" : "file"), h("span", {}, file.originalFilename ?? t("form.fileReady")), file.bytes ? h("small", {}, bytes(file.bytes)) : null));
  }

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    status.textContent = t("form.uploading");
    wrapper.classList.add("is-busy");
    s.setError(null);
    try {
      render(await uploadFile(file, def.folder));
      status.textContent = t("form.uploaded");
    } catch (err) {
      status.textContent = "";
      s.setError(err.message);
    } finally {
      wrapper.classList.remove("is-busy");
    }
  });

  const control = h("div", { class: "upload" }, preview, h("div", { class: "upload__actions" }, pick, removeBtn, status), input);
  const s = shell(def, control, id);
  const wrapper = s.wrapper;
  render(null);
  return { name: def.name, el: wrapper, get: () => value?.id ?? null, set: (file) => render(file ?? null), setError: s.setError, focus: () => pick.focus() };
}

const FACTORIES = {
  textarea: textareaField, lines: textareaField, select: selectField, checkbox: checkboxField, checks: checksField,
  tags: tagsField, upload: uploadField,
};

export const field = (def) => (FACTORIES[def.type] ?? inputField)(def);

// ---------------------------------------------------------------------------
// Formulaire : sections de champs + traductions par langue (onglets FR / EN)
// ---------------------------------------------------------------------------
// Icône d'en-tête de chaque panneau (mise en page « panels »), d'après le titre de la section.
const SECTION_ICONS = {
  "sections.general": "edit", "sections.schedule": "calendar", "sections.media": "image", "sections.options": "star", "sections.sharing": "bell",
  "sections.profile": "user", "sections.message": "send", "sections.sending": "bell", "fields.permissions": "shield",
  "fields.profilePhoto": "image",
};

// En-tête de panneau : pastille d'icône, titre, description facultative.
export const panelHead = (title, iconName, description, tag = "legend") => h(tag, { class: "panel__head" },
  h("span", { class: "panel__icon", "aria-hidden": "true" }, icon(iconName ?? "file", { size: 18 })),
  h("span", { class: "panel__titles" }, h("span", { class: "panel__title" }, t(title)), description ? h("span", { class: "panel__desc" }, t(description)) : null));

// layout : "stack" (sections empilées dans une seule carte) ou "panels" (chaque section est une carte à part, avec en-tête).
export function createForm({ sections = [], translations = null, layout = "stack" } = {}) {
  const panels = layout === "panels";
  const id = uid("form");
  const fields = new Map(); // chemin -> champ
  const general = h("div", { class: "form__errors", role: "alert", hidden: true });

  const grid = (section) => h("div", { class: "form__grid" }, section.fields.map((def) => {
    const f = field({ ...def, path: def.name });
    fields.set(def.name, f);
    return f.el;
  }));
  // Section « collapsed » : options secondaires repliées (formulaire plus léger), dépliées d'un toucher ou en cas d'erreur.
  const sectionEls = sections.map((section) => (section.collapsed
    ? h("details", { class: ["form__section form__section--more", section.class, panels && "panel"] },
      h("summary", { class: "panel__summary" }, panelHead(section.title ?? "sections.more", section.icon ?? SECTION_ICONS[section.title] ?? "sliders", section.description ?? "form.moreHelp", "span"), icon("chevronDown", { size: 18 })),
      grid(section))
    : h("fieldset", { class: ["form__section", section.class, panels && "panel"] },
      section.title ? (panels ? panelHead(section.title, section.icon ?? SECTION_ICONS[section.title], section.description) : h("legend", { class: "form__legend" }, t(section.title))) : null,
      grid(section))));

  let translationEl = null;
  if (translations) {
    const tabs = h("div", { class: "tabs", role: "tablist", "aria-label": t("form.languages") });
    const langPanels = [];
    LANGUAGES.forEach((lang, index) => {
      const tabId = uid("tab");
      const panelId = uid("panel");
      const tab = h("button", { type: "button", role: "tab", id: tabId, class: "tabs__tab", "aria-controls": panelId, "aria-selected": index === 0 ? "true" : "false", tabindex: index === 0 ? "0" : "-1", dataset: { lang } },
        t(`languages.${lang}`), translations.required?.includes(lang) ? h("span", { class: "field__required", "aria-hidden": "true" }, " *") : h("span", { class: "tabs__hint" }, ` (${t("form.optional")})`));
      const panel = h("div", { role: "tabpanel", id: panelId, "aria-labelledby": tabId, class: "tabs__panel", hidden: index !== 0 },
        h("div", { class: "form__grid" }, translations.fields.map((def) => {
          const path = `translations.${lang}.${def.name}`;
          const required = def.required && (translations.required?.includes(lang) ?? false);
          const f = field({ ...def, path, required });
          fields.set(path, f);
          return f.el;
        })));
      tabs.append(tab);
      langPanels.push({ tab, panel });
    });
    const select = (index) => langPanels.forEach(({ tab, panel }, i) => {
      tab.setAttribute("aria-selected", i === index ? "true" : "false");
      tab.tabIndex = i === index ? 0 : -1;
      panel.hidden = i !== index;
    });
    langPanels.forEach(({ tab }, i) => {
      tab.addEventListener("click", () => select(i));
      tab.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const next = (i + (e.key === "ArrowRight" ? 1 : langPanels.length - 1)) % langPanels.length;
        select(next);
        langPanels[next].tab.focus();
      });
    });
    translationEl = h("fieldset", { class: ["form__section form__section--translations", panels && "panel"] },
      panels ? panelHead(translations.title ?? "form.content", "globe", translations.description ?? "form.contentHelp") : h("legend", { class: "form__legend" }, t(translations.title ?? "form.content")),
      tabs, langPanels.map((p) => p.panel));
    translationEl.selectLanguage = (lang) => select(LANGUAGES.indexOf(lang));
  }

  const el = h("form", { id, class: `form form--${layout}`, novalidate: true }, general, translationEl, sectionEls);

  const form = {
    id,
    el,
    fields,
    get() {
      const values = {};
      for (const [path, f] of fields) {
        const parts = path.split(".");
        let node = values;
        parts.slice(0, -1).forEach((p) => (node = node[p] ??= {}));
        node[parts.at(-1)] = f.get();
      }
      return values;
    },
    set(values) {
      for (const [path, f] of fields) f.set(path.split(".").reduce((node, p) => (node == null ? undefined : node[p]), values));
    },
    clearErrors() {
      general.hidden = true;
      general.replaceChildren();
      for (const f of fields.values()) f.setError(null);
    },
    // Erreurs de l'API : [{ field: "translations.fr.title", message }]. Un champ inconnu va dans la zone générale.
    setErrors(errors, message = null) {
      form.clearErrors();
      const rest = [];
      let first = null;
      for (const e of errors ?? []) {
        const path = String(e.field ?? "").replace(/\[(\d+)\]/g, ".$1");
        const f = fields.get(path) ?? fields.get(path.split(".").slice(0, -1).join("."));
        if (f) {
          f.setError(e.message);
          first ??= { f, path };
        } else rest.push(e.message);
      }
      if (rest.length || (!first && message)) {
        general.hidden = false;
        general.append(h("p", {}, message ?? t("errors.invalid")), rest.length ? h("ul", {}, rest.map((m) => h("li", {}, m))) : null);
      }
      if (first) {
        first.f.el.closest("details")?.setAttribute("open", "");
        const lang = first.path.match(/^translations\.(\w+)\./)?.[1];
        if (lang && translationEl) translationEl.selectLanguage(lang);
        first.f.focus();
      } else general.scrollIntoView({ block: "nearest" });
    },
    onSubmit(handler, button = null) {
      el.addEventListener("submit", async (e) => {
        e.preventDefault();
        form.clearErrors();
        const buttons = button ? [button] : [...el.querySelectorAll('button[type="submit"]')];
        for (const b of buttons) {
          b.classList.add("is-loading");
          b.disabled = true;
        }
        try {
          await handler(form.get());
        } catch (err) {
          if (err?.errors?.length) form.setErrors(err.errors, err.message);
          else if (err?.status === 409 || err?.status === 422) form.setErrors([], err.message);
          else toast(err?.message ?? String(err), "error");
        } finally {
          for (const b of buttons) {
            b.classList.remove("is-loading");
            b.disabled = false;
          }
        }
      });
    },
  };
  return form;
}
