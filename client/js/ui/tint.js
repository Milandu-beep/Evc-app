// Couleur dominante d'une image, pour habiller le texte qui l'accompagne (légende façon Facebook, docs/PUBLIC_SITE.md §1).
// On lit l'aperçu minuscule servi par l'API (placeholderUrl, 24 px) : une poignée d'octets, déjà mis en réserve par le navigateur.
// Si l'image refuse la lecture (CORS) ou si le navigateur échoue, l'élément garde les couleurs du thème.
const cache = new Map(); // url -> Promise<[r, g, b] | null>

function average(url) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 8;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 8, 8);
          const { data } = ctx.getImageData(0, 0, 8, 8);
          let r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
          }
          resolve(n ? [r / n, g / n, b / n].map(Math.round) : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    }));
  }
  return cache.get(url);
}

// Assombrit une couleur trop claire pour qu'un texte blanc reste lisible (contraste ≥ 4,5:1 visé).
function readable([r, g, b]) {
  const lum = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  let rgb = [r, g, b];
  for (let i = 0; i < 12; i += 1) {
    const L = 0.2126 * lum(rgb[0]) + 0.7152 * lum(rgb[1]) + 0.0722 * lum(rgb[2]);
    if ((1.05) / (L + 0.05) >= 4.5) break;
    rgb = rgb.map((c) => Math.round(c * 0.85));
  }
  return rgb;
}

// Pose --tint (couleur de fond lisible sous du texte blanc) et la classe is-tinted sur el.
export function tintFrom(file, el) {
  const url = file?.placeholderUrl;
  if (!url || !el) return el;
  average(url).then((rgb) => {
    if (!rgb) return;
    const [r, g, b] = readable(rgb);
    el.style.setProperty("--tint", `${r} ${g} ${b}`);
    el.classList.add("is-tinted");
  });
  return el;
}
