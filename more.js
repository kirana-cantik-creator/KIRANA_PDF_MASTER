import { save, toast, safe, show, download, go, state } from './app.js';
import { getDocument } from './libraries/pdf.min.mjs';
const { PDFDocument } = PDFLib;
const $ = id => document.getElementById(id);
const base = n => n.replace(/\.pdf$/i, '');

async function draw(pdf, n, scale, c = document.createElement('canvas')) {
  const p = await pdf.getPage(n), v = p.getViewport({ scale });
  c.width = v.width; c.height = v.height;
  await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
  return c;
}
let busy = Promise.resolve();
function second() {
  busy = busy.then(safe(async () => {
    const { pdf, page } = state(), c = $('cv2');
    c.hidden = !$('two').checked || !pdf || page >= pdf.numPages;
    if (!c.hidden) await draw(pdf, page + 1, 1, c);
  }));
}
$('two').onchange = second;
document.addEventListener('rendered', second);
let thumbDoc;
document.addEventListener('rendered', () => { if (state().pdf !== thumbDoc) $('th').replaceChildren(); });
$('thumbs').onclick = safe(async () => {
  const { pdf } = state(); if (!pdf) return;
  thumbDoc = pdf; $('th').replaceChildren();
  for (let i = 1; i <= Math.min(pdf.numPages, 50) && state().pdf === pdf; i++) {
    const c = await draw(pdf, i, .15); c.title = 'Halaman ' + i; c.onclick = safe(() => go(i)); $('th').append(c);
  }
});
$('form').onclick = safe(async () => {
  const { cur } = state(); if (!cur) return;
  const out = await PDFDocument.load(await cur.blob.arrayBuffer()), fields = out.getForm().getFields();
  if (!fields.length) return toast('PDF ini tidak punya formulir');
  for (const f of fields) {
    if (f.setText) { const v = prompt(f.getName(), f.getText() || ''); if (v !== null) f.setText(v); }
    else if (f.check) confirm(`Centang ${f.getName()}?`) ? f.check() : f.uncheck();
    else if (f.select) { const v = prompt(`${f.getName()}: ${f.getOptions().join(', ')}`); if (f.getOptions().includes(v)) f.select(v); }
  }
  await save(await out.save(), base(cur.name) + ' (terisi)', 'edit'); toast('Formulir disimpan sebagai file baru');
});

document.querySelectorAll('[data-m]').forEach(b => b.onclick = safe(async () => {
  const t = b.dataset.m, sel = [...document.querySelectorAll('#pick input:checked')];
  if (sel.length !== 1) return toast('Centang tepat 1 dokumen');
  const d = state().docs.find(d => d.id === sel[0].value), name = base(d.name);
  if (['unlock', 'jpg', 'html'].includes(t)) {
    const task = getDocument({ data: await d.blob.arrayBuffer(), isEvalSupported: false });
    task.onPassword = give => { const p = prompt('Sandi PDF'); if (p === null) task.destroy(); else give(p); };
    const pdf = await task.promise;
    if (t === 'html') {
      let body = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const items = (await (await pdf.getPage(i)).getTextContent()).items;
        const s = items.map(x => x.str + (x.hasEOL ? '\n' : '')).join('').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        body += `<h2>Halaman ${i}</h2><pre style="white-space:pre-wrap">${s}</pre>`;
      }
      download(new Blob(['<!doctype html><meta charset="utf-8">' + body], { type: 'text/html' }), name + '.html');
    } else if (t === 'jpg') {
      const zip = new JSZip();
      for (let i = 1; i <= pdf.numPages; i++) zip.file(`halaman-${i}.jpg`, (await draw(pdf, i, 1.5)).toDataURL('image/jpeg', .9).split(',')[1], { base64: true });
      download(await zip.generateAsync({ type: 'blob' }), name + '-jpg.zip');
    } else {
      const out = await PDFDocument.create();
      for (let i = 1; i <= pdf.numPages; i++) {
        const c = await draw(pdf, i, 2), img = await out.embedJpg(c.toDataURL('image/jpeg', .9)), w = c.width / 2, h = c.height / 2;
        out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
      }
      await save(await out.save(), name + ' (tanpa sandi)', 'edit'); toast('Tersimpan sebagai salinan gambar tanpa sandi');
    }
    return pdf.destroy();
  }
  let out = await PDFDocument.load(await d.blob.arrayBuffer());
  const total = out.getPageCount();
  if (t === 'order') {
    const s = prompt(`Urutan halaman baru (1-${total}). Ulangi nomor untuk menggandakan, contoh 3,1,1,2`);
    if (!s) return;
    const ids = s.split(',').map(n => Number(n) - 1);
    if (ids.some(i => !Number.isInteger(i) || i < 0 || i >= total)) return toast('Nomor halaman tidak valid');
    const src = out; out = await PDFDocument.create();
    for (const i of ids) out.addPage((await out.copyPages(src, [i]))[0]);
  } else if (t === 'blank') {
    const s = prompt(`Sisipkan setelah halaman (0-${total})`, total); if (s === null) return;
    const n = Math.max(0, Math.min(total, Math.floor(+s) || 0)), { width, height } = out.getPage(Math.max(0, n - 1)).getSize();
    out.insertPage(n, [width, height]);
  } else out.getPages().forEach(p => { const c = p.getCropBox(); p.setCropBox(c.x + c.width * .05, c.y + c.height * .05, c.width * .9, c.height * .9); });
  await save(await out.save(), name + ' (hasil)', 'edit'); show('home'); toast('Selesai');
}));

