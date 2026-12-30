import * as pdfjs from './libraries/pdf.min.mjs';
import { all, put, del } from './database.js';
pdfjs.GlobalWorkerOptions.workerSrc = './libraries/pdf.worker.min.mjs';
const { PDFDocument, StandardFonts, degrees, rgb } = PDFLib;
const $ = id => document.getElementById(id);
let docs = [], cur, pdf, page = 1, zoom = 0, rot = 0, task, seq = 0, timer;

function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, 4000); }
const safe = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(/encrypt/i.test(e.message) ? 'PDF terkunci sandi tidak bisa diedit.' : 'Gagal: ' + e.message); } };
function show(v) {
  document.querySelectorAll('section').forEach(s => s.hidden = s.id !== v);
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
function download(blob, name) {
  const C = window.Capacitor;
  if (C?.isNativePlatform()) {
    const r = new FileReader();
    r.onload = safe(async () => {
      const { uri } = await C.Plugins.Filesystem.writeFile({ path: name.replace(/[\\/:]/g, '-'), data: r.result.split(',')[1], directory: 'CACHE' });
      await C.Plugins.Share.share({ url: uri });
    });
    return r.readAsDataURL(blob);
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function save(data, name, type) {
  const d = { id: crypto.randomUUID(), name: name.replace(/\.pdf$/i, '') + '.pdf', blob: new Blob([data], { type: 'application/pdf' }), type, time: Date.now(), page: 1, fav: false };
  await put(d); await refresh(); return d;
}
async function refresh() {
  docs = (await all()).sort((a, b) => b.time - a.time);
  $('stat').textContent = `${docs.length} dokumen, ${docs.filter(d => d.fav).length} favorit`;
  list();
  const checked = new Set([...document.querySelectorAll('#pick input:checked')].map(i => i.value));
  $('pick').replaceChildren(...docs.map(d => {
    const li = document.createElement('li'), l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox'; c.value = d.id; c.checked = checked.has(d.id); l.append(c, ' ' + d.name); li.append(l); return li;
  }));
}
function list() {
  const q = $('q').value.toLowerCase(), f = $('filter').value;
  $('list').replaceChildren(...docs.filter(d => d.name.toLowerCase().includes(q) && (!f || (f === 'fav' ? d.fav : d.type === f))).map(d => {
    const li = document.createElement('li'), s = document.createElement('span');
    s.textContent = `${d.name} (${(d.blob.size / 1024).toFixed(0)} KB)`; li.append(s);
    const btn = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = safe(fn); li.append(b); };
    btn('Baca', () => openDoc(d));
    btn(d.fav ? 'Hapus favorit' : 'Favorit', async () => { d.fav = !d.fav; await put(d); await refresh(); });
    btn('Ganti nama', async () => { const n = prompt('Nama baru', d.name); if (n?.trim()) { d.name = n.trim(); await put(d); await refresh(); } });
    btn('Unduh', () => download(d.blob, d.name));
    if (navigator.share) btn('Bagikan', () => navigator.share({ files: [new File([d.blob], d.name, { type: 'application/pdf' })] }));
    btn('Hapus', async () => { if (confirm(`Hapus ${d.name}?`)) { await del(d.id); await refresh(); } });
    return li;
  }));
}
async function openDoc(d) {
  const loading = pdfjs.getDocument({ data: await d.blob.arrayBuffer(), isEvalSupported: false });
  loading.onPassword = (give, reason) => { const p = prompt(reason === 2 ? 'Sandi salah, coba lagi' : 'Sandi PDF'); if (p === null) { loading.destroy(); toast('Dibatalkan'); } else give(p); };
  const next = await loading.promise;
  pdf?.destroy(); pdf = next; cur = d; page = Math.min(d.page || 1, pdf.numPages); zoom = 0; rot = 0;
  $('rname').textContent = d.name; $('total').textContent = '/ ' + pdf.numPages; $('out').hidden = true;
  show('reader'); await render();
}
async function render() {
  if (!pdf) return;
  const n = ++seq; task?.cancel();
  const p = await pdf.getPage(page); if (n !== seq) return;
  const rotation = (p.rotate + rot) % 360;
  const scale = zoom || ($('stage').clientWidth || 360) / p.getViewport({ scale: 1, rotation }).width;
  const v = p.getViewport({ scale, rotation }), c = $('cv'), r = Math.min(devicePixelRatio || 1, 2);
  c.width = v.width * r; c.height = v.height * r; c.style.width = v.width + 'px'; c.style.height = v.height + 'px';
  task = p.render({ canvasContext: c.getContext('2d'), viewport: v, transform: [r, 0, 0, r, 0, 0] });
  try { await task.promise; } catch (e) { if (e.name !== 'RenderingCancelledException') throw e; return; }
  $('page').value = page; cur.page = page; await put(cur); document.dispatchEvent(new Event('rendered'));
}
const go = n => { if (pdf) { page = Math.max(1, Math.min(pdf.numPages, n || 1)); return render(); } };
const text = async n => (await (await pdf.getPage(n)).getTextContent()).items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('');
const zoomBy = async f => { if (!pdf) return; const p = await pdf.getPage(page); zoom = Math.max(.25, Math.min(4, (zoom || parseFloat($('cv').style.width) / p.getViewport({ scale: 1, rotation: (p.rotate + rot) % 360 }).width) * f)); await render(); };
const clicks = {
  prev: () => go(page - 1), next: () => go(page + 1), zin: () => zoomBy(1.25), zout: () => zoomBy(.8),
  fit: () => { zoom = 0; return render(); }, rot: () => { rot = (rot + 90) % 360; return render(); },
  full: () => $('stage').requestFullscreen(), night: () => $('stage').classList.toggle('night'),
  png: () => pdf && $('cv').toBlob(b => download(b, `halaman-${page}.png`)),
  txt: async () => { if (!pdf) return; const t = await text(page); $('out').value = t || 'Tidak ada teks (mungkin hasil scan).'; $('out').hidden = false; $('out').select(); },
  findbtn: async () => {
    const q = $('find').value.toLowerCase(); if (!pdf || !q) return;
    for (let i = 1; i <= pdf.numPages; i++) {
      const n = (page - 1 + i) % pdf.numPages + 1;
      if ((await text(n)).toLowerCase().includes(q)) { await go(n); return toast('Ditemukan di halaman ' + n); }
    }
    toast('Teks tidak ditemukan');
  },
  mktext: async () => {
    const out = await PDFDocument.create(), font = await out.embedFont(StandardFonts.Helvetica);
    let size = { A4: [595, 842], A5: [420, 595], Letter: [612, 792], Legal: [612, 1008] }[$('size').value];
    if ($('orient').value === 'l') size = [size[1], size[0]];
    const fs = Math.max(8, Math.min(48, +$('fs').value || 12)), m = 50, lines = [];
    const clean = $('ctext').value.replace(/\t/g, '  ').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '?');
    for (const para of clean.split('\n')) {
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
    let p = out.addPage(size), y = size[1] - m - fs;
    for (const l of lines) {
      if (y < m) { p = out.addPage(size); y = size[1] - m - fs; }
      p.drawText(l, { x: m, y, size: fs, font }); y -= fs * 1.4;
    }
    out.getPages().forEach((pg, i) => pg.drawText(String(i + 1), { x: size[0] / 2, y: 24, size: 9, font }));
    await save(await out.save(), $('cname').value || 'Dokumen', 'made'); show('home'); toast('PDF dibuat');
  }
};
for (const [id, fn] of Object.entries(clicks)) $(id).onclick = safe(fn);

async function fromImages(e) {
  const files = [...e.target.files]; if (!files.length) return;
  const out = await PDFDocument.create();
  for (const f of files) {
    const bmp = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.filter = $('filt').value; x.drawImage(bmp, 0, 0, c.width, c.height);
    const img = await out.embedJpg(c.toDataURL('image/jpeg', .85));
    const [w, h] = img.width > img.height ? [842, 595] : [595, 842], s = Math.min(w / img.width, h / img.height);
    out.addPage([w, h]).drawImage(img, { x: (w - img.width * s) / 2, y: (h - img.height * s) / 2, width: img.width * s, height: img.height * s });
  }
  e.target.value = ''; await save(await out.save(), 'Gambar ' + new Date().toLocaleDateString('id-ID').replaceAll('/', '-'), 'made'); show('home'); toast('PDF dibuat');
}
$('imgs').onchange = $('cam').onchange = safe(fromImages);
$('open').onchange = safe(async e => {
  let last;
  for (const f of e.target.files) {
    const head = await f.slice(0, 1024).text();
    if (!head.includes('%PDF-')) { toast(f.name + ' bukan PDF yang valid'); continue; }
    last = await save(f, f.name, 'upload');
  }
  e.target.value = ''; if (last) await openDoc(last);
});
function pages(str, total) {
  const set = new Set();
  for (const part of str.split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/), a = +m?.[1], b = +(m?.[2] ?? m?.[1]);
    if (!m || a < 1 || b > total || a > b) throw new Error(`Isi halaman antara 1 dan ${total}, contoh 1-3,5`);
    for (let i = a; i <= b; i++) set.add(i - 1);
  }
  return [...set];
}
const load = async d => PDFDocument.load(await d.blob.arrayBuffer());
document.querySelectorAll('[data-t]').forEach(b => b.onclick = safe(async () => {
  const t = b.dataset.t, sel = [...document.querySelectorAll('#pick input:checked')].map(i => docs.find(d => d.id === i.value));
  if (t === 'merge' ? sel.length < 2 : sel.length !== 1) return toast(t === 'merge' ? 'Centang minimal 2 dokumen' : 'Centang tepat 1 dokumen');
  let out;
  if (t === 'merge') {
    out = await PDFDocument.create();
    for (const d of sel) { const src = await load(d); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
  } else {
    out = await load(sel[0]);
    const total = out.getPageCount(), range = $('range').value.trim();
    const ids = range ? pages(range, total) : out.getPageIndices();
    if ((t === 'extract' || t === 'delete') && !range) return toast('Isi nomor halaman dulu');
    if (t === 'extract') { const src = out; out = await PDFDocument.create(); (await out.copyPages(src, ids)).forEach(p => out.addPage(p)); }
    if (t === 'delete') { if (ids.length === total) return toast('Sisakan minimal 1 halaman'); ids.sort((a, z) => z - a).forEach(i => out.removePage(i)); }
    if (t === 'rotate') ids.forEach(i => { const p = out.getPage(i); p.setRotation(degrees((p.getRotation().angle + 90) % 360)); });
    if (t === 'mark') {
      const s = $('wm').value.trim().replace(/[^\x20-\x7e\xa0-\xff]/g, '?'); if (!s) return toast('Isi teks watermark');
      const font = await out.embedFont(StandardFonts.HelveticaBold);
      ids.forEach(i => { const p = out.getPage(i), { width, height } = p.getSize(), size = Math.min(72, width * .9 / font.widthOfTextAtSize(s, 1)), w = font.widthOfTextAtSize(s, size) * .707;
        p.drawText(s, { x: (width - w) / 2, y: (height - w) / 2, size, font, color: rgb(.84, .14, .43), opacity: .3, rotate: degrees(45) }); });
    }
  }
  await save(await out.save(), `${sel[0].name.replace(/\.pdf$/i, '')} (${t === 'merge' ? 'gabungan' : 'hasil'})`, 'edit');
  show('home'); toast('Selesai, file baru tersimpan');
}));
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { show(b.dataset.v); if (b.dataset.v === 'reader') safe(render)(); });
$('q').oninput = $('filter').onchange = list;
$('page').onchange = safe(() => go(+$('page').value));
$('theme').onclick = () => localStorage.setItem('dark', document.body.classList.toggle('dark') ? '1' : '');
document.body.classList.toggle('dark', !!localStorage.getItem('dark'));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); $('install').hidden = false; $('install').onclick = () => { e.prompt(); $('install').hidden = true; }; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js');
show('home'); safe(refresh)();
export { save, refresh, toast, safe, show, download, text, go };
export const state = () => ({ pdf, page, cur, docs });
