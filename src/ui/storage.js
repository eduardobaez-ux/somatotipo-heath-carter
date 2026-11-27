// Browser persistence: IndexedDB (large samples), migrating once from the v0.1 localStorage key.
// SPDX-License-Identifier: MIT
const DB = 'somatotipo', STORE = 'kv', KEY = 'project', LEGACY = 'somatotipo.v1';

function open() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), st = t.objectStore(STORE);
    const rq = fn(st);
    t.oncomplete = () => { db.close(); res(rq?.result); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}

/** @returns {Promise<string|null>} serialized project text */
export async function loadStored() {
  try {
    const v = await tx('readonly', st => st.get(KEY));
    if (v) return v;
  } catch { /* IndexedDB unavailable (private mode): fall back */ }
  return localStorage.getItem(LEGACY);
}

let timer = null, pending = null;
/** Debounced save of the serialized project. */
export function saveStored(text) {
  pending = text;
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}
export async function flush() {
  if (pending == null) return;
  const text = pending; pending = null;
  try { await tx('readwrite', st => st.put(text, KEY)); localStorage.removeItem(LEGACY); }
  catch { try { localStorage.setItem(LEGACY, text); } catch { /* quota exceeded: keep in memory only */ } }
}
addEventListener('pagehide', flush);
