// Construction du DOM élément par élément. Les données de l'API ne sont JAMAIS interprétées comme du HTML :
// une chaîne devient un nœud texte. Les propriétés connues (value, checked, disabled…) sont affectées directement.
const PROPS = new Set(["value", "checked", "disabled", "hidden"]);

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = Array.isArray(value) ? value.filter(Boolean).join(" ") : value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key === "style") Object.assign(el.style, value);
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (PROPS.has(key)) el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  return append(el, children);
}

export const mount = (el, ...children) => {
  el.replaceChildren();
  return append(el, children);
};

// Paragraphes d'un texte brut (lignes vides = nouveau paragraphe ; retours simples conservés par le CSS).
export const paragraphs = (text) => String(text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => h("p", {}, p));
