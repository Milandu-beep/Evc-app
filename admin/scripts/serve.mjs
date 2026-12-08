// Serveur statique de développement pour l'interface d'administration (sans dépendance).
// Usage : node scripts/serve.mjs [port]   (défaut 5500, l'origine autorisée par CORS_ORIGIN dans server/.env.example)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const PRIVATE = new Set(["node_modules", "tests", "scripts", "package.json", "package-lock.json"]);

export function serve(port = 5500) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
      if (rel.split(sep)[0] && PRIVATE.has(rel.split(sep)[0])) throw Object.assign(new Error(), { code: "ENOENT" });
      let file = join(ROOT, rel);
      if (!file.startsWith(ROOT)) throw Object.assign(new Error(), { code: "ENOENT" });
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
      res.end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Introuvable");
    }
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2]) || 5500;
  await serve(port);
  console.log(`Administration EVC : http://localhost:${port}`);
}
