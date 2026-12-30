import { save, toast, safe, show, state } from './app.js';
const { PDFDocument, StandardFonts, rgb } = PDFLib;
const $ = id => document.getElementById(id);
const base = n => n.replace(/\.pdf$/i, '');
const color = h => rgb(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
const latin = s => s.replace(/\t/g, '  ').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '?');
const picked = () => {
  const c = [...document.querySelectorAll('#pick input:checked')];
  if (c.length !== 1) { toast('Centang tepat 1 dokumen'); return null; }
  return state().docs.find(d => d.id === c[0].value);
};

// Pembuat PDF dengan font, warna, margin, header, footer
$('mktext').onclick = safe(async () => {
  const out = await PDFDocument.create(), font = await out.embedFont(StandardFonts[$('font').value]);
  let size = { A4: [595, 842], A5: [420, 595], Letter: [612, 792], Legal: [612, 1008] }[$('size').value];
  if ($('orient').value === 'l') size = [size[1], size[0]];
  const fs = Math.max(8, Math.min(48, +$('fs').value || 12)), m = Math.max(20, Math.min(120, +$('mg').value || 50)), lines = [];
  for (const para of latin($('ctext').value).split('\n')) {
    let line = '';
    for (const ch of para) {
      if (font.widthOfTextAtSize(line + ch, fs) > size[0] - 2 * m) {
        const cut = line.lastIndexOf(' ');
        if (cut > 0) { lines.push(line.slice(0, cut)); line = line.slice(cut + 1); } else { lines.push(line); line = ''; }
      }
      line += ch;
    }
    lines.push(line);
  }
  const ink = color($('fg').value);
  let p, y = 0;
  const add = () => {
    p = out.addPage(size); y = size[1] - m - fs;
    p.drawRectangle({ x: 0, y: 0, width: size[0], height: size[1], color: color($('bg').value) });
  };
  add();
  for (const l of lines) { if (y < m) add(); p.drawText(l, { x: m, y, size: fs, font, color: ink }); y -= fs * 1.4; }
  out.getPages().forEach((pg, i) => {
    const put = (t, h) => t && pg.drawText(latin(t).replace(/\n/g, ' '), { x: m, y: h, size: 9, font, color: ink });
    put($('hd').value, size[1] - 14); put($('ft').value, 8);
    pg.drawText(String(i + 1), { x: size[0] - m, y: 8, size: 9, font, color: ink });
  });
  await save(await out.save(), $('cname').value || 'Dokumen', 'made'); show('home'); toast('PDF dibuat');
});

$('lock').onclick = safe(async () => {
  const d = picked(); if (!d) return;
  const pw = prompt('Sandi baru (huruf atau angka). Sandi tidak disimpan aplikasi.'); if (!pw) return;
  if (prompt('Ulangi sandi') !== pw) return toast('Sandi tidak sama');
  const doc = await window.PDFEnc.PDFDocument.load(await d.blob.arrayBuffer());
  await doc.encrypt({ userPassword: pw, ownerPassword: pw });
  await save(await doc.save(), base(d.name) + ' (terkunci)', 'edit'); show('home'); toast('Salinan bersandi tersimpan. File asli masih ada.');
});

$('stamp').onchange = safe(async e => {
  const f = e.target.files[0]; e.target.value = '';
  const d = picked(); if (!f || !d) return;
  const out = await PDFDocument.load(await d.blob.arrayBuffer()), n = +prompt(`Halaman (1-${out.getPageCount()})`, '1');
  if (!(n >= 1 && n <= out.getPageCount())) return;
  const bmp = await createImageBitmap(f), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
  const img = await out.embedPng(c.toDataURL()), p = out.getPage(n - 1), box = p.getCropBox(), w = box.width * .4, h = w * img.height / img.width;
  p.drawImage(img, { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h });
  await save(await out.save(), base(d.name) + ' (gambar)', 'edit'); show('home'); toast('Gambar ditempel di tengah halaman');
});

