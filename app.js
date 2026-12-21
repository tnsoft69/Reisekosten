// Oberfläche der Web-App (iPhone/iPad), Aufbau wie die Android-App.
import { html, render, useState, useEffect, useRef, useMemo } from './vendor/preact-htm.js';
import * as C from './calc.js';
import { GERMAN_CITIES, FOREIGN_CITIES } from './data.js';
import * as DB from './db.js';
import { exportPdf, previewPages, pdfFileName } from './pdf.js';
import { readReceipt, prefetchOcr } from './ocr.js';

const { Money, Dates, POSITIONS, POSITION_KEYS, VEHICLES } = C;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

// ------------------------------------------------------------------ Hilfen

/** Hinweis, wenn das eingegebene Land nicht in der Ländertabelle steht. */
function luxHint(trip) {
  const lux = C.findForeign(trip.rateYear, 'Luxemburg');
  if (!lux) return `Für ${trip.rateYear} ist keine Ländertabelle hinterlegt. Bitte den Betrag lt. BMF-Tabelle in Punkt 2 eintragen.`;
  return `„${trip.country}“ steht nicht in der Ländertabelle ${trip.rateYear}. Bitte Schreibweise prüfen oder einen Vorschlag wählen. `
    + `Für Länder, die das BMF nicht aufführt, gilt der Satz für Luxemburg (${Money.format(lux.large)} € / ${Money.format(lux.small)} €).`;
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3500);
}

/** Verkleinert ein Foto (max. 2000 px, JPEG), damit der Speicher auf dem Gerät reicht. */
async function shrinkPhoto(file) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}

/** Teilen-Menü bzw. Download. Muss direkt aus einem Fingertipp heraus aufgerufen werden (iOS). */
function shareFile(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    // Nur die Datei teilen: Ein zusätzlicher Titel wird von iOS teils als eigener Text oder als Name verwendet
    return navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') toast(`Teilen fehlgeschlagen: ${e.message}`); });
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return Promise.resolve();
}

/**
 * PDF erstellen, Datenschutz-Hinweis zeigen und erst nach Bestätigung teilen/speichern.
 * Liefert [Dialog, start(trip, onShared)].
 */
function usePdfShare() {
  const [state, setState] = useState(null); // { trip, file, error, onShared }
  /** Liefert false (und zeigt einen Hinweis), wenn Pflichtfelder fehlen. */
  const start = (trip, onShared) => {
    const missing = C.missingRequired(trip);
    if (missing.length) { setState({ missing }); return false; }
    const job = { trip, file: null, error: null, onShared };
    setState(job);
    exportPdf(trip)
      .then((blob) => setState((s) => (s && s.trip === trip ? { ...s, file: new File([blob], pdfFileName(trip), { type: 'application/pdf' }) } : s)))
      .catch((e) => setState((s) => (s && s.trip === trip ? { ...s, error: e.message } : s)));
    return true;
  };
  const close = () => setState(null);
  if (state?.missing) return [html`<${MissingDialog} missing=${state.missing} onClose=${close} />`, start];
  const dialog = state && html`<${Modal} title="Hinweis zum Datenschutz" onClose=${close}
    actions=${html`<button class="text" onClick=${close}>Abbrechen</button>
      <button class="primary" disabled=${!state.file} onClick=${() => {
        const { file, trip, onShared } = state;
        close();
        shareFile(file);
        onShared?.();
      }}>${state.file ? 'Verstanden – PDF speichern/teilen' : 'PDF wird erstellt …'}</button>`}>
    <p>Die Reisekostenabrechnung enthält <b>personenbezogene Daten</b> (z. B. Name, Reisedaten, Belege und Unterschrift).</p>
    <p>Der Versand über das Internet, etwa per E-Mail oder Messenger, ist <b>nicht sicher</b>. Unbefugte könnten die Daten mitlesen.</p>
    <p>Sie sind selbst dafür verantwortlich, wie und an wen Sie die Datei weitergeben.</p>
    ${state.error && html`<p class="err">PDF-Export fehlgeschlagen: ${state.error}</p>`}
    <p class="small muted">Dateiname: ${pdfFileName(state.trip)}</p>
  </${Modal}>`;
  return [dialog, start];
}

/** Hinweis-Fenster, wenn Pflichtfelder fehlen. */
function MissingDialog({ missing, onClose }) {
  return html`<${Modal} title="Pflichtfelder fehlen" onClose=${onClose}
    actions=${html`<button class="primary" onClick=${onClose}>OK</button>`}>
    <p>Die Reise kann erst abgeschlossen bzw. als PDF erstellt werden, wenn alle Pflichtfelder ausgefüllt sind. Bitte noch ausfüllen:</p>
    <ul class="missing">${missing.map((m) => html`<li><b>${m}</b></li>`)}</ul>
  </${Modal}>`;
}

function useBlobUrl(name) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u = null, alive = true;
    setUrl(null);
    if (name) DB.getFile(name).then((b) => { if (alive && b) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [name]);
  return url;
}

const Icon = ({ n }) => html`<span class="ico" aria-hidden="true">${n}</span>`;

// ------------------------------------------------------------------ Eingabefelder

function NumberField({ label, value, onValue, suffix = '€', inputmode = 'decimal', format = Money.format }) {
  const plain = (v) => (v === 0 ? '' : format(v));
  const [text, setText] = useState(plain(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(plain(value)); }, [value]);
  const bad = Money.parse(text) == null;
  return html`<label class="field ${bad ? 'error' : ''}">
    <span class="lbl">${label}</span>
    <span class="row"><input inputmode=${inputmode} value=${text} placeholder=${format(0)}
      onFocus=${() => { focused.current = true; }}
      onBlur=${() => { focused.current = false; setText(plain(value)); }}
      onInput=${(e) => { setText(e.target.value); const v = Money.parse(e.target.value); if (v != null) onValue(Money.round(v)); }} />
      ${suffix && html`<span class="suffix">${suffix}</span>`}</span>
  </label>`;
}

