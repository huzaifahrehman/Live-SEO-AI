const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./static/icon.svg", "./static/style.css?v=6", "./static/live.js?v=6"];
const CACHE = "liveseo-web-shell-v7";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const shellUrls = SHELL.map(path => new URL(path, self.registration.scope).href);
  if (request.method !== "GET" || !shellUrls.includes(request.url)) return;
  event.respondWith(fetch(request).catch(() => caches.match(request)));
});
