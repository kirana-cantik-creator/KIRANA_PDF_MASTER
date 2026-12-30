const C = 'kirana-v3';
const FILES = ['./','index.html','style.css','app.js','features.js','more.js','libraries/jszip.min.js','libraries/ocr/tesseract.min.js','libraries/ocr/worker.min.js','libraries/ocr/tesseract-core-lstm.wasm.js','libraries/ocr/tesseract-core-simd-lstm.wasm.js','libraries/ocr/ind.traineddata.gz','libraries/ocr/eng.traineddata.gz','database.js','manifest.json','libraries/pdf.min.mjs','libraries/pdf.worker.min.mjs','libraries/pdf-lib.min.js','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('kirana-') && n !== C).map(n => caches.delete(n))))));
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))));
