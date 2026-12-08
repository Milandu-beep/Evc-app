// Icônes au trait (24×24, trait de 2, extrémités arrondies), même famille que l'administration. Tracés statiques, jamais issus de l'API.
const P = {
  home: ["M3 11l9-8l9 8", "M5 10v10h5v-6h4v6h5V10"],
  calendar: ["M3 5h18v16H3z", "M16 3v4", "M8 3v4", "M3 10h18"],
  mic: ["M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z", "M5 11a7 7 0 0 0 14 0", "M12 18v3"],
  image: ["M3 4h18v16H3z", "M8.5 10a1.5 1.5 0 1 0 0-3a1.5 1.5 0 0 0 0 3z", "M21 15l-5-5L5 20"],
  church: ["M12 2v4", "M10 4h4", "M6 21V11l6-5l6 5v10", "M3 21h18", "M10 21v-4a2 2 0 0 1 4 0v4"],
  sun: ["M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"],
  news: ["M4 4h13v16H6a2 2 0 0 1-2-2z", "M17 8h3v10a2 2 0 0 1-2 2", "M8 8h5", "M8 12h5", "M8 16h3"],
  share: ["M18 8a3 3 0 1 0 0-6a3 3 0 0 0 0 6z", "M6 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6z", "M18 22a3 3 0 1 0 0-6a3 3 0 0 0 0 6z", "M8.6 13.5l6.8 4", "M15.4 6.5l-6.8 4"],
  play: ["M7 4l13 8l-13 8z"],
  headphones: ["M3 18v-6a9 9 0 0 1 18 0v6", "M3 16h4v5H5a2 2 0 0 1-2-2z", "M21 16h-4v5h2a2 2 0 0 0 2-2z"],
  mapPin: ["M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z", "M12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z"],
  clock: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  download: ["M12 3v12", "M7 10l5 5l5-5", "M4 21h16"],
  file: ["M14 3H6v18h12V7z", "M14 3v4h4"],
  book: ["M4 4h6a3 3 0 0 1 2 1a3 3 0 0 1 2-1h6v15h-6a2 2 0 0 0-2 2a2 2 0 0 0-2-2H4z", "M12 5v16"],
  mail: ["M3 5h18v14H3z", "M3 6l9 7l9-7"],
  globe: ["M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z", "M3 12h18", "M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"],
  chevronLeft: ["M15 18l-6-6l6-6"],
  chevronRight: ["M9 18l6-6l-6-6"],
  wifiOff: ["M2 2l20 20", "M8.5 16.5a5 5 0 0 1 7 0", "M5 12.9a10 10 0 0 1 5.2-2.8", "M19 12.9a10 10 0 0 0-2.5-1.7", "M2 8.8a15 15 0 0 1 4.2-2.6", "M22 8.8a15 15 0 0 0-11.3-3.7", "M12 20h.01"],
  user: ["M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z", "M4 21v-1a7 7 0 0 1 14 0v1"],
  userPlus: ["M10 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z", "M3 21v-1a7 7 0 0 1 12.5-4.3", "M19 14v6", "M16 17h6"],
  check: ["M5 12l5 5l9-10"],
  logout: ["M15 4h4v16h-4", "M10 8l-4 4l4 4", "M6 12h10"],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  thumbsUp: ["M7 10v11H3V10z", "M7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7"],
  x: ["M18 6L6 18", "M6 6l12 12"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  send: ["M4 12l16-8l-6 16l-3-7z", "M11 13l9-9"],
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a2 2 0 0 0 3.4 0"],
  users: ["M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8z", "M2 21v-1a6 6 0 0 1 12 0v1", "M16 3.5a4 4 0 0 1 0 7", "M18 14a5 5 0 0 1 4 5v2"],
  eye: ["M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6z"],
  eyeOff: ["M3 3l18 18", "M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.6", "M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1"],
  video: ["M3 6h13v12H3z", "M16 10l5-3v10l-5-3z"],
  alert: ["M12 3l10 18H2z", "M12 10v4", "M12 17.5v.5"],
  refresh: ["M21 12a9 9 0 1 1-3-6.7L21 8", "M21 3v5h-5"],
  phone: ["M5 3h4l2 5l-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"],
  chat: ["M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"],
  facebook: ["M15 3h-2a4 4 0 0 0-4 4v3H6v4h3v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z"],
  youtube: ["M2.5 7.5a3 3 0 0 1 2-2C6.5 5 12 5 12 5s5.5 0 7.5.5a3 3 0 0 1 2 2C22 9.5 22 12 22 12s0 2.5-.5 4.5a3 3 0 0 1-2 2C17.5 19 12 19 12 19s-5.5 0-7.5-.5a3 3 0 0 1-2-2C2 14.5 2 12 2 12s0-2.5.5-4.5z", "M10 9l5 3l-5 3z"],
  tiktok: ["M14 3v11a4 4 0 1 1-4-4", "M14 3a5 5 0 0 0 5 5"],
  moon: ["M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"],
  link: ["M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1", "M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"],
};

const NS = "http://www.w3.org/2000/svg";
export function icon(name, { size = 20, label = null } = {}) {
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", class: "icon" })) svg.setAttribute(k, v);
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  for (const d of P[name] ?? P.alert) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
