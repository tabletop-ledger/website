import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname } from "node:path";
const types = {
  ".html": "text/html;charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".xml": "application/xml",
  ".txt": "text/plain",
};
export function server(port = 4174) {
  const s = createServer(async (req, res) => {
    try {
      let p = new URL(req.url, "http://localhost").pathname;
      if (p.includes("..")) throw Error("invalid");
      p = p === "/" ? "/index.html" : p.replace(/\/$/, "");
      if (!extname(p)) p += ".html";
      let f = join("dist", p);
      await stat(f);
      res.writeHead(200, { "Content-Type": types[extname(f)] || "application/octet-stream" });
      res.end(await readFile(f));
    } catch {
      res.writeHead(404, { "Content-Type": types[".html"] });
      res.end(await readFile("dist/404.html"));
    }
  });
  return new Promise((resolve) => s.listen(port, "127.0.0.1", () => resolve(s)));
}
if (process.argv[1]?.endsWith("preview.mjs")) {
  await server(Number(process.env.PORT || 4174));
  console.log("Preview ready.");
}
