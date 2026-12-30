const db = new Promise((ok, no) => {
  const r = indexedDB.open('kirana-pdf-master', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run(mode, fn) {
  const d = await db;
  return new Promise((ok, no) => {
    const t = d.transaction('docs', mode), req = fn(t.objectStore('docs'));
    t.oncomplete = () => ok(req.result); t.onerror = t.onabort = () => no(t.error);
  });
}
export const all = () => run('readonly', s => s.getAll());
export const put = doc => run('readwrite', s => s.put(doc));
export const del = id => run('readwrite', s => s.delete(id));
