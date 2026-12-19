// Texterkennung für Belegfotos (Tesseract.js). Alle Dateien liegen in vendor/ocr/ und werden
// nach dem ersten Laden offline aus dem Zwischenspeicher genommen. Fotos verlassen das Gerät nicht.
import { parseReceiptText } from './calc.js';

const BASE = new URL('vendor/ocr/', location.href).href;
// SIMD-Unterstützung prüfen (wie wasm-feature-detect), danach die passende Programmdatei wählen
const SIMD = (() => {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch { return false; }
})();
const CORE = `tesseract-core-${SIMD ? 'simd-' : ''}lstm.wasm.js`;

/** Dateien, die für die Texterkennung gebraucht werden (für den Offline-Zwischenspeicher). */
export const OCR_FILES = ['tesseract.esm.min.js', 'worker.min.js', CORE, 'deu.traineddata.gz'].map((f) => BASE + f);

/** Name des Zwischenspeichers (wie in sw.js). */
export const OCR_CACHE = 'reisekosten-ocr-7.0.0';

let workerPromise = null;
function getWorker() {
  if (!workerPromise) {
    workerPromise = import('./vendor/ocr/tesseract.esm.min.js')
      .then((m) => (m.default || m).createWorker('deu', 1, {
        workerPath: BASE + 'worker.min.js',
        corePath: BASE + CORE,
        langPath: BASE.replace(/\/$/, ''),
        gzip: true,
        workerBlobURL: false,
        cacheMethod: 'none',
      }))
      .catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

/** Erkennt Betrag und Datum auf einem Belegfoto (Blob). Liefert { amount, date } oder wirft. */
export async function readReceipt(blob) {
  const worker = await getWorker();
  const { data } = await worker.recognize(blob);
  return parseReceiptText(data.text);
}

/** Lädt die Dateien einmal vorab, damit die Erkennung später auch ohne Netz funktioniert. */
export function prefetchOcr() {
  if (!navigator.onLine || !('caches' in window)) return;
  caches.open(OCR_CACHE).then(async (c) => {
    for (const url of OCR_FILES) {
      if (!(await c.match(url))) await fetch(url).then((r) => r.ok && c.put(url, r)).catch(() => {});
    }
  }).catch(() => {});
}
