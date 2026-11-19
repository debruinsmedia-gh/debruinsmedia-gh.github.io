/* Zorgt dat de app ook zonder internet opent. VERSIE wordt bij elke publicatie ingevuld door DBM Suite. */
const VERSIE = "dbm-3.14.0-beta-a4302700";
const BESTANDEN = ["./", "index.html", "app.css", "app.js", "prijzen.js", "manifest.webmanifest", "icoon-192.png", "icoon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSIE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Eerst het netwerk (zodat je altijd de nieuwste versie krijgt), zonder internet uit de opslag.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && new URL(e.request.url).origin === location.origin) {
      const kopie = r.clone(); caches.open(VERSIE).then((c) => c.put(e.request, kopie));
    }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});
