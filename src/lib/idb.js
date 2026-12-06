// A small key-value store in IndexedDB: the copy of the site kept on this device for reading
// without network. Pictures make it too large for localStorage. When IndexedDB is unavailable (a
// private window, an old webview), reads come back empty and writes are skipped.
const NAME = 'drydock', STORE = 'kv';
let opening = null;

function open() {
  if (!opening) {
    opening = new Promise((resolve) => {
      try {
        const r = indexedDB.open(NAME, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(null);
        r.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }
  return opening;
}

function run(mode, fn) {
  return open().then((db) => new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const q = fn(db.transaction(STORE, mode).objectStore(STORE));
      q.onsuccess = () => resolve(q.result === undefined ? null : q.result);
      q.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  }));
}

export const kvGet = (key) => run('readonly', (s) => s.get(key));
export const kvSet = (key, value) => run('readwrite', (s) => s.put(value, key));
export const kvDel = (key) => run('readwrite', (s) => s.delete(key));