// Deteksi tepi: area terang terbesar, lalu cari 4 titik terluarnya
$('auto').onclick = safe(() => {
  const sc = $('sc'); if (sc.width < 50) return toast('Foto dokumen dulu');
  const k = 300 / Math.max(sc.width, sc.height), c = document.createElement('canvas');
  const W = c.width = Math.round(sc.width * k), H = c.height = Math.round(sc.height * k), x = c.getContext('2d');
  x.drawImage(sc, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data, g = Array.from({ length: W * H }, (_, i) => (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3);
  let t = 128;
  for (let n = 0; n < 8; n++) {
    const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    t = (mean(g.filter(v => v > t)) + mean(g.filter(v => v <= t))) / 2;
  }
  const seen = new Uint8Array(W * H); let best = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || g[s] <= t) continue;
    const area = [s]; seen[s] = 1;
    for (let j = 0; j < area.length; j++) {
      const i = area[j];
      for (const n of [i - W, i + W, i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1])
        if (n >= 0 && n < W * H && !seen[n] && g[n] > t) { seen[n] = 1; area.push(n); }
    }
    if (area.length > best.length) best = area;
  }
  if (best.length < W * H * .15) return toast('Tepi tidak terdeteksi. Ketuk 4 sudut manual.');
  const pts = best.map(i => [i % W / k, Math.floor(i / W) / k]);
  const far = f => pts.reduce((a, b) => f(b) > f(a) ? b : a);
  const four = [far(p => -p[0] - p[1]), far(p => p[0] - p[1]), far(p => p[0] + p[1]), far(p => p[1] - p[0])];
  const s = sc.getContext('2d'); s.strokeStyle = '#d6246e'; s.lineWidth = sc.width / 120;
  s.beginPath(); four.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); s.stroke();
  setTimeout(() => {
    if (!confirm('Pakai garis tepi ini? Pilih Batal untuk mengetuk sudut sendiri.')) return;
    const r = sc.getBoundingClientRect(), sw = sc.width, sh = sc.height;
    four.forEach(p => sc.dispatchEvent(new MouseEvent('click', { clientX: r.left + p[0] * r.width / sw, clientY: r.top + p[1] * r.height / sh })));
  }, 100);
});

// Urutkan daftar, ukuran tampilan, penyimpanan
const sortList = () => {
  const mode = $('sort').value, ul = $('list'), docs = state().docs;
  const find = li => docs.find(d => li.firstChild.textContent.startsWith(d.name + ' ('));
  const items = [...ul.children], sorted = [...items].sort((a, b) => {
    const x = find(a), y = find(b);
    return mode === 'name' ? x.name.localeCompare(y.name) : mode === 'big' ? y.blob.size - x.blob.size : y.time - x.time;
  });
  if (sorted.some((n, i) => n !== items[i])) ul.append(...sorted);
};
new MutationObserver(sortList).observe($('list'), { childList: true });
$('sort').onchange = sortList;
const size = v => { document.documentElement.style.fontSize = v + 'px'; document.body.style.fontSize = v + 'px'; $('ui').value = v; };
size(localStorage.getItem('ui') || '16');
$('ui').onchange = () => { localStorage.setItem('ui', $('ui').value); size($('ui').value); };
$('clear').onclick = safe(async () => {
  if (!confirm('Hapus cache aplikasi? Dokumen dan catatan tidak terhapus. Perlu internet untuk memuat ulang.')) return;
  if (!navigator.onLine) return toast('Sambungkan internet dulu');
  await Promise.all((await caches.keys()).map(k => caches.delete(k)));
  await (await navigator.serviceWorker?.getRegistration())?.unregister();
  location.reload();
});
navigator.storage?.estimate?.().then(e => $('store').textContent = `Penyimpanan terpakai: ${(e.usage / 1048576).toFixed(1)} MB`);