function IntField({ label, value, onValue, suffix }) {
  const [text, setText] = useState(value ? String(value) : '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ? String(value) : ''); }, [value]);
  return html`<label class="field">
    <span class="lbl">${label}</span>
    <span class="row"><input inputmode="numeric" pattern="[0-9]*" value=${text} placeholder="0"
      onFocus=${() => { focused.current = true; }}
      onBlur=${() => { focused.current = false; setText(value ? String(value) : ''); }}
      onInput=${(e) => { const t = e.target.value.replace(/[^0-9]/g, ''); setText(t); onValue(t ? Math.min(999, parseInt(t, 10)) : 0); }} />
      ${suffix && html`<span class="suffix">${suffix}</span>`}</span>
  </label>`;
}

function TextField({ label, value, onValue, caps, error, help, required, autocap = 'sentences' }) {
  const empty = required && !(value || '').trim();
  return html`<label class="field ${error ? 'error' : ''} ${empty ? 'required-empty' : ''}">
    <span class="lbl">${label}</span>
    <input value=${value} autocapitalize=${caps ? 'characters' : autocap}
      onInput=${(e) => onValue(caps ? e.target.value.toUpperCase() : e.target.value)} />
    ${help && html`<span class="help">${help}</span>`}
  </label>`;
}

function DateField({ label, value, onValue }) {
  return html`<label class="field"><span class="lbl">${label}</span>
    <input type="date" value=${value} onChange=${(e) => onValue(e.target.value)} /></label>`;
}

function TimeField({ label, value, onValue }) {
  return html`<label class="field"><span class="lbl">${label}</span>
    <input type="time" value=${value} onChange=${(e) => onValue(e.target.value)} /></label>`;
}

function SuggestField({ label, value, onValue, onPick, suggestions }) {
  const [open, setOpen] = useState(false);
  const list = open ? suggestions(value) : [];
  return html`<div class="field suggest">
    <label><span class="lbl">${label}</span>
    <input value=${value} autocomplete="off"
      onFocus=${() => setOpen(true)}
      onBlur=${() => setTimeout(() => setOpen(false), 200)}
      onInput=${(e) => { onValue(e.target.value); setOpen(true); }} /></label>
    ${list.length > 0 && html`<ul class="suggestions">
      ${list.map((s) => html`<li onMouseDown=${(e) => e.preventDefault()} onClick=${() => { (onPick || onValue)(s); setOpen(false); }}>${s}</li>`)}
    </ul>`}
  </div>`;
}

function Chips({ options, value, onChange }) {
  return html`<div class="chips">${options.map(([k, l]) =>
    html`<button type="button" class="chip ${value === k ? 'on' : ''}" onClick=${() => onChange(k)}>${l}</button>`)}</div>`;
}

const Section = ({ title, icon, children }) => html`<section class="card">
  <h2><${Icon} n=${icon} /> ${title}</h2>${children}</section>`;
const Sub = ({ children }) => html`<h3 class="sub">${children}</h3>`;
const Hint = ({ children, warn }) => html`<p class="hint ${warn ? 'warn' : ''}">${children}</p>`;
const AmountLine = ({ label, amount, bold, negative }) => html`<div class="amount ${bold ? 'bold' : ''}">
  <span>${label}</span><span>${negative && amount !== 0 ? '– ' : ''}${Money.format(amount)} €</span></div>`;
const Subtotal = ({ amount, label = 'Zwischensumme' }) => html`<div class="subtotal"><${AmountLine} label=${label} amount=${amount} bold /></div>`;

function Modal({ title, onClose, children, actions, wide }) {
  return html`<div class="modal-bg" onClick=${(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
    <div class="modal ${wide ? 'wide' : ''}" role="dialog">
      ${title && html`<h2>${title}</h2>`}
      <div class="modal-body">${children}</div>
      ${actions && html`<div class="modal-actions">${actions}</div>`}
    </div></div>`;
}

// ------------------------------------------------------------------ Liste

function BackupDialog({ onClose, onImported }) {
  const fileRef = useRef();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  // Sicherung vorbereiten, dann per Fingertipp teilen (iOS verlangt den Tipp direkt vor dem Teilen)
  const prepare = async () => {
    setBusy(true);
    try {
      const blob = await DB.exportBackup();
      setFile(new File([blob], `Reisekosten-Komplettsicherung_${Dates.display(Dates.today())}.json`, { type: 'application/json' }));
    } catch (e) { toast(`Sicherung fehlgeschlagen: ${e.message}`); }
    setBusy(false);
  };
  const load = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true);
    try { const n = await DB.importBackup(f); toast(`${n} Abrechnung(en) wiederhergestellt`); onImported(); onClose(); }
    catch (err) { toast(`Wiederherstellen fehlgeschlagen: ${err.message}`); }
    setBusy(false);
  };
  return html`<${Modal} title="Komplettsicherung" onClose=${onClose} actions=${html`<button class="text" onClick=${onClose}>Schließen</button>`}>
    <p class="hint">Sichert alle Abrechnungen mit Belegfotos und Unterschriften in einer Datei. Speichern Sie sie z. B. in „Dateien“ oder iCloud Drive. Damit lassen sich die Daten wiederherstellen oder auf ein neues Gerät übertragen.</p>
    <p class="hint">Die Datei enthält personenbezogene Daten. Bitte sicher aufbewahren und nicht unverschlüsselt per E-Mail versenden.</p>
    ${file
      ? html`<button class="primary full" onClick=${() => shareFile(file, 'Reisekosten-Komplettsicherung')}>Sicherung speichern/teilen</button>
          <p class="small muted">${file.name} · ${(file.size / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB</p>`
      : html`<button class="primary full" disabled=${busy} onClick=${prepare}>${busy ? 'Bitte warten …' : 'Komplettsicherung erstellen'}</button>`}
    <button class="outline full" disabled=${busy} onClick=${() => setConfirmRestore(true)}>Sicherung wiederherstellen</button>
    <input ref=${fileRef} type="file" accept="application/json,.json" hidden onChange=${load} />
    ${confirmRestore && html`<${Modal} title="Sicherung wiederherstellen?" onClose=${() => setConfirmRestore(false)}
      actions=${html`<button class="text" onClick=${() => setConfirmRestore(false)}>Abbrechen</button>
        <button class="primary" onClick=${() => { setConfirmRestore(false); fileRef.current.click(); }}>Datei auswählen</button>`}>
      <p>Die Abrechnungen aus der Sicherung werden übernommen. Abrechnungen, die es schon gibt, werden durch den Stand aus der Sicherung ersetzt. Andere Abrechnungen bleiben erhalten.</p>
    </${Modal}>`}
  </${Modal}>`;
}

const APP_VERSION = '1.14';

function InfoDialog({ onClose }) {
  return html`<${Modal} title="Hinweise" onClose=${onClose} actions=${html`<button class="primary" onClick=${onClose}>Verstanden</button>`}>
    <h3 class="sub">Wo sind meine Daten gespeichert?</h3>
    <p>Alle Abrechnungen, Belegfotos und Unterschriften werden <b>ausschließlich auf diesem Gerät</b> gespeichert.
      Es gibt kein Benutzerkonto und keinen Server. Die App überträgt keine Daten ins Internet.</p>
    <p>Daten verlassen das Gerät nur, wenn Sie selbst ein PDF teilen oder eine Sicherung erstellen.</p>
    <h3 class="sub">Bitte beachten</h3>
    <ul class="info">
      <li>Wird die App vom Home-Bildschirm gelöscht, löscht iOS auch alle Daten.</li>
      <li>Safari und die App auf dem Home-Bildschirm haben getrennte Speicher. Starten Sie die App immer über das Symbol auf dem Home-Bildschirm.</li>
      <li>Erstellen Sie regelmäßig eine Komplettsicherung (Knopf unten in der Übersicht oder Symbol ⛁ oben rechts), z. B. in „Dateien“ oder iCloud Drive. Damit können Sie die Daten auch auf ein neues Gerät übertragen.</li>
    </ul>
    <p class="copyright">Version ${APP_VERSION} · © ${new Date().getFullYear()} tnSoft</p>
  </${Modal}>`;
}

/** Öffnet das PDF einer Reise in einem neuen Fenster (Anzeige des Browsers). */
function openPdf(trip) {
  const missing = C.missingRequired(trip);
  if (missing.length) { toast(`Bitte zuerst Pflichtfeld ausfüllen: ${missing.join(', ')}`); return; }
  // Fenster sofort öffnen (sonst blockiert der Browser), Inhalt folgt nach dem Erstellen
  const w = window.open('', '_blank');
  if (w) w.document.title = 'PDF wird erstellt …';
  exportPdf(trip).then((blob) => {
    const url = URL.createObjectURL(new File([blob], pdfFileName(trip), { type: 'application/pdf' }));
    if (w) w.location.href = url; else location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
  }).catch((e) => { if (w) w.close(); toast(`PDF-Export fehlgeschlagen: ${e.message}`); });
}

function TripList({ trips, onOpen, onNew, onDelete, onReload, onReceived, onPreview }) {
  const [toDelete, setToDelete] = useState(null);
  const [pdfDialog, startPdf] = usePdfShare();
  // Start: „In Bearbeitung“; „Archiv“ = fertiggestellte Abrechnungen
  const [tab, setTab] = useState(() => sessionStorage.getItem('tab') || 'open');
  const chooseTab = (t) => { sessionStorage.setItem('tab', t); setTab(t); };
  const openTrips = trips.filter((t) => !t.completedAt), archived = trips.filter((t) => t.completedAt);
  const shown = tab === 'archive' ? archived : openTrips;
  const [backup, setBackup] = useState(false);
  const [info, setInfo] = useState(() => !localStorage.getItem('infoSeen'));
  const closeInfo = () => { localStorage.setItem('infoSeen', '1'); setInfo(false); };
  return html`<div class="screen">
    <header class="bar"><h1>Reisekostenabrechnungen</h1>
      <button class="icon-btn info-btn" aria-label="Hinweise" onClick=${() => setInfo(true)}>ⓘ</button>
      <button class="icon-btn" aria-label="Komplettsicherung" onClick=${() => setBackup(true)}>⛁</button></header>
    ${info && html`<${InfoDialog} onClose=${closeInfo} />`}
    ${backup && html`<${BackupDialog} onClose=${() => setBackup(false)} onImported=${onReload} />`}
    <nav class="tabs" role="tablist">
      <button role="tab" class=${tab === 'open' ? 'on' : ''} aria-selected=${tab === 'open'} onClick=${() => chooseTab('open')}>✎ In Bearbeitung (${openTrips.length})</button>
      <button role="tab" class=${tab === 'archive' ? 'on' : ''} aria-selected=${tab === 'archive'} onClick=${() => chooseTab('archive')}>🗄 Archiv (${archived.length})</button>
    </nav>
    <main class="content">
      ${shown.length === 0 && html`<p class="empty">${tab === 'archive'
        ? html`Noch keine fertiggestellten Abrechnungen.<br/>Mit „Fertigstellen“ kommt eine Abrechnung ins Archiv.`
        : archived.length ? html`Keine Abrechnung in Bearbeitung.<br/>Mit „Neue Reise“ eine Reisekostenabrechnung anlegen; fertige stehen im Archiv.`
        : html`Noch keine Abrechnungen.<br/>Mit „Neue Reise“ eine Reisekostenabrechnung anlegen.`}</p>`}
      ${shown.map((t) => {
        const s = C.summarize(t);
        const missing = POSITION_KEYS.filter((p) => C.missingReceipt(t, p)).length + C.receiptsWithoutPhoto(t);
        const ok = t.receipts.length > 0 && missing === 0;
        return html`<div class="card trip" key=${t.id} onClick=${() => onOpen(t.id)}>
          <div class="grow">
            <div class="title">${t.destination || '(ohne Reiseort)'}</div>
            ${t.purpose && html`<div>${t.purpose}</div>`}
            <div class="small">${Dates.display(t.startDate)} – ${Dates.display(t.endDate)}${t.costCenter ? ` · KSt. ${t.costCenter}` : ''}</div>
            <div class="small ${ok ? 'ok' : missing > 0 ? 'warnc' : ''}">${ok ? '✓' : missing > 0 ? '⚠' : '🧾'} ${t.receipts.length} Beleg(e)${missing > 0 ? ` · ${missing} fehlend` : ''}</div>
            <div class="medium">Auszahlung: ${Money.format(s.payout)} €</div>
            <div class="small ${t.completedAt ? 'ok' : 'muted'}">${t.completedAt ? `Fertiggestellt am ${Dates.display(t.completedAt)}` : 'In Bearbeitung'}</div>
            <label class="received ${t.paymentReceivedAt ? 'on' : ''}" onClick=${(e) => e.stopPropagation()}>
              <input type="checkbox" checked=${!!t.paymentReceivedAt}
                onChange=${(e) => onReceived(t.id, e.target.checked ? Dates.today() : '')} />
              ${t.paymentReceivedAt ? `Betrag erhalten am ${Dates.display(t.paymentReceivedAt)}` : 'Betrag erhalten'}
            </label>
            <div class="trip-actions" onClick=${(e) => e.stopPropagation()}>
              <button class="text small" onClick=${() => startPdf(t)}>⇪ Teilen</button>
              <button class="text small" onClick=${() => openPdf(t)}>📄 PDF</button>
              <button class="text small" onClick=${() => onPreview(t.id)}>👁 Vorschau</button>
              <button class="text small danger" onClick=${() => setToDelete(t)}>🗑 Löschen</button>
            </div>
          </div>
        </div>`;
      })}
      <button class="outline full backup-btn" onClick=${() => setBackup(true)}>⛁ Komplettsicherung</button>
      <p class="copyright">© ${new Date().getFullYear()} tnSoft</p>
    </main>
    <button class="fab" onClick=${onNew}>＋ Neue Reise</button>
    ${pdfDialog}
    ${toDelete && html`<${Modal} title="Abrechnung löschen?" onClose=${() => setToDelete(null)}
      actions=${html`<button class="text" onClick=${() => setToDelete(null)}>Abbrechen</button>
        <button class="text danger" onClick=${() => { onDelete(toDelete); setToDelete(null); }}>Löschen</button>`}>
      <p>„${toDelete.destination || 'ohne Reiseort'}“ wird samt aller Belegfotos gelöscht.</p>
    </${Modal}>`}
  </div>`;
}

// ------------------------------------------------------------------ Bearbeiten

function ReceiptStatus({ count, withoutPhoto, amount, onClick }) {
  let cls, txt;
  if (count > 0 && withoutPhoto === 0) { cls = 'ok'; txt = `✓ ${count === 1 ? '1 Beleg hinterlegt' : `${count} Belege hinterlegt`}`; }
  else if (count > 0) { cls = 'warnc'; txt = `⚠ ${count} Beleg(e), davon ${withoutPhoto} ohne Foto`; }
  else if (amount !== 0) { cls = 'err'; txt = '⊘ Kein Beleg hinterlegt'; }
  else { cls = 'muted'; txt = '○ Kein Beleg'; }
  return html`<span class="status ${cls}" onClick=${onClick}>${txt}</span>`;
}

function PositionField({ trip, position, label, set, onReceipts }) {
  const count = trip.receipts.filter((r) => r.position === position).length;
  const withoutPhoto = C.receiptsWithoutPhoto(trip, position);
  const sum = C.receiptSum(trip, position);
  const amount = C.amountOf(trip, position);
  const overridden = trip.amountOverrides[position] != null;
  return html`<div class="position">
    <div class="row-center">
      <div class="grow"><${NumberField} label=${label} value=${amount}
        onValue=${(v) => set((t) => ({ ...t, amountOverrides: { ...t.amountOverrides, [position]: v } }))} /></div>
      <button class="icon-btn cam ${count > 0 ? 'ok' : ''}" aria-label=${`Belege zu ${label}`} onClick=${() => onReceipts(position)}>
        📷${count > 0 && html`<span class="badge">${count}</span>`}</button>
    </div>
    <div class="row-center">
      <${ReceiptStatus} count=${count} withoutPhoto=${withoutPhoto} amount=${amount} onClick=${() => onReceipts(position)} />
      ${overridden && html`<button class="text small" onClick=${() => set((t) => { const o = { ...t.amountOverrides }; delete o[position]; return { ...t, amountOverrides: o }; })}>
        Belegsumme ${Money.format(sum)} € übernehmen</button>`}
    </div>
  </div>`;
}

/** Frage nach dem Hotel-Frühstück; onAnswer erhält die Anzahl der Frühstücke. */
function BreakfastQuestion({ trip, onAnswer }) {
  const nights = C.nightsOf(trip);
  const [count, setCount] = useState(nights);
  useEffect(() => setCount(nights), [nights]);
  const n = Math.min(count, nights);
  return html`<div>
    <p><b>War im Hotel Frühstück dabei?</b></p>
    <${Hint}>${nights === 1 ? '1 Übernachtung' : `${nights} Übernachtungen`}. Für jedes Frühstück, das der Arbeitgeber bezahlt, z. B. über die Hotelrechnung, wird die Verpflegungspauschale gekürzt.</${Hint}>
    ${nights > 1 && html`<${IntField} label="Anzahl Frühstücke" value=${n} suffix="×" onValue=${setCount} />`}
    <div class="row-center">
      <button class="outline" disabled=${n === 0} onClick=${() => onAnswer(n)}>Ja, ${n} × Frühstück</button>
      <button class="text" onClick=${() => onAnswer(0)}>Kein Frühstück</button>
    </div>
  </div>`;
}

function DaysRow({ label, days, rate, amount, unit = 'Tg.', onDays }) {
  return html`<div class="days-row">
    <div class="grow"><${IntField} label=${label} value=${days} onValue=${onDays} suffix=${unit} /></div>
    <div class="calc"><span class="muted">× ${Money.format(rate)} €</span><span>= ${Money.format(amount)} €</span></div>
  </div>`;
}

function ForeignLineEditor({ title, line, amount, rates, large, onChange, onTable }) {
  const names = (rates.length ? rates : C.foreignRates(C.LAST_VERIFIED_YEAR)).map((r) => r.displayName);
  return html`<div class="foreign">
    <${Sub}>${title}</${Sub}>
    <div class="row-center">
      <div class="grow"><${SuggestField} label="Land" value=${line.country}
        onValue=${(v) => onChange({ ...line, country: v })}
        onPick=${(name) => { const r = rates.find((x) => x.displayName === name); onChange(r ? { ...line, country: name, ratePerDay: large ? r.large : r.small } : { ...line, country: name }); }}
        suggestions=${(q) => C.suggest(q, [], names)} /></div>
      <button class="text" onClick=${onTable}>Tabelle</button>
    </div>
    <div class="two">
      <${IntField} label="Tage" value=${line.days} onValue=${(v) => onChange({ ...line, days: v })} suffix="Tg." />
      <${NumberField} label="Pauschbetrag" value=${line.ratePerDay} onValue=${(v) => onChange({ ...line, ratePerDay: v })} />
    </div>
    <${AmountLine} label="Betrag" amount=${amount} />
  </div>`;
}

function CountryPicker({ rates, source, onPick, onClose }) {
  const [q, setQ] = useState('');
  const list = rates.filter((r) => r.displayName.toLowerCase().includes(q.trim().toLowerCase()));
  return html`<${Modal} title="Land auswählen" onClose=${onClose} actions=${html`<button class="text" onClick=${onClose}>Schließen</button>`}>
    ${source ? html`<p class="hint">Quelle: ${source}</p>` : html`<p class="hint warn">Für dieses Jahr ist keine Ländertabelle hinterlegt.</p>`}
    <input class="search" placeholder="Suchen …" value=${q} onInput=${(e) => setQ(e.target.value)} />
    <ul class="pick">${list.map((r) => html`<li onClick=${() => onPick(r)}>
      <b>${r.displayName}</b><br/><span class="small muted">24 Std. ${Money.format(r.large)} € · An-/Abreise ${Money.format(r.small)} € · Übernachtung ${Money.format(r.lodging)} €</span></li>`)}</ul>
  </${Modal}>`;
}

function SignaturePad({ onDone, onClose }) {
  const ref = useRef();
  const strokes = useRef([]);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const c = ref.current;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * dpr; c.height = rect.height * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0D1B3E';
    let cur = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); cur = [pos(e)]; };
    const move = (e) => {
      if (!cur) return; e.preventDefault();
      const p = pos(e); const last = cur[cur.length - 1];
      ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
      cur.push(p);
    };
    const up = () => { if (cur && cur.length > 1) { strokes.current.push(cur); setCount(strokes.current.length); } cur = null; };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); };
  }, []);
  const clear = () => {
    const c = ref.current; const ctx = c.getContext('2d');
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.restore();
    strokes.current = []; setCount(0);
  };
  const done = () => {
    // Auf den benutzten Bereich zuschneiden, wie in der Android-App
    const pts = strokes.current.flat();
    const minX = Math.min(...pts.map((p) => p[0])) - 6, maxX = Math.max(...pts.map((p) => p[0])) + 6;
    const minY = Math.min(...pts.map((p) => p[1])) - 6, maxY = Math.max(...pts.map((p) => p[1])) + 6;
    const sc = 2;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round((maxX - minX) * sc)); out.height = Math.max(1, Math.round((maxY - minY) * sc));
    const ctx = out.getContext('2d');
    ctx.scale(sc, sc); ctx.translate(-minX, -minY);
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0D1B3E';
    strokes.current.forEach((s) => { ctx.beginPath(); ctx.moveTo(...s[0]); s.slice(1).forEach((p) => ctx.lineTo(...p)); ctx.stroke(); });
    out.toBlob((b) => onDone(b), 'image/png');
  };
  return html`<${Modal} title="Unterschrift" wide onClose=${onClose}
    actions=${html`<button class="text" onClick=${clear}>Löschen</button><button class="text" onClick=${onClose}>Abbrechen</button>
      <button class="primary" disabled=${count === 0} onClick=${done}>Übernehmen</button>`}>
    <div class="sigpad"><canvas ref=${ref}></canvas><div class="sigline">Hier mit dem Finger unterschreiben</div></div>
  </${Modal}>`;
}

