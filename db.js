// Speicherung auf dem Gerät (IndexedDB): Reisen als Datensätze, Fotos/Unterschrift als Bilddateien.
import { normalizeTrip } from './calc.js';

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('reisekosten', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('trips')) d.createObjectStore('trips', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Speichern abgebrochen'));
  }));
}

const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function loadAll() {
  const list = await tx('trips', 'readonly', (s) => req2p(s.getAll()));
  return (list || []).map(normalizeTrip).sort((a, b) =>
    (b.startDate || '').localeCompare(a.startDate || '') || (b.createdAt || 0) - (a.createdAt || 0));
}

export const saveTrip = (trip) => tx('trips', 'readwrite', (s) => { s.put(trip); });

export async function deleteTrip(trip) {
  await tx('trips', 'readwrite', (s) => { s.delete(trip.id); });
  const names = [...trip.receipts.map((r) => r.photoFile), trip.signatureFile].filter(Boolean);
  await tx('files', 'readwrite', (s) => { names.forEach((n) => s.delete(n)); });
}

export const putFile = (name, blob) => tx('files', 'readwrite', (s) => { s.put(blob, name); });
export const getFile = (name) => (name ? tx('files', 'readonly', (s) => req2p(s.get(name))) : Promise.resolve(null));
export const deleteFile = (name) => (name ? tx('files', 'readwrite', (s) => { s.delete(name); }) : Promise.resolve());

export function newFileName(prefix, ext) {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${p(d.getMilliseconds(), 3)}`;
  return `${prefix}_${stamp}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
}

/** Bittet den Browser, die Daten dauerhaft zu behalten (nicht automatisch zu löschen). */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* egal */ }
}

// ------------------------------------------------------------------ Datensicherung
const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

/** Alle Reisen samt Fotos und Unterschriften als eine Datei. */
export async function exportBackup() {
  const trips = await loadAll();
  const files = {};
  for (const t of trips) {
    for (const n of [...t.receipts.map((r) => r.photoFile), t.signatureFile].filter(Boolean)) {
      const b = await getFile(n);
      if (b) files[n] = await blobToDataUrl(b);
    }
  }
  return new Blob([JSON.stringify({ app: 'reisekosten', version: 1, created: new Date().toISOString(), trips, files })], { type: 'application/json' });
}

/** Liest eine Sicherung ein; vorhandene Reisen mit gleicher Kennung werden ersetzt. Gibt die Anzahl zurück. */
export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'reisekosten' || !Array.isArray(data.trips)) throw new Error('Keine Sicherungsdatei dieser App');
  for (const [name, url] of Object.entries(data.files || {})) {
    if (!/^[\w.-]+$/.test(name) || !/^data:image\/(jpeg|png);base64,/.test(url)) continue;
    const [head, b64] = url.split(',');
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
    await putFile(name, blob);
  }
  for (const t of data.trips) if (t && typeof t.id === 'string') await saveTrip(normalizeTrip(t));
  return data.trips.length;
}
