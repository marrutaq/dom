/* Service worker: aplikacja działa offline (pliki aplikacji i ostatni harmonogram z pamięci telefonu). */
const CACHE = "dom-v3";
const PLIKI = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "harmonogram.json",
               "ikony/icon-192.png", "ikony/icon-512.png", "ikony/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PLIKI)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API (PGE, IMGW, pogoda) zawsze z sieci
  // najpierw sieć (świeży harmonogram i poprawki aplikacji), bez sieci – kopia z pamięci
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const kopia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, kopia)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});
