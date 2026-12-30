import { save, refresh, toast, safe, show, download, text, go, state } from './app.js';
import { all, put } from './database.js';
const { PDFDocument } = PDFLib;
const $ = id => document.getElementById(id);
const on = (id, fn) => $(id).onclick = safe(fn);

// Catatan
const read = () => JSON.parse(localStorage.getItem('notes') || '[]');
const write = n => { localStorage.setItem('notes', JSON.stringify(n)); draw(); };
const merge = (a, b) => [...new Map([...a, ...b].sort((x, y) => x.time - y.time).map(n => [n.id, n])).values()];
let nid;
const fresh = () => { nid = null; $('ntitle').value = $('nbody').value = ''; };
function draw() {
  $('nlist').replaceChildren(...read().filter(n => !n.gone).reverse().map(n => {
    const li = document.createElement('li'), s = document.createElement('span'), o = document.createElement('button'), d = document.createElement('button');
    s.textContent = n.title || '(tanpa judul)'; o.textContent = 'Buka'; d.textContent = 'Hapus';
    o.onclick = () => { nid = n.id; $('ntitle').value = n.title; $('nbody').value = n.body; };
    d.onclick = () => { if (confirm('Hapus catatan ini?')) { write(read().map(x => x.id === n.id ? { id: n.id, gone: true, time: Date.now() } : x)); if (nid === n.id) fresh(); } };
    li.append(s, o, d); return li;
  }));
}
on('nnew', fresh);
on('nsave', () => { nid ||= crypto.randomUUID(); write(merge(read(), [{ id: nid, title: $('ntitle').value, body: $('nbody').value, time: Date.now() }])); toast('Catatan disimpan'); });
on('npdf', () => { $('cname').value = $('ntitle').value || 'Catatan'; $('ctext').value = $('nbody').value; show('create'); });

// Sinkron Gist
$('gid').value = localStorage.getItem('gid') || '';
on('sync', async () => {
  const token = $('token').value.trim(); let id = $('gid').value.trim();
  if (!token) return toast('Isi token GitHub dulu');
  const api = async (path, method = 'GET', body) => {
    const r = await fetch('https://api.github.com/gists' + path, { method, cache: 'no-store', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error('GitHub menolak (' + r.status + '). Periksa token dan ID Gist.');
    return r.json();
  };
  let remote = [];
  if (id) {
    const f = (await api('/' + encodeURIComponent(id))).files['kirana-notes.json'];
    if (!f) throw new Error('Gist ini bukan cadangan Kirana');
    remote = JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content);
  }
  const notes = merge(remote, read()), body = { description: 'Catatan Kirana', files: { 'kirana-notes.json': { content: JSON.stringify(notes) } } };
  if (id) await api('/' + encodeURIComponent(id), 'PATCH', body); else id = (await api('', 'POST', { ...body, public: false })).id;
  $('gid').value = id; localStorage.setItem('gid', id); write(notes); toast('Catatan tersinkron');
});

// Suara dan bookmark
on('speak', async () => {
  const { pdf, page } = state(); if (!pdf) return;
  const u = new SpeechSynthesisUtterance(await text(page)); u.lang = 'id-ID'; u.rate = +$('rate').value;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
});
on('stop', () => speechSynthesis.cancel());
function marks() {
  const m = state().cur?.marks || [];
  $('bms').replaceChildren(new Option('Bookmark', ''), ...m.map(p => new Option('Halaman ' + p, p)));
}
on('bm', async () => { const { cur, page } = state(); if (!cur) return; cur.marks = [...new Set([...(cur.marks || []), page])].sort((a, b) => a - b); await put(cur); marks(); toast('Halaman ditandai'); });
$('bms').onchange = safe(() => +$('bms').value && go(+$('bms').value));

// OCR
async function ocr(image) {
  toast('OCR berjalan, mohon tunggu...');
  const base = new URL('libraries/ocr/', location.href).href;
  const w = await Tesseract.createWorker(['ind', 'eng'], 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base.slice(0, -1) });
  try { return (await w.recognize(image)).data.text; } finally { await w.terminate(); }
}
async function renderPage(pdf, n, scale) {
  const p = await pdf.getPage(n), v = p.getViewport({ scale }), c = document.createElement('canvas');
  c.width = v.width; c.height = v.height;
  await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
  return { c, v };
}
on('ocr', async () => { const { pdf, page } = state(); if (!pdf) return; $('out').value = await ocr((await renderPage(pdf, page, 2)).c); $('out').hidden = false; toast('OCR selesai'); });
$('ocrimg').onchange = safe(async e => { const f = e.target.files[0]; if (f) { $('ocrout').value = await ocr(f); toast('OCR selesai'); } e.target.value = ''; });