function SignatureSection({ trip, onSigned, onRemove }) {
  const [drawing, setDrawing] = useState(false);
  const url = useBlobUrl(trip.signatureFile);
  return html`<${Section} title="Elektronische Signatur" icon="✍︎">
    ${trip.signatureFile ? html`
      <div class="sigview">${url && html`<img src=${url} alt="Unterschrift" />`}</div>
      <${Hint}>Unterschrieben am ${Dates.display(trip.signedAt)}. Die Unterschrift erscheint im PDF.</${Hint}>
      <div class="row-center"><button class="outline grow" onClick=${() => setDrawing(true)}>Neu unterschreiben</button>
        <button class="text" onClick=${onRemove}>Entfernen</button></div>`
    : html`<${Hint}>Mit dem Finger unterschreiben. Die Unterschrift wird mit Datum in das PDF übernommen.</${Hint}>
      <button class="outline full" onClick=${() => setDrawing(true)}>✍︎ Jetzt unterschreiben</button>`}
    ${drawing && html`<${SignaturePad} onClose=${() => setDrawing(false)} onDone=${(b) => { setDrawing(false); onSigned(b); }} />`}
  </${Section}>`;
}

function TripEdit({ trip, trips, set, onBack, onReceipts, onPreview }) {
  const [countryTarget, setCountryTarget] = useState(null);
  const [yearPicker, setYearPicker] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [askBreakfast, setAskBreakfast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expand3, setExpand3] = useState(false);
  const [expand4, setExpand4] = useState(false);

  const s = C.summarize(trip);
  const r = s.rates;
  const foreignRates = C.foreignRates(trip.rateYear);
  const foreignSource = C.foreignSource(trip.rateYear);
  const setAuto = (change) => set((t) => C.applyAutoDays(change(t)));
  const used = useMemo(() => trips.filter((t) => t.id !== trip.id).map((t) => t.destination).filter(Boolean), [trips, trip.id]);
  const tableNames = (foreignRates.length ? foreignRates : C.foreignRates(C.LAST_VERIFIED_YEAR)).map((x) => x.displayName);
  const counts = C.dayCounts(trip);

  const [pdfDialog, startPdf] = usePdfShare();
  // Nach einem Versuch, das PDF zu erstellen, werden leere Pflichtfelder rot markiert.
  const [showMissing, setShowMissing] = useState(false);
  const requiredOk = () => {
    if (!C.missingRequired(trip).length) return true;
    setShowMissing(true); startPdf(trip); // zeigt den Hinweis
    return false;
  };
  // Erstes leeres Pflichtfeld in den sichtbaren Bereich holen
  useEffect(() => { if (showMissing) document.querySelector('label.field.error input')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [showMissing]);
  const share = (t) => { if (!startPdf(t)) setShowMissing(true); };
  const finish = (current = trip) => {
    const done = { ...current, completedAt: Dates.today() };
    if (!startPdf(done, () => set((t) => ({ ...t, completedAt: done.completedAt })))) setShowMissing(true);
  };

  // Vor dem Fertigstellen: offene Frühstücksfrage, dann fehlende Signatur
  const signOrFinish = (current) => (current.signatureFile ? finish(current) : setConfirmFinish(true));

  const sd = Dates.parse(trip.startDate), ed = Dates.parse(trip.endDate);
  const oneDay = sd != null && sd === ed;
  const multiDay = sd != null && ed != null && ed > sd;
  const showDomCut = !trip.abroad || trip.breakfastsDomestic + trip.lunchDinnersDomestic > 0 || s.domTotal !== 0;
  const showForCut = trip.abroad || trip.breakfastsAbroad + trip.lunchDinnersAbroad > 0 || s.foreignTotal !== 0;

  const onSigned = async (blob) => {
    const name = DB.newFileName('unterschrift', 'png');
    try {
      await DB.putFile(name, blob);
      const old = trip.signatureFile;
      set((t) => ({ ...t, signatureFile: name, signedAt: Dates.today() }));
      DB.deleteFile(old);
    } catch { toast('Unterschrift konnte nicht gespeichert werden'); }
  };

  return html`<div class="screen">
    <header class="bar">
      <button class="icon-btn back" aria-label="Zurück" onClick=${onBack}>‹</button>
      <h1>${trip.destination || 'Reisekostenabrechnung'}</h1>
      <button class="icon-btn" aria-label="PDF-Vorschau" onClick=${onPreview}>👁</button>
      <button class="icon-btn" aria-label="Belege" onClick=${() => onReceipts(null)}>🧾</button>
      <button class="icon-btn" aria-label="Als PDF teilen" disabled=${busy} onClick=${() => share(trip)}>⇪</button>
    </header>
    <main class="content with-bottom">
      <${Section} title="Firma" icon="🏢">
        <${TextField} label="Firma *" value=${trip.company} autocap="words" required onValue=${(v) => set((t) => ({ ...t, company: v }))}
          error=${showMissing && !trip.company.trim()} help=${showMissing && !trip.company.trim() ? 'Pflichtfeld' : null} />
      </${Section}>
      <${Section} title="Reise" icon="🧳">
        <${TextField} label="Reisender *" value=${trip.traveler} autocap="words" required onValue=${(v) => set((t) => ({ ...t, traveler: v }))}
          error=${showMissing && !trip.traveler.trim()} help=${showMissing && !trip.traveler.trim() ? 'Pflichtfeld' : null} />
        <${SuggestField} label="Reiseort" value=${trip.destination} onValue=${(v) => set((t) => (C.isCompleteName(v) ? C.withDestination(t, v) : { ...t, destination: v }))}
          onPick=${(v) => set((t) => C.withDestination(t, v))}
          suggestions=${(q) => C.suggest(q, used, [...GERMAN_CITIES, ...FOREIGN_CITIES])} />
        <${Chips} options=${[[false, 'Inland'], [true, 'Ausland']]} value=${trip.abroad} onChange=${(v) => setAuto((t) => ({ ...t, abroad: v }))} />
        ${trip.abroad && html`<${SuggestField} label="Reiseland" value=${trip.country}
          onValue=${(v) => setAuto((t) => ({ ...t, country: v }))} onPick=${(v) => setAuto((t) => ({ ...t, country: v }))}
          suggestions=${(q) => C.suggest(q, [], tableNames)} />`}
        ${trip.abroad && trip.country.trim() && (() => {
          const found = C.findForeign(trip.rateYear, trip.country);
          return found
            ? html`<${Hint}>Pauschbetrag ${found.displayName}: ${Money.format(found.large)} € (24 Std.), ${Money.format(found.small)} € (An-/Abreise, >8 Std.)</${Hint}>`
            : html`<p class="hint warn">${luxHint(trip)}</p>`;
        })()}
        <${TextField} label="Reisezweck *" value=${trip.purpose} required onValue=${(v) => set((t) => ({ ...t, purpose: v }))}
          error=${showMissing && !trip.purpose.trim()} help=${showMissing && !trip.purpose.trim() ? 'Pflichtfeld' : null} />
        <${TextField} label="Kostenstelle" value=${trip.costCenter} caps onValue=${(v) => set((t) => ({ ...t, costCenter: v }))} />
        <${Sub}>Reisezeit</${Sub}>
        <div class="two wide-first">
          <${DateField} label="Beginn" value=${trip.startDate} onValue=${(v) => setAuto((t) => {
            const year = Number(v.slice(0, 4)) || t.rateYear;
            const end = !t.endDate || t.endDate < v ? v : t.endDate;
            return { ...t, startDate: v, endDate: end, rateYear: year };
          })} />
          <${TimeField} label="ab" value=${trip.startTime} onValue=${(v) => setAuto((t) => ({ ...t, startTime: v }))} />
        </div>
        <div class="two wide-first">
          <${DateField} label="Ende" value=${trip.endDate} onValue=${(v) => setAuto((t) => ({ ...t, endDate: v }))} />
          <${TimeField} label="bis" value=${trip.endTime} onValue=${(v) => setAuto((t) => ({ ...t, endTime: v }))} />
        </div>
        <div class="row-center"><span class="grow">Pauschalen des Jahres</span>
          <button class="outline" onClick=${() => setYearPicker(true)}>${trip.rateYear}</button></div>
        ${C.statusText(trip.rateYear) && html`<${Hint} warn>${C.statusText(trip.rateYear)}</${Hint}>`}
        <${Hint}>Inland ${trip.rateYear}: ${Money.format(r.mealSmall)} € (>8 Std./An-/Abreise), ${Money.format(r.mealLarge)} € (24 Std.), Frühstück –${Money.format(r.breakfastCut)} €, Mittag/Abend –${Money.format(r.lunchDinnerCut)} €, Pkw ${Money.format(r.kmCar)} €/km</${Hint}>
        <${Hint}>${counts == null
          ? `Verpflegungspauschalen: Beginn und Ende (bei eintägigen Reisen mit Uhrzeit) eintragen – sie werden dann automatisch in Punkt ${trip.abroad ? 2 : 1} übernommen.`
          : `Verpflegungspauschalen werden automatisch aus der Reisezeit in Punkt ${trip.abroad ? 2 : 1} übernommen und können dort geändert werden.`}</${Hint}>
        ${counts && html`<button class="text" onClick=${() => set((t) => C.applyAutoDays(t))}>Tage neu aus Reisezeit berechnen</button>`}
      </${Section}>

      ${!trip.abroad || s.domTotal !== 0 || expand3 ? html`
        <${Section} title="1. Verpflegungsmehraufwand Inland" icon="🍽">
          ${!trip.abroad && counts && html`<${Hint}>Automatisch aus der Reisezeit übernommen – Tage können geändert werden.</${Hint}>`}
          ${(!multiDay || trip.domOneDayTrips > 0) && html`<${Sub}>Eintägige Reise</${Sub}>
            <${DaysRow} label="Abwesenheit mehr als 8 Std." days=${trip.domOneDayTrips} rate=${r.mealSmall} amount=${s.domOneDay} onDays=${(v) => set((t) => ({ ...t, domOneDayTrips: v }))} />`}
          ${(!oneDay || trip.domArrivalDays + trip.domIntermediateDays + trip.domDepartureDays > 0) && html`<${Sub}>Mehrtägige Reise</${Sub}>
            <${DaysRow} label="Anreisetag (zeitunabhängig)" days=${trip.domArrivalDays} rate=${r.mealSmall} amount=${s.domArrival} onDays=${(v) => set((t) => ({ ...t, domArrivalDays: v }))} />
            <${DaysRow} label="Zwischentage (24 Std.)" days=${trip.domIntermediateDays} rate=${r.mealLarge} amount=${s.domIntermediate} onDays=${(v) => set((t) => ({ ...t, domIntermediateDays: v }))} />
            <${DaysRow} label="Abreisetag (zeitunabhängig)" days=${trip.domDepartureDays} rate=${r.mealSmall} amount=${s.domDeparture} onDays=${(v) => set((t) => ({ ...t, domDepartureDays: v }))} />`}
          <${Subtotal} amount=${s.domTotal} />
        </${Section}>`
      : html`<button class="card collapsed" onClick=${() => setExpand3(true)}><span><${Icon} n="🍽" /> 1. Verpflegungsmehraufwand Inland</span><span class="small muted">Nur bei Reisetagen im Inland ›</span></button>`}

      ${trip.abroad || s.foreignTotal !== 0 || expand4 ? html`
        <${Section} title="2. Verpflegungsmehraufwand Ausland" icon="🌍">
          ${trip.abroad && counts && html`<${Hint}>Automatisch aus der Reisezeit übernommen – Tage und Beträge können geändert werden.</${Hint}>`}
          <${Hint}>${foreignSource
            ? `Ländertabelle ${trip.rateYear}: ${foreignSource}. Beim Tippen des Landes erscheinen Vorschläge; mit Auswahl wird der Pauschbetrag übernommen. Alle Länder der BMF-Übersicht sind hinterlegt.`
            : `Für ${trip.rateYear} ist keine Ländertabelle hinterlegt – Pauschbetrag lt. BMF-Tabelle bitte manuell eintragen.`}</${Hint}>
          <${ForeignLineEditor} title="Eintägig, Abwesenheit mehr als 8 Std." line=${trip.foreignOneDay} amount=${s.foreignOneDay} rates=${foreignRates}
            onChange=${(l) => set((t) => ({ ...t, foreignOneDay: l }))} onTable=${() => setCountryTarget('A')} />
          <${ForeignLineEditor} title="An- und Abreisetage" line=${trip.foreignTravelDays} amount=${s.foreignTravelDays} rates=${foreignRates}
            onChange=${(l) => set((t) => ({ ...t, foreignTravelDays: l }))} onTable=${() => setCountryTarget('B')} />
          <${ForeignLineEditor} title="Abwesenheit 24 Std." line=${trip.foreignFullDays} amount=${s.foreignFullDays} rates=${foreignRates} large
            onChange=${(l) => set((t) => ({ ...t, foreignFullDays: l }))} onTable=${() => setCountryTarget('C')} />
          <${Subtotal} amount=${s.foreignTotal} />
        </${Section}>`
      : html`<button class="card collapsed" onClick=${() => setExpand4(true)}><span><${Icon} n="🌍" /> 2. Verpflegungsmehraufwand Ausland</span><span class="small muted">Nur bei Auslandsreisen ›</span></button>`}

      <${Section} title="3. Fahrtkosten" icon="🚗">
        <${PositionField} trip=${trip} position="PUBLIC_TRANSPORT" label="Bahn, öffentl. Verkehrsmittel (lt. Belegen)" set=${set} onReceipts=${onReceipts} />
        <${Sub}>Pkw-Kosten (Privat-Fahrzeug)</${Sub}>
        <${Chips} options=${Object.entries(VEHICLES)} value=${trip.vehicleType} onChange=${(v) => set((t) => ({ ...t, vehicleType: v, kmRateOverride: null }))} />
        <div class="two">
          <${NumberField} label="gefahrene km" value=${trip.kmDriven} suffix="km" format=${Money.formatKm} onValue=${(v) => set((t) => ({ ...t, kmDriven: v }))} />
          <${NumberField} label="Satz je km" value=${s.kmRate} onValue=${(v) => set((t) => {
            const std = t.vehicleType === 'CAR' ? r.kmCar : r.kmOther;
            return { ...t, kmRateOverride: v === std ? null : v };
          })} />
        </div>
        <${AmountLine} label=${`Pkw: ${Money.formatKm(trip.kmDriven)} km × ${Money.format(s.kmRate)} €`} amount=${s.car} />
        <${PositionField} trip=${trip} position="TAXI" label="Taxi" set=${set} onReceipts=${onReceipts} />
        <${PositionField} trip=${trip} position="FUEL" label="Tankbelege" set=${set} onReceipts=${onReceipts} />
        <${Hint}>Tankbelege z. B. für Dienst- oder Mietwagen; bei Abrechnung nach km nicht zusätzlich ansetzen. Kfz-Kennzeichen wird je Beleg erfasst.</${Hint}>
        <${Subtotal} amount=${s.travelTotal} />
      </${Section}>

      <${Section} title="4. Unterbringungskosten" icon="🛏">
        <${PositionField} trip=${trip} position="HOTEL" label="lt. beiliegenden Hotelrechnungen" set=${set} onReceipts=${onReceipts} />
        ${C.needsBreakfastAnswer(trip) && html`<div class="question"><${BreakfastQuestion} trip=${trip} onAnswer=${(n) => set((t) => C.withBreakfasts(t, n))} /></div>`}
        ${trip.breakfastAnswer && !C.needsBreakfastAnswer(trip) && html`<${Hint}>Frühstück: ${trip.breakfastsDomestic + trip.breakfastsAbroad} × in der Kürzung berücksichtigt, dort änderbar.</${Hint}>`}
        <${Sub}>lt. Pauschbeträgen</${Sub}>
        <${Hint}>Nur bei Erstattung durch den Arbeitgeber, ohne Hotelrechnung.</${Hint}>
        ${(!trip.abroad || trip.lodgingFlatNightsDomestic > 0) && html`<${IntField} label=${`Nächte Inland × ${Money.format(r.lodgingFlat)} €`}
          value=${trip.lodgingFlatNightsDomestic} onValue=${(v) => set((t) => ({ ...t, lodgingFlatNightsDomestic: v }))} />`}
        ${(trip.abroad || trip.lodgingFlatNightsAbroad > 0) && html`
          <div class="two">
            <${IntField} label="Nächte Ausland" value=${trip.lodgingFlatNightsAbroad} onValue=${(v) => set((t) => ({ ...t, lodgingFlatNightsAbroad: v }))} />
            <${NumberField} label="× je Nacht" value=${trip.lodgingFlatRateAbroad} onValue=${(v) => set((t) => ({ ...t, lodgingFlatRateAbroad: v }))} />
          </div>
          <button class="text" onClick=${() => setCountryTarget('LODGING')}>Übernachtungspauschale aus Ländertabelle</button>`}
        <${AmountLine} label="Pauschbeträge" amount=${s.lodgingFlat} />
        <${Subtotal} amount=${s.lodgingTotal} />
      </${Section}>

      <${Section} title="5. Nebenkosten" icon="🏷">
        <${PositionField} trip=${trip} position="PHONE_POSTAGE" label="Telefon, Telefax, Porti" set=${set} onReceipts=${onReceipts} />
        <${PositionField} trip=${trip} position="PARKING" label="Garage, Parkgebühren" set=${set} onReceipts=${onReceipts} />
        <${PositionField} trip=${trip} position="OTHER" label="Sonstiges (z. B. Bewirtung)" set=${set} onReceipts=${onReceipts} />
        <${Subtotal} amount=${s.incidentalTotal} />
      </${Section}>

      <div class="card highlight"><${AmountLine} label="Summe Reisekosten" amount=${s.grossTotal} bold /></div>

      <${Section} title="Kürzung für gestellte Mahlzeiten" icon="⊖">
        <${Hint}>z. B. Übernachtung mit Frühstück</${Hint}>
        ${showDomCut && html`${showForCut && html`<${Sub}>Inland</${Sub}>`}
          <${DaysRow} label="Frühstück" days=${trip.breakfastsDomestic} rate=${r.breakfastCut} amount=${s.cutBreakfastDomestic} unit="×" onDays=${(v) => set((t) => ({ ...t, breakfastsDomestic: v }))} />
          <${DaysRow} label="Mittag-/Abendessen" days=${trip.lunchDinnersDomestic} rate=${r.lunchDinnerCut} amount=${s.cutLunchDinnerDomestic} unit="×" onDays=${(v) => set((t) => ({ ...t, lunchDinnersDomestic: v }))} />`}
        ${showForCut && html`${showDomCut && html`<${Sub}>Ausland</${Sub}>`}
          <div class="two">
            <${IntField} label="Frühstück" value=${trip.breakfastsAbroad} suffix="×" onValue=${(v) => set((t) => ({ ...t, breakfastsAbroad: v }))} />
            <${NumberField} label="je Frühstück" value=${s.breakfastAbroadRate} onValue=${(v) => set((t) => {
              const auto = Money.round(t.foreignFullDays.ratePerDay * 0.2);
              return { ...t, breakfastAbroadRateOverride: v === auto ? null : v };
            })} />
          </div>
          <${AmountLine} label="Kürzung Frühstück" amount=${s.cutBreakfastAbroad} negative />
          <${DaysRow} label="Mittag-/Abendessen" days=${trip.lunchDinnersAbroad} rate=${s.lunchDinnerAbroadRate} amount=${s.cutLunchDinnerAbroad} unit="×" onDays=${(v) => set((t) => ({ ...t, lunchDinnersAbroad: v }))} />
          <${Hint}>Ausland: 20 % (Frühstück) bzw. 40 % (Mittag/Abend) der 24-Std.-Pauschale aus Punkt 2.</${Hint}>`}
        <hr/>
        <${AmountLine} label="Zwischensumme Kürzung" amount=${s.cutTotal} bold negative />
      </${Section}>

      <${Section} title="Vorschuss und Auszahlung" icon="👛">
        <div class="two">
          <${NumberField} label="Erhaltener Vorschuss" value=${trip.advanceAmount} onValue=${(v) => set((t) => ({ ...t, advanceAmount: v }))} />
          <${DateField} label="vom" value=${trip.advanceDate} onValue=${(v) => set((t) => ({ ...t, advanceDate: v }))} />
        </div>
        <hr/>
        <${AmountLine} label="Summe Reisekosten" amount=${s.grossTotal} />
        <${AmountLine} label="abzüglich Kürzung Mahlzeiten" amount=${s.cutTotal} negative />
        <${AmountLine} label="abzüglich Vorschuss" amount=${s.advance} negative />
        <hr/>
        <${AmountLine} label="Auszahlungs-/Erstattungsbetrag" amount=${s.payout} bold />
      </${Section}>

      <${SignatureSection} trip=${trip} onSigned=${onSigned}
        onRemove=${() => { DB.deleteFile(trip.signatureFile); set((t) => ({ ...t, signatureFile: null, signedAt: '' })); }} />

      ${trip.completedAt && html`<${Hint}>Fertiggestellt am ${Dates.display(trip.completedAt)}. Änderungen sind weiterhin möglich; danach erneut fertigstellen.</${Hint}>`}
      <button class="outline full" onClick=${onPreview}>👁 PDF-Vorschau</button>
      <button class="primary full big" disabled=${busy} onClick=${() => { if (requiredOk()) (C.needsBreakfastAnswer(trip) ? setAskBreakfast(true) : signOrFinish(trip)); }}>
        ${busy ? 'PDF wird erstellt …' : '✓ Fertigstellen'}</button>
      <${Hint}>Erstellt das PDF und öffnet das Teilen-Menü (z. B. E-Mail). Mit * markierte Felder sind Pflichtfelder und rot hinterlegt, solange sie leer sind.</${Hint}>
      <p class="copyright">© ${new Date().getFullYear()} tnSoft</p>
    </main>

    <footer class="bottom">
      <div class="grow">
        <div class="small">Reisekosten ${Money.format(s.grossTotal)} € · Kürzung ${Money.format(s.cutTotal)} €</div>
        <div class="payout">Auszahlung ${Money.format(s.payout)} €</div>
      </div>
      <button class="tonal" onClick=${() => onReceipts(null)}>🧾 ${trip.receipts.length}</button>
    </footer>

    ${pdfDialog}
    ${askBreakfast && html`<${Modal} title="Frühstück im Hotel" onClose=${() => setAskBreakfast(false)}
      actions=${html`<button class="text" onClick=${() => setAskBreakfast(false)}>Zurück</button>`}>
      <${BreakfastQuestion} trip=${trip} onAnswer=${(n) => {
        setAskBreakfast(false);
        set((t) => C.withBreakfasts(t, n));
        signOrFinish(C.withBreakfasts(trip, n));
      }} /></${Modal}>`}
    ${confirmFinish && html`<${Modal} title="Noch nicht unterschrieben" onClose=${() => setConfirmFinish(false)}
      actions=${html`<button class="text" onClick=${() => setConfirmFinish(false)}>Zurück</button>
        <button class="text" onClick=${() => { setConfirmFinish(false); finish(); }}>Ohne Signatur fertigstellen</button>`}>
      <p>Die Abrechnung hat noch keine elektronische Signatur. Trotzdem fertigstellen?</p></${Modal}>`}

    ${yearPicker && html`<${Modal} title="Jahr der Pauschalen" onClose=${() => setYearPicker(false)}
      actions=${html`<button class="text" onClick=${() => setYearPicker(false)}>Schließen</button>`}>
      <ul class="pick">${C.selectableYears().map((y) => html`<li class=${y === trip.rateYear ? 'sel' : ''}
        onClick=${() => { setAuto((t) => ({ ...t, rateYear: y })); setYearPicker(false); }}>${y}${y > C.LAST_VERIFIED_YEAR ? ' (vorläufig)' : ''}</li>`)}</ul>
    </${Modal}>`}

    ${countryTarget && html`<${CountryPicker} rates=${foreignRates} source=${foreignSource} onClose=${() => setCountryTarget(null)}
      onPick=${(rate) => {
        set((t) => {
          switch (countryTarget) {
            case 'A': return { ...t, foreignOneDay: { ...t.foreignOneDay, country: rate.displayName, ratePerDay: rate.small } };
            case 'B': return { ...t, foreignTravelDays: { ...t.foreignTravelDays, country: rate.displayName, ratePerDay: rate.small } };
            case 'C': return { ...t, foreignFullDays: { ...t.foreignFullDays, country: rate.displayName, ratePerDay: rate.large } };
            default: return { ...t, lodgingFlatRateAbroad: rate.lodging };
          }
        });
        setCountryTarget(null);
      }} />`}
  </div>`;
}

// ------------------------------------------------------------------ Belege

function Thumb({ name, cls = 'thumb' }) {
  const url = useBlobUrl(name);
  if (!name) return html`<div class="${cls} nophoto">⊘</div>`;
  return html`<div class=${cls}>${url && html`<img src=${url} alt="" />`}</div>`;
}

function ReceiptEdit({ receipt, lastPlate, fixedPosition, onSave, onSaveAndNext, onDelete, onClose }) {
  const [d, setD] = useState(receipt);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const plateMissing = d.position === 'FUEL' && !d.licensePlate.trim();
  const withPosition = (p) => ({ ...d, position: p, licensePlate: p === 'FUEL' && !d.licensePlate.trim() ? lastPlate : d.licensePlate });
  const clean = () => ({ ...d, licensePlate: d.licensePlate.trim() });
  // Betrag und Datum vom Foto lesen; automatisch nur, solange noch kein Betrag eingetragen ist
  const [reading, setReading] = useState(false);
  const [ocrHint, setOcrHint] = useState(null);
  const alive = useRef(true);
  const current = useRef(d);
  current.current = d;
  useEffect(() => () => { alive.current = false; }, []);
  const readPhoto = async (auto) => {
    if (!d.photoFile) return;
    setReading(true); setOcrHint(null);
    let r = null;
    try { r = await readReceipt(await DB.getFile(d.photoFile)); } catch { r = null; }
    if (!alive.current) return;
    setReading(false);
    if (!r || r.amount == null) { setOcrHint('Kein Betrag auf dem Foto erkannt – bitte von Hand eintragen.'); return; }
    const cur = current.current;
    if (auto && cur.amount !== 0) return;
    const usedDate = r.date && (!auto || cur.date === receipt.date) ? r.date : null;
    setD({ ...cur, amount: r.amount, date: usedDate || cur.date });
    setOcrHint(`Vom Foto erkannt: ${Money.format(r.amount)} €${usedDate ? `, Datum ${Dates.display(usedDate)}` : ''} – bitte prüfen.`);
  };
  useEffect(() => { if (receipt.photoFile && receipt.amount === 0) readPhoto(true); }, []);
  return html`<${Modal} title="Beleg" onClose=${onClose}
    actions=${html`<button class="text danger" onClick=${() => setConfirmDelete(true)}>Löschen</button>
      <button class="text" onClick=${onClose}>Abbrechen</button>
      <button class="primary" disabled=${plateMissing} onClick=${() => onSave(clean())}>Speichern</button>`}>
    ${d.photoFile && html`<${Thumb} name=${d.photoFile} cls="photo" />`}
    <${NumberField} label="Betrag (brutto)" value=${d.amount} onValue=${(v) => setD({ ...d, amount: v })} />
    ${reading ? html`<p class="hint">⏳ Betrag wird vom Foto gelesen …</p>` : html`
      ${ocrHint && html`<p class="hint">${ocrHint}</p>`}
      ${d.photoFile && html`<button class="text" onClick=${() => readPhoto(false)}>🔍 Betrag vom Foto lesen</button>`}`}
    <${TextField} label="Beschreibung" value=${d.description} onValue=${(v) => setD({ ...d, description: v })} />
    <${DateField} label="Belegdatum" value=${d.date} onValue=${(v) => setD({ ...d, date: v })} />
    ${d.position === 'FUEL' && html`<${TextField} label="Kfz-Kennzeichen" value=${d.licensePlate} caps required error=${plateMissing}
      help=${plateMissing ? 'Pflichtangabe bei Tankbelegen' : null} onValue=${(v) => setD({ ...d, licensePlate: v })} />`}
    ${fixedPosition ? html`<p class="small">Kostenposition: ${POSITIONS[d.position].label}</p>` : html`
      <${Sub}>Kostenposition</${Sub}>
      <div class="radios">${POSITION_KEYS.map((p) => html`<label class="radio">
        <input type="radio" name="pos" checked=${d.position === p} onChange=${() => setD(withPosition(p))} /> ${POSITIONS[p].label}</label>`)}</div>`}
    <button class="outline full" disabled=${plateMissing} onClick=${() => onSaveAndNext(clean())}>📷 Speichern und weiteren Beleg erfassen</button>
    ${confirmDelete && html`<${Modal} title="Beleg löschen?" onClose=${() => setConfirmDelete(false)}
      actions=${html`<button class="text" onClick=${() => setConfirmDelete(false)}>Abbrechen</button>
        <button class="text danger" onClick=${() => { setConfirmDelete(false); onDelete(); }}>Löschen</button>`}>
      <p>Foto und Angaben werden gelöscht.</p></${Modal}>`}
  </${Modal}>`;
}

function Receipts({ trip, filter, set, onBack }) {
  const camRef = useRef(), libRef = useRef();
  const [editingId, setEditingId] = useState(null);
  const [toConfirm, setToConfirm] = useState(null);
  const nextPosition = useRef(null);

  const shown = trip.receipts.filter((r) => !filter || r.position === filter)
    .sort((a, b) => POSITION_KEYS.indexOf(a.position) - POSITION_KEYS.indexOf(b.position) || (a.date || '').localeCompare(b.date || ''));

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) { toast('Bild konnte nicht übernommen werden (höchstens 25 MB)'); return; }
    try {
      const blob = await shrinkPhoto(file);
      const name = DB.newFileName('beleg', 'jpg');
      await DB.putFile(name, blob);
      setToConfirm(name);
    } catch { toast('Bild konnte nicht übernommen werden'); }
  };

  const addReceipt = (photoFile) => {
    const position = nextPosition.current || filter || 'OTHER';
    const r = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      position, description: '', date: Dates.today(), amount: 0, photoFile,
      licensePlate: position === 'FUEL' ? C.lastLicensePlate(trip) : '',
    };
    set((t) => ({ ...t, receipts: [...t.receipts, r] }));
    setEditingId(r.id);
  };

  const openCamera = () => camRef.current.click();
  const editing = trip.receipts.find((r) => r.id === editingId);
  const replace = (u) => set((t) => ({ ...t, receipts: t.receipts.map((r) => (r.id === u.id ? u : r)) }));

  return html`<div class="screen">
    <header class="bar">
      <button class="icon-btn back" aria-label="Zurück" onClick=${onBack}>‹</button>
      <h1>Belege<small>${filter ? POSITIONS[filter].label : 'alle Positionen'}</small></h1>
    </header>
    <main class="content">
      ${shown.length === 0 && html`<p class="empty">Noch keine Belege.<br/>Fotografieren Sie einen Beleg und ordnen Sie ihn einer Kostenposition zu.</p>`}
      ${shown.map((r) => html`<div class="card receipt" key=${r.id} onClick=${() => setEditingId(r.id)}>
        <${Thumb} name=${r.photoFile} />
        <div class="grow">
          <div class="medium">${r.description || '(ohne Beschreibung)'}</div>
          <div class="small">${POSITIONS[r.position].label}</div>
          <div class="small">${Dates.display(r.date)}</div>
          ${r.licensePlate && html`<div class="small">🚗 ${r.licensePlate}</div>`}
          <div class="small">${r.photoFile ? html`<span class="ok">✓ Foto hinterlegt</span>` : html`<span class="err">Foto fehlt</span>`}
            ${r.position === 'FUEL' && !r.licensePlate && html`<span class="err"> · Kennzeichen fehlt</span>`}</div>
        </div>
        <b>${Money.format(r.amount)} €</b>
      </div>`)}
      ${shown.length > 0 && html`<${AmountLine} label="Summe der angezeigten Belege" amount=${Money.round(shown.reduce((a, r) => a + r.amount, 0))} bold />`}
      <div style="height:140px"></div>
    </main>
    <div class="fabs">
      <button class="fab small" aria-label="Aus Fotos wählen" onClick=${() => { nextPosition.current = null; libRef.current.click(); }}>🖼</button>
      <button class="fab" onClick=${() => { nextPosition.current = null; openCamera(); }}>📷 Beleg fotografieren</button>
    </div>
    <input ref=${camRef} type="file" accept="image/*" capture="environment" hidden onChange=${onFile} />
    <input ref=${libRef} type="file" accept="image/*" hidden onChange=${onFile} />

    ${toConfirm && html`<${Modal} title="Foto übernehmen?"
      actions=${html`<button class="text" onClick=${() => { DB.deleteFile(toConfirm); setToConfirm(null); openCamera(); }}>Neu aufnehmen</button>
        <button class="text" onClick=${() => { DB.deleteFile(toConfirm); setToConfirm(null); }}>Verwerfen</button>
        <button class="primary" onClick=${() => { const n = toConfirm; setToConfirm(null); addReceipt(n); }}>Übernehmen</button>`}>
      <${Thumb} name=${toConfirm} cls="photo" /></${Modal}>`}

    ${editing && html`<${ReceiptEdit} key=${editing.id} receipt=${editing} lastPlate=${C.lastLicensePlate(trip)}
      fixedPosition=${!!filter && editing.position === filter}
      onSave=${(u) => { replace(u); setEditingId(null); }}
      onSaveAndNext=${(u) => { replace(u); setEditingId(null); nextPosition.current = u.position; openCamera(); }}
      onDelete=${() => { DB.deleteFile(editing.photoFile); set((t) => ({ ...t, receipts: t.receipts.filter((r) => r.id !== editing.id) })); setEditingId(null); }}
      onClose=${() => setEditingId(null)} />`}
  </div>`;
}

