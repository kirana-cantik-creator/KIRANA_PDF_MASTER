const C = 'kirana-v5';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'database.js', 'features.js', 'more.js', 'extra.js', 'pdf-enc.min.js', 'manifest.json',
  'libraries/pdf.min.mjs', 'libraries/pdf.worker.min.mjs', 'libraries/pdf-lib.min.js', 'libraries/jszip.min.js',
  'libraries/ocr/tesseract.min.js', 'libraries/ocr/worker.min.js', 'libraries/ocr/tesseract-core-lstm.wasm.js', 'libraries/ocr/tesseract-core-simd-lstm.wasm.js',
  'libraries/ocr/ind.traineddata.gz', 'libraries/ocr/eng.traineddata.gz', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => Promise.allSettled(FILES.map(f => c.add(new Request(f, { cache: 'reload' }))))));
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('kirana-v') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())
));
// Ambil versi terbaru saat online, pakai cache saat offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith((async () => {
    const cache = await caches.open(C);
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) await cache.put(e.request, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