// Editor: coretan, highlight, teks
const ink = $('ink'), x = ink.getContext('2d');
let strokes = [], live, key;
function paint() {
  x.clearRect(0, 0, ink.width, ink.height);
  for (const s of strokes) {
    x.globalAlpha = s.tool === 'hl' ? .35 : 1; x.strokeStyle = x.fillStyle = s.color;
    if (s.tool === 'type') { x.font = `${ink.width / 35}px sans-serif`; x.fillText(s.text, ...s.pts[0]); continue; }
    x.lineWidth = ink.width / (s.tool === 'hl' ? 40 : 250); x.lineCap = x.lineJoin = 'round';
    x.beginPath(); const [a, b] = s.pts[0], [c, d] = s.pts.at(-1);
    if (s.tool === 'rect') x.rect(a, b, c - a, d - b);
    else if (s.tool === 'oval') x.ellipse((a + c) / 2, (b + d) / 2, Math.abs(c - a) / 2, Math.abs(d - b) / 2, 0, 0, 7);
    else if (s.tool === 'line') { x.moveTo(a, b); x.lineTo(c, d); }
    else s.pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p));
    x.stroke();
  }
}
document.addEventListener('rendered', () => {
  const { cur, page } = state(), now = cur.id + page;
  if (now !== key) { key = now; strokes = []; }
  if (ink.width !== $('cv').width) { const k = ink.width ? $('cv').width / ink.width : 1; strokes.forEach(s => s.pts = s.pts.map(p => [p[0] * k, p[1] * k])); }
  ink.width = $('cv').width; ink.height = $('cv').height; paint(); marks();
});
const pos = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * ink.width / r.width, (e.clientY - r.top) * ink.height / r.height]; };
$('tool').onchange = () => ink.classList.toggle('on', !!$('tool').value);
ink.onpointerdown = e => {
  const s = { tool: $('tool').value, color: $('color').value, pts: [pos(e)] };
  if (s.tool === 'type') { s.text = prompt('Teks yang ditambahkan'); if (!s.text) return; } else { live = s; ink.setPointerCapture(e.pointerId); }
  strokes.push(s); paint();
};
ink.onpointermove = e => { if (live) { live.pts.push(pos(e)); paint(); } };
ink.onpointerup = ink.onpointercancel = () => live = null;
on('undo', () => { strokes.pop(); paint(); });
on('saveedit', async () => {
  const { pdf, page, cur } = state(); if (!pdf || !strokes.length) return toast('Belum ada coretan');
  const out = await PDFDocument.load(await cur.blob.arrayBuffer()), p = out.getPage(page - 1);
  const rotated = p.getRotation().angle % 360, view = (await pdf.getPage(page)).view;
  if (rotated) return toast('Halaman yang diputar belum bisa diedit');
  const img = await out.embedPng(ink.toDataURL());
  p.drawImage(img, { x: view[0], y: view[1], width: view[2] - view[0], height: view[3] - view[1] });
  await save(await out.save(), cur.name.replace(/\.pdf$/i, '') + ' (edit)', 'edit'); strokes = []; paint(); toast('Tersimpan sebagai file baru');
});

// Kompres
on('compress', async () => {
  const ids = [...document.querySelectorAll('#pick input:checked')].map(i => i.value);
  if (ids.length !== 1) return toast('Centang tepat 1 dokumen');
  if (!confirm('Halaman akan menjadi gambar, teks tidak bisa dicari lagi. Lanjutkan?')) return;
  const d = state().docs.find(d => d.id === ids[0]);
  const { getDocument } = await import('./libraries/pdf.min.mjs');
  const pdf = await getDocument({ data: await d.blob.arrayBuffer(), isEvalSupported: false }).promise, out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    const { c, v } = await renderPage(pdf, i, 1.3), img = await out.embedJpg(c.toDataURL('image/jpeg', .65));
    const size = [v.width / 1.3, v.height / 1.3];
    out.addPage(size).drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
  }
  await pdf.destroy();
  const data = await out.save(), kb = n => Math.round(n / 1024) + ' KB';
  if (data.length >= d.blob.size) return toast(`Tidak bisa diperkecil (${kb(d.blob.size)} menjadi ${kb(data.length)}). Tidak disimpan.`);
  await save(data, d.name.replace(/\.pdf$/i, '') + ' (kompres)', 'edit'); toast(`Berhasil: ${kb(d.blob.size)} menjadi ${kb(data.length)}`);
});

// Backup dan restore
const toURL = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
on('backup', async () => {
  const docs = await Promise.all((await all()).map(async d => ({ ...d, blob: await toURL(d.blob) })));
  download(new Blob([JSON.stringify({ app: 'kirana', docs, notes: read() })], { type: 'application/json' }), 'kirana-backup.json');
});
$('restore').onchange = safe(async e => {
  const data = JSON.parse(await e.target.files[0].text()); e.target.value = '';
  if (data.app !== 'kirana') throw new Error('Bukan file backup Kirana');
  for (const d of data.docs) {
    if (!d.blob.startsWith('data:application/pdf;base64,')) continue;
    await put({ ...d, blob: await (await fetch(d.blob)).blob() });
  }
  write(merge(read(), data.notes)); await refresh(); toast('Data dipulihkan');
});
draw();