// ------------------------------------------------------------------ Vorschau

function Preview({ trip, onBack }) {
  const [pages, setPages] = useState(null);
  const [error, setError] = useState(null);
  const box = useRef();
  const [pdfDialog, startPdf] = usePdfShare();
  useEffect(() => {
    let alive = true;
    previewPages(trip, Math.min(3, (window.devicePixelRatio || 1) * 1.5))
      .then((p) => { if (alive) setPages(p); })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [trip]);
  useEffect(() => {
    if (!pages || !box.current) return;
    box.current.innerHTML = '';
    pages.forEach((c, i) => {
      c.className = 'page'; c.setAttribute('aria-label', `Seite ${i + 1}`);
      box.current.appendChild(c);
    });
  }, [pages]);
  return html`<div class="screen">
    <header class="bar">
      <button class="icon-btn back" aria-label="Zurück" onClick=${onBack}>‹</button>
      <h1>PDF-Vorschau${pages && html`<small>${pages.length} Seite(n)</small>`}</h1>
      <button class="icon-btn" aria-label="Als PDF teilen" onClick=${() => startPdf(trip)}>⇪</button>
    </header>
    <main class="content preview">
      ${!pages && !error && html`<p class="empty">Vorschau wird erstellt …</p>`}
      ${error && html`<p class="empty err">Vorschau fehlgeschlagen: ${error}</p>`}
      <div ref=${box}></div>
    </main>
    ${pdfDialog}
  </div>`;
}

// ------------------------------------------------------------------ App

function App() {
  const [trips, setTrips] = useState(null);
  const [route, setRoute] = useState({ name: 'list' });
  const latest = useRef([]);

  useEffect(() => {
    DB.loadAll().then((t) => { latest.current = t; setTrips(t); }).catch((e) => { toast(`Daten konnten nicht geladen werden: ${e.message}`); setTrips([]); });
    DB.requestPersistence();
    // Texterkennung für Belegfotos einmal vorab laden (danach offline verfügbar)
    setTimeout(prefetchOcr, 3000);
  }, []);

  // Zurück-Geste / Zurück-Taste des Browsers
  useEffect(() => {
    const onPop = (e) => setRoute(e.state || { name: 'list' });
    window.addEventListener('popstate', onPop);
    history.replaceState({ name: 'list' }, '');
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = (r) => { history.pushState(r, ''); setRoute(r); window.scrollTo(0, 0); };
  const back = () => history.back();

  const update = (id, change) => {
    const list = latest.current.map((t) => (t.id === id ? change(t) : t));
    latest.current = list;
    setTrips(list);
    const t = list.find((x) => x.id === id);
    if (t) DB.saveTrip(t).catch((e) => toast(`Speichern fehlgeschlagen: ${e.message}`));
  };

  if (!trips) return html`<p class="empty">Wird geladen …</p>`;
  const trip = route.id && trips.find((t) => t.id === route.id);
  if (route.name !== 'list' && !trip) return html`<${TripList} trips=${trips} onOpen=${(id) => go({ name: 'edit', id })} onNew=${() => {}} onDelete=${() => {}} onPreview=${() => {}} onReceived=${() => {}} />`;
  const set = (change) => update(trip.id, change);

  switch (route.name) {
    case 'edit':
      return html`<${TripEdit} trip=${trip} trips=${trips} set=${set} onBack=${back}
        onReceipts=${(p) => go({ name: 'receipts', id: trip.id, filter: p })} onPreview=${() => go({ name: 'preview', id: trip.id })} />`;
    case 'receipts':
      return html`<${Receipts} trip=${trip} filter=${route.filter} set=${set} onBack=${back} />`;
    case 'preview':
      return html`<${Preview} trip=${trip} onBack=${back} />`;
    default:
      return html`<${TripList} trips=${trips}
        onReceived=${(id, date) => update(id, (t) => ({ ...t, paymentReceivedAt: date }))}
        onReload=${() => DB.loadAll().then((t) => { latest.current = t; setTrips(t); })}
        onOpen=${(id) => go({ name: 'edit', id })}
        onPreview=${(id) => go({ name: 'preview', id })}
        onNew=${() => {
          const t = C.newTrip(trips.find((x) => x.traveler.trim())?.traveler || '', trips.find((x) => (x.company || '').trim())?.company || '');
          latest.current = [t, ...latest.current];
          setTrips(latest.current);
          DB.saveTrip(t);
          go({ name: 'edit', id: t.id });
        }}
        onDelete=${(t) => {
          latest.current = latest.current.filter((x) => x.id !== t.id);
          setTrips(latest.current);
          DB.deleteTrip(t);
        }} />`;
  }
}

render(html`<${App} />`, document.getElementById('app'));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
