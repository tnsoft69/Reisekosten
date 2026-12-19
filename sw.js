// Offline-Betrieb: alle App-Dateien werden auf dem Gerät zwischengespeichert.
const VERSION = 'reisekosten-web-1.7.1';
// Texterkennung (ca. 5 MB): eigener Speicher, bleibt bei App-Updates erhalten
const OCR_CACHE = 'reisekosten-ocr-7.0.0';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'calc.js', 'db.js', 'pdf.js', 'data.js',
  'ocr.js', 'vendor/preact-htm.js', 'vendor/jspdf.umd.min.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Texterkennungs-Dateien ändern sich nicht: zuerst aus dem Speicher
  if (new URL(e.request.url).pathname.includes('/vendor/ocr/')) {
    e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // Erst Netz (für Updates), bei fehlender Verbindung aus dem Zwischenspeicher
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
