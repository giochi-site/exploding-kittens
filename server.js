"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { handlerFor } = require("./api/room");
const { memoryStore, redisStore } = require("./lib/store");
const { cards, artwork } = require("./public/cards");

const redisConfigured = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const store = redisConfigured ? redisStore() : memoryStore();
const room = handlerFor(() => store);
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/cards.js", ["cards.js", "text/javascript; charset=utf-8"]],
  ["/table-motion.js", ["table-motion.js", "text/javascript; charset=utf-8"]],
  ["/game-sound.js", ["game-sound.js", "text/javascript; charset=utf-8"]],
  ["/miccia-cover.jpg", ["miccia-cover.jpg", "image/jpeg"]],
  ...Object.keys(cards).flatMap(kind => {
    const art = artwork(kind, 0);
    return art ? [[`/${art.file}`, [art.file, "image/jpeg"]]] : [];
  }),
]);

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";
http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/room") {
    void room(req, res);
    return;
  }
  const asset = assets.get(url.pathname);
  if (!asset || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404).end("Not found");
    return;
  }
  const [file, type] = asset;
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(path.join(__dirname, "public", file)).pipe(res);
}).listen(port, host, () => {
  console.log(`Miccia! — http://${host}:${port}/`);
});