$('office').onchange = safe(async e => {
  const f = e.target.files[0]; if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const tags = (node, name) => [...node.getElementsByTagName(name)];
  let out = '';
  if (ext === 'txt') out = await f.text();
  else if (ext.startsWith('htm')) {
    const doc = new DOMParser().parseFromString(await f.text(), 'text/html');
    doc.querySelectorAll('script,style').forEach(n => n.remove());
    doc.querySelectorAll('p,div,li,tr,h1,h2,h3,br').forEach(n => n.append('\n'));
    out = doc.body.textContent;
  } else {
    const zip = await JSZip.loadAsync(f);
    const files = re => Object.keys(zip.files).filter(n => re.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const get = async n => xml(await zip.file(n).async('string'));
    if (ext === 'docx') out = tags(await get('word/document.xml'), 'w:p').map(p => tags(p, 'w:t').map(t => t.textContent).join('')).join('\n');
    if (ext === 'pptx') for (const n of files(/^ppt\/slides\/slide\d+\.xml$/)) out += tags(await get(n), 'a:p').map(p => tags(p, 'a:t').map(t => t.textContent).join('')).join('\n') + '\n\n';
    if (ext === 'xlsx') {
      const shared = zip.file('xl/sharedStrings.xml') ? tags(await get('xl/sharedStrings.xml'), 'si').map(s => tags(s, 't').map(t => t.textContent).join('')) : [];
      for (const n of files(/^xl\/worksheets\/sheet\d+\.xml$/)) out += tags(await get(n), 'row').map(r => tags(r, 'c').map(c => {
        const v = tags(c, 'v')[0]?.textContent ?? tags(c, 't')[0]?.textContent ?? '';
        return c.getAttribute('t') === 's' ? shared[+v] : v;
      }).join(' | ')).join('\n') + '\n\n';
    }
  }
  $('ctext').value = out; $('cname').value = f.name.replace(/\.\w+$/, ''); e.target.value = '';
  toast('Teks diimpor. Periksa, lalu tekan Buat PDF.');
});

// Scan 4 sudut dengan koreksi perspektif
const sc = $('sc'), scans = [];
let bmp, pts = [];
const redraw = () => { const x = sc.getContext('2d'); x.drawImage(bmp, 0, 0, sc.width, sc.height); x.fillStyle = '#d6246e'; pts.forEach(p => { x.beginPath(); x.arc(...p, sc.width / 60, 0, 7); x.fill(); }); };
$('scan').onchange = safe(async e => {
  const f = e.target.files[0]; if (!f) return;
  bmp = await createImageBitmap(f); const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  sc.width = bmp.width * k; sc.height = bmp.height * k; pts = []; redraw(); e.target.value = '';
});
function solve(m) {
  for (let i = 0; i < 8; i++) {
    let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) throw new Error('Sudut tidak valid, foto ulang');
    for (let r = 0; r < 8; r++) if (r !== i) { const q = m[r][i] / m[i][i]; for (let c = i; c < 9; c++) m[r][c] -= q * m[i][c]; }
  }
  return m.map((r, i) => r[8] / r[i]);
}
sc.onclick = safe(e => {
  if (!bmp || pts.length === 4) return;
  const r = sc.getBoundingClientRect();
  pts.push([(e.clientX - r.left) * sc.width / r.width, (e.clientY - r.top) * sc.height / r.height]); redraw();
  if (pts.length < 4) return;
  pts.length = 4;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = Math.round(Math.max(dist(pts[0], pts[1]), dist(pts[3], pts[2]))), H = Math.round(Math.max(dist(pts[0], pts[3]), dist(pts[1], pts[2])));
  const clean = document.createElement('canvas'); clean.width = sc.width; clean.height = sc.height;
  const cx = clean.getContext('2d'); cx.filter = $('filt').value; cx.drawImage(bmp, 0, 0, sc.width, sc.height);
  const src = cx.getImageData(0, 0, sc.width, sc.height).data;
  const h = solve([[0, 0], [W, 0], [W, H], [0, H]].flatMap(([u, v], i) => { const [x, y] = pts[i]; return [[u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]]; }));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const img = c.getContext('2d').createImageData(W, H);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const w = h[6] * u + h[7] * v + 1;
    const x = Math.max(0, Math.min(sc.width - 1, Math.round((h[0] * u + h[1] * v + h[2]) / w))), y = Math.max(0, Math.min(sc.height - 1, Math.round((h[3] * u + h[4] * v + h[5]) / w)));
    const s = (y * sc.width + x) * 4; img.data.set(src.subarray(s, s + 4), (v * W + u) * 4);
  }
  c.getContext('2d').putImageData(img, 0, 0);
  scans.push({ url: c.toDataURL('image/jpeg', .9), W, H });
  sc.width = W; sc.height = H; sc.getContext('2d').drawImage(c, 0, 0); bmp = null;
  $('scaninfo').textContent = `${scans.length} halaman siap. Foto lagi atau simpan.`;
});
$('scansave').onclick = safe(async () => {
  if (!scans.length) return toast('Belum ada hasil scan');
  const out = await PDFDocument.create();
  for (const s of scans) { const w = 595, h = 595 * s.H / s.W; out.addPage([w, h]).drawImage(await out.embedJpg(s.url), { x: 0, y: 0, width: w, height: h }); }
  await save(await out.save(), 'Scan ' + Date.now(), 'made'); scans.length = 0; $('scaninfo').textContent = 'Tersimpan di Dokumen.'; toast('Scan disimpan');
});
