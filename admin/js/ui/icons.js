// Icônes au trait (une seule famille : 24×24, trait de 2, extrémités arrondies). Tracés statiques, jamais issus de l'API.
const P = {
  dashboard: ["M3 3h7v9H3z", "M14 3h7v5h-7z", "M14 12h7v9h-7z", "M3 16h7v5H3z"],
  calendar: ["M3 5h18v16H3z", "M16 3v4", "M8 3v4", "M3 10h18"],
  news: ["M4 4h13v16H6a2 2 0 0 1-2-2z", "M17 8h3v10a2 2 0 0 1-2 2", "M8 8h5", "M8 12h5", "M8 16h3"],
  moon: ["M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"],
  sun: ["M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"],
  mic: ["M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z", "M5 11a7 7 0 0 0 14 0", "M12 18v3"],
  layers: ["M12 3l9 5l-9 5l-9-5z", "M3 13l9 5l9-5"],
  users: ["M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8z", "M2 21v-1a6 6 0 0 1 12 0v1", "M16 3.5a4 4 0 0 1 0 7", "M18 14a5 5 0 0 1 4 5v2"],
  image: ["M3 4h18v16H3z", "M8.5 10a1.5 1.5 0 1 0 0-3a1.5 1.5 0 0 0 0 3z", "M21 15l-5-5L5 20"],
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a2 2 0 0 0 3.4 0"],
  shield: ["M12 2l8 3v6c0 5-3.5 9-8 11c-4.5-2-8-6-8-11V5z"],
  church: ["M12 2v4", "M10 4h4", "M6 21V11l6-5l6 5v10", "M3 21h18", "M10 21v-4a2 2 0 0 1 4 0v4"],
  link: ["M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1", "M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"],
  phone: ["M5 3h4l2 5l-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"],
  user: ["M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8z", "M4 21v-1a8 8 0 0 1 16 0v1"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5l-5-5", "M21 12H9"],
  plus: ["M12 5v14", "M5 12h14"],
  trendUp: ["M3 17l6-6l4 4l8-8", "M15 7h6v6"],
  search: ["M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14z", "M21 21l-4.3-4.3"],
  edit: ["M4 20h4L19 9l-4-4L4 16z", "M14 6l4 4"],
  trash: ["M3 6h18", "M8 6V4h8v2", "M6 6l1 15h10l1-15", "M10 11v6", "M14 11v6"],
  restore: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"],
  check: ["M20 6L9 17l-5-5"],
  x: ["M18 6L6 18", "M6 6l12 12"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  chevronLeft: ["M15 18l-6-6l6-6"],
  chevronRight: ["M9 18l6-6l-6-6"],
  chevronUp: ["M18 15l-6-6l-6 6"],
  chevronDown: ["M6 9l6 6l6-6"],
  sliders: ["M4 6h10", "M18 6h2", "M16 4v4", "M4 12h4", "M12 12h8", "M10 10v4", "M4 18h12", "M20 18h0", "M18 16v4"],
  camera: ["M4 8h3l2-3h6l2 3h3v11H4z", "M12 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z"],
  zap: ["M13 2L4 14h7l-1 8l9-12h-7z"],
  upload: ["M4 17v3h16v-3", "M12 15V3", "M7 8l5-5l5 5"],
  clock: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  archive: ["M3 4h18v4H3z", "M5 8v12h14V8", "M10 12h4"],
  chat: ["M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"],
  eye: ["M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6z"],
  eyeOff: ["M3 3l18 18", "M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.6", "M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1"],
  globe: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M3 12h18", "M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"],
  alert: ["M12 3l10 18H2z", "M12 10v4", "M12 17.5v.5"],
  info: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M12 11v6", "M12 7.5v.5"],
  send: ["M22 2L11 13", "M22 2l-7 20l-4-9l-9-4z"],
  refresh: ["M21 12a9 9 0 1 1-3-6.7L21 8", "M21 3v5h-5"],
  key: ["M15 9a4 4 0 1 0-3.5 5.9L4 22H2v-2l7.6-7.6", "M17 7v.5"],
  file: ["M14 3H6v18h12V7z", "M14 3v4h4"],
  music: ["M9 18V5l12-2v13", "M6 21a3 3 0 1 0 0-6a3 3 0 0 0 0 6z", "M18 19a3 3 0 1 0 0-6a3 3 0 0 0 0 6z"],
  video: ["M3 6h13v12H3z", "M16 10l5-3v10l-5-3z"],
  star: ["M12 3l2.8 5.7l6.2.9l-4.5 4.4l1 6.2L12 17.3l-5.5 2.9l1-6.2L3 9.6l6.2-.9z"],
  ban: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M5.6 5.6l12.8 12.8"],
  monitor: ["M3 4h18v12H3z", "M8 21h8", "M12 16v5"],
};

const NS = "http://www.w3.org/2000/svg";

export function icon(name, { size = 20, label = null } = {}) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", "icon");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  for (const d of P[name] ?? P.info) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
