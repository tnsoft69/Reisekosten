// PDF im Layout „F – Punktlinien“, Aufbau wie PdfExporter.kt der Android-App.
// Die Seiten werden über eine kleine Zeichenschicht erzeugt: einmal als PDF (jsPDF) und
// einmal als Bilder für die Vorschau – so sieht die Vorschau genau wie das PDF aus.
import { Dates, Money, POSITIONS, POSITION_KEYS, VEHICLES, summarize } from './calc.js';
import { getFile } from './db.js';

const W = 595, H = 842;
const LEFT = 42, RIGHT = 553, COL_AMOUNT = 455, COL_TOTAL = 547, BOTTOM = 790, TOP = 52;
const X0 = 92, X1 = 503;
const BLACK = [0, 0, 0], MUTED = [107, 107, 107], HAIRLINE = [190, 190, 190], DOTS = [150, 150, 150];

const P = {
  normal: { size: 8.5, bold: false, color: BLACK },
  bold: { size: 8.5, bold: true, color: BLACK },
  heading: { size: 10.5, bold: true, color: BLACK },
  titleCaps: { size: 14, bold: true, color: BLACK },
  section: { size: 9.5, bold: true, color: BLACK },
  row: { size: 8.5, bold: false, color: BLACK },
  rowMuted: { size: 8.5, bold: false, color: MUTED },
  sub: { size: 9, bold: true, color: BLACK },
  total: { size: 9, bold: false, color: BLACK },
  pay: { size: 12, bold: true, color: BLACK },
  small: { size: 7.5, bold: false, color: MUTED },
  muted: { size: 8.5, bold: false, color: MUTED },
  colHead: { size: 7.5, bold: true, color: MUTED },
};
// Dezentes Wasserzeichen auf jeder Seite (diagonal, sehr hellgrau, unter dem Inhalt)
const WATERMARK = { text: 'tnSoft', size: 110, color: [236, 236, 236], angle: 40 };

const STROKE = {
  dots: { color: DOTS, width: 0.6, dash: [0.6, 2.2] },
  dotted: { color: BLACK, width: 0.6, dash: [1, 2] },
  hair: { color: HAIRLINE, width: 0.5 },
  rule: { color: BLACK, width: 0.8 },
};

// ------------------------------------------------------------------ Zeichenflächen

class PdfSurface {
  constructor() {
    const { jsPDF } = window.jspdf;
    this.doc = new jsPDF({ unit: 'pt', format: [W, H], compress: true });
    this.first = true;
  }
  newPage() {
    if (!this.first) this.doc.addPage([W, H]);
    this.first = false;
    const d = this.doc, m = WATERMARK;
    d.setFont('helvetica', 'bold'); d.setFontSize(m.size); d.setTextColor(...m.color);
    const w = d.getTextWidth(m.text), a = (m.angle * Math.PI) / 180;
    // Textmitte auf die Seitenmitte legen (h = Höhe der Großbuchstaben)
    const h = m.size * 0.72;
    const cx = W / 2 - (w / 2) * Math.cos(a) + (h / 2) * Math.sin(a);
    const cy = H / 2 + (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a);
    d.text(m.text, cx, cy, { angle: m.angle });
  }
  endPage() {}
  font(p, size) { this.doc.setFont('helvetica', p.bold ? 'bold' : 'normal'); this.doc.setFontSize(size); }
  measure(t, p, size = p.size) { this.font(p, size); return this.doc.getTextWidth(t); }
  text(t, x, y, p, size) { this.font(p, size); this.doc.setTextColor(...p.color); this.doc.text(t, x, y); }
  line(x1, y1, x2, y2, s, width) {
    const d = this.doc;
    d.setDrawColor(...s.color); d.setLineWidth(width);
    d.setLineDashPattern(s.dashScaled || [], 0);
    d.line(x1, y1, x2, y2);
    d.setLineDashPattern([], 0);
  }
  rect(x, y, w, h, s) { this.doc.setDrawColor(...s.color); this.doc.setLineWidth(s.width); this.doc.rect(x, y, w, h, 'S'); }
  image(img, x, y, w, h) { this.doc.addImage(img.jpeg, 'JPEG', x, y, w, h, undefined, 'FAST'); }
  result() { return this.doc.output('blob'); }
}

class CanvasSurface {
  constructor(scale = 2) { this.scale = scale; this.pages = []; this.ctx = null; }
  newPage() {
    const c = document.createElement('canvas');
    c.width = Math.round(W * this.scale); c.height = Math.round(H * this.scale);
    const ctx = c.getContext('2d');
    ctx.scale(this.scale, this.scale);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const m = WATERMARK;
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate((-m.angle * Math.PI) / 180);
    ctx.font = `bold ${m.size}px Helvetica, Arial, sans-serif`; ctx.fillStyle = `rgb(${m.color})`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(m.text, 0, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    this.ctx = ctx; this.pages.push(c);
  }
  endPage() {}
  font(p, size) { this.ctx.font = `${p.bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`; }
  measure(t, p, size = p.size) {
    this.mctx ||= document.createElement('canvas').getContext('2d');
    this.mctx.font = `${p.bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`;
    return this.mctx.measureText(t).width;
  }
  text(t, x, y, p, size) { this.font(p, size); this.ctx.fillStyle = `rgb(${p.color})`; this.ctx.fillText(t, x, y); }
  line(x1, y1, x2, y2, s, width) {
    const c = this.ctx; c.save();
    c.strokeStyle = `rgb(${s.color})`; c.lineWidth = width; c.setLineDash(s.dashScaled || []);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.restore();
  }
  rect(x, y, w, h, s) { const c = this.ctx; c.strokeStyle = `rgb(${s.color})`; c.lineWidth = s.width; c.setLineDash([]); c.strokeRect(x, y, w, h); }
  image(img, x, y, w, h) { this.ctx.drawImage(img.bitmap, x, y, w, h); }
  result() { return this.pages; }
}

/** Wendet für Seite 1 Verkleinerung und Verschiebung an; „dry“ zeichnet nichts (nur messen). */
class View {
  constructor(surface) { this.s = surface; this.f = 1; this.tx = 0; this.ty = 0; this.dry = false; }
  X(x) { return this.tx + x * this.f; }
  Y(y) { return this.ty + y * this.f; }
  measure(t, p) { return this.s.measure(t, p, p.size); }   // in Layout-Einheiten (unskaliert)
  text(t, x, y, p) { if (!this.dry) this.s.text(t, this.X(x), this.Y(y), p, p.size * this.f); }
  line(x1, y1, x2, y2, s) {
    if (this.dry) return;
    const st = { ...s, dashScaled: s.dash ? s.dash.map((v) => v * this.f) : null };
    this.s.line(this.X(x1), this.Y(y1), this.X(x2), this.Y(y2), st, s.width * this.f);
  }
  rect(x, y, w, h, s) { if (!this.dry) this.s.rect(this.X(x), this.Y(y), w * this.f, h * this.f, s); }
  image(img, x, y, w, h) { if (!this.dry) this.s.image(img, this.X(x), this.Y(y), w * this.f, h * this.f); }
}

// ------------------------------------------------------------------ Bilder laden

async function blobToImage(blob, maxSide, background) {
  const bmp = await createImageBitmap(blob);
  const sc = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const jpeg = c.toDataURL('image/jpeg', 0.85);
  return { bitmap: c, jpeg, width: w, height: h };
}

async function loadImages(trip) {
  const photos = {};
  for (const r of trip.receipts) {
    if (!r.photoFile) continue;
    try { const b = await getFile(r.photoFile); if (b) photos[r.photoFile] = await blobToImage(b, 1600); } catch { /* fehlt */ }
  }
  let signature = null;
  if (trip.signatureFile) {
    try { const b = await getFile(trip.signatureFile); if (b) signature = await blobToImage(b, 1000, '#ffffff'); } catch { /* fehlt */ }
  }
  return { photos, signature };
}

// ------------------------------------------------------------------ Layout

function ranges(n) {
  const out = []; let start = n[0], prev = start;
  for (const i of [...n.slice(1), -Infinity]) {
    if (i === prev + 1) { prev = i; continue; }
    out.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = i; prev = i;
  }
  return out.join(', ');
}

function amountText(v) {
  if (v === 0 || Object.is(v, -0)) v = 0;
  return v < 0 ? `– ${Money.format(-v)} €` : `${Money.format(v)} €`;
}

function layout(surface, trip, images) {
  const s = summarize(trip);
  const r = s.rates;
  const order = (a, b) => POSITION_KEYS.indexOf(a.position) - POSITION_KEYS.indexOf(b.position) || (a.date || '').localeCompare(b.date || '');
  const numbered = [...trip.receipts].sort(order);
  const numbers = {};
  numbered.forEach((rc, i) => { (numbers[rc.position] ||= []).push(i + 1); });

  const footer = ['Reisekostenabrechnung', trip.traveler, trip.destination, `${Dates.display(trip.startDate)} – ${Dates.display(trip.endDate)}`]
    .filter((x) => x && x.trim()).join('  ·  ');

  const v = new View(surface);
  let y = 0, pageNo = 0;

  const fit = (t, maxW, p) => {
    if (v.measure(t, p) <= maxW) return t;
    let x = t;
    while (x.length && v.measure(x + '…', p) > maxW) x = x.slice(0, -1);
    return x + '…';
  };
  const text = (t, x, p) => v.text(t, x, y, p);
  const centered = (t, p) => { const sh = fit(t, RIGHT - LEFT, p); text(sh, (W - v.measure(sh, p)) / 2, p); };
  const heading = (t) => { text(t, X0, P.section); y += 13; };
  const leader = (label, amount, p, indent = 0) => {
    const t = amountText(amount);
    const tw = v.measure(t, p);
    const lab = fit(label, X1 - X0 - indent - tw - 24, p);
    text(lab, X0 + indent, p);
    text(t, X1 - tw, p);
    const xa = X0 + indent + v.measure(lab, p) + 4, xb = X1 - tw - 4;
    if (xb > xa) v.line(xa, y - 1, xb, y - 1, STROKE.dots);
    y += p.size + 4.5;
  };
  const subtotal = (val) => { leader('Zwischensumme', val, P.sub); y += 7; };
  const newPage = () => { pageNo++; surface.newPage(); y = TOP; };
  const finishPage = () => {
    v.line(LEFT, H - 34, RIGHT, H - 34, STROKE.hair);
    v.text(fit(footer, RIGHT - LEFT - 60, P.small), LEFT, H - 22, P.small);
    const pg = `Seite ${pageNo}`;
    v.text(pg, RIGHT - v.measure(pg, P.small), H - 22, P.small);
    surface.endPage();
  };

  // ---------------- Seite 1 (bis zur Unterschrift), bei Bedarf auf eine Seite verkleinert
  const firstPage = () => {
    y = TOP;
    centered('REISEKOSTENABRECHNUNG', P.titleCaps); y += 15;
    centered([trip.traveler, trip.costCenter.trim() ? `Kostenstelle ${trip.costCenter}` : ''].filter((x) => x && x.trim()).join('  ·  '), P.normal); y += 12;
    const place = trip.destination + (trip.abroad && trip.country.trim() ? ` (${trip.country})` : '');
    centered([place, trip.purpose].filter((x) => x && x.trim()).join('  ·  '), P.normal); y += 12;
    centered(`${Dates.display(trip.startDate)}, ${trip.startTime || '__:__'} Uhr – ${Dates.display(trip.endDate)}, ${trip.endTime || '__:__'} Uhr  ·  Pauschalen ${trip.rateYear}`, P.muted);
    y += 12;
    v.line(X0, y, X1, y, STROKE.dotted);
    y += 22;

    const refs = (p) => (numbers[p] ? `  (Beleg ${ranges(numbers[p])})` : '');
    const item = (label, detail, amount, ref = '') =>
      leader(label + (amount !== 0 && detail ? `  ${detail}` : '') + (amount !== 0 ? ref : ''), amount, amount === 0 ? P.rowMuted : P.row, 10);

    heading('1. FAHRTKOSTEN');
    item('Bahn, öffentliche Verkehrsmittel', '', s.publicTransport, refs('PUBLIC_TRANSPORT'));
    item(`${VEHICLES[trip.vehicleType]} (privat)`, `${Money.format(trip.kmDriven)} km × ${Money.format(s.kmRate)} €`, s.car);
    item('Taxi', '', s.taxi, refs('TAXI'));
    const plates = [...new Set(trip.receipts.filter((x) => x.position === 'FUEL').map((x) => x.licensePlate).filter((x) => x && x.trim()))];
    item('Tankbelege', plates.length ? `Kfz ${plates.join(', ')}` : '', s.fuel, refs('FUEL'));
    subtotal(s.travelTotal);

    heading('2. UNTERBRINGUNGSKOSTEN');
    item('lt. beiliegenden Hotelrechnungen', '', s.hotel, refs('HOTEL'));
    const flat = [
      trip.lodgingFlatNightsDomestic > 0 ? `Inland ${trip.lodgingFlatNightsDomestic} × ${Money.format(r.lodgingFlat)} €` : null,
      trip.lodgingFlatNightsAbroad > 0 ? `Ausland ${trip.lodgingFlatNightsAbroad} × ${Money.format(trip.lodgingFlatRateAbroad)} €` : null,
    ].filter(Boolean).join(', ');
    item('lt. Pauschbeträgen', flat, s.lodgingFlat);
    subtotal(s.lodgingTotal);

    heading('3. VERPFLEGUNGSMEHRAUFWAND INLAND');
    item('Eintägig, Abwesenheit mehr als 8 Std.', `${trip.domOneDayTrips} Tg. × ${Money.format(r.mealSmall)} €`, s.domOneDay);
    item('Anreisetag', `${trip.domArrivalDays} Tg. × ${Money.format(r.mealSmall)} €`, s.domArrival);
    item('Zwischentage (24 Std.)', `${trip.domIntermediateDays} Tg. × ${Money.format(r.mealLarge)} €`, s.domIntermediate);
    item('Abreisetag', `${trip.domDepartureDays} Tg. × ${Money.format(r.mealSmall)} €`, s.domDeparture);
    subtotal(s.domTotal);

    heading('4. VERPFLEGUNGSMEHRAUFWAND AUSLAND');
    const foreign = (label, l, amount) => item(label + (l.country.trim() && amount !== 0 ? ` – ${l.country}` : ''), `${l.days} Tg. × ${Money.format(l.ratePerDay)} €`, amount);
    foreign('Eintägig >8 Std.', trip.foreignOneDay, s.foreignOneDay);
    foreign('An-/Abreisetage', trip.foreignTravelDays, s.foreignTravelDays);
    foreign('24 Std.', trip.foreignFullDays, s.foreignFullDays);
    subtotal(s.foreignTotal);

    heading('5. NEBENKOSTEN');
    item('Telefon, Telefax, Porti', '', s.phone, refs('PHONE_POSTAGE'));
    item('Garage, Parkgebühren', '', s.parking, refs('PARKING'));
    item('Sonstiges (z. B. Bewirtung)', '', s.other, refs('OTHER'));
    subtotal(s.incidentalTotal);

    heading('KÜRZUNG FÜR GESTELLTE MAHLZEITEN');
    item('Frühstück Inland', `${trip.breakfastsDomestic} × ${Money.format(r.breakfastCut)} €`, -s.cutBreakfastDomestic);
    item('Frühstück Ausland', `${trip.breakfastsAbroad} × ${Money.format(s.breakfastAbroadRate)} €`, -s.cutBreakfastAbroad);
    if (trip.lunchDinnersDomestic > 0 || trip.lunchDinnersAbroad > 0) {
      item('Mittag-/Abendessen Inland', `${trip.lunchDinnersDomestic} × ${Money.format(r.lunchDinnerCut)} €`, -s.cutLunchDinnerDomestic);
      item('Mittag-/Abendessen Ausland', `${trip.lunchDinnersAbroad} × ${Money.format(s.lunchDinnerAbroadRate)} €`, -s.cutLunchDinnerAbroad);
    }

    y += 2;
    v.line(X0, y - 8, X1, y - 8, STROKE.rule);
    y += 6;
    leader('Summe Reisekosten', s.grossTotal, P.total);
    leader('Kürzung Mahlzeiten', -s.cutTotal, P.total);
    leader('Vorschuss' + (trip.advanceDate ? ` vom ${Dates.display(trip.advanceDate)}` : ''), -s.advance, P.total);
    v.line(X0, y - 8, X1, y - 8, STROKE.rule);
    v.line(X0, y - 6, X1, y - 6, STROKE.rule);
    y += 8;
    leader('AUSZAHLUNGSBETRAG', s.payout, P.pay);

    // Unterschrift
    y += 46;
    const sx = X0;
    const sig = images.signature;
    if (sig) {
      const maxW = 250 - 85, maxH = 52;
      const sc = Math.min(maxW / sig.width, maxH / sig.height);
      const w = sig.width * sc, h = sig.height * sc;
      v.image(sig, sx + 85, y - 4 - h, w, h);
      text(Dates.display(trip.signedAt), sx, P.normal);
    }
    v.line(sx, y + 2, sx + 250, y + 2, STROKE.rule);
    y += 13;
    text(sig ? 'Datum, Unterschrift Reisende/r (elektronisch)' : 'Datum, Unterschrift Reisende/r', sx, P.small);
    y += 4;
  };

  // Probelauf zum Messen der Höhe, dann eingepasst zeichnen
  v.dry = true; firstPage(); v.dry = false;
  const contentH = y - TOP;
  const f = Math.min(1, (BOTTOM - TOP) / contentH);
  newPage();
  v.f = f; v.tx = (W - W * f) / 2; v.ty = TOP * (1 - f);
  firstPage();
  v.f = 1; v.tx = 0; v.ty = 0;
  finishPage();

  // ---------------- Belegliste
  if (numbered.length) {
    newPage();
    centered('BELEGLISTE', P.titleCaps);
    y += 10;
    v.line(LEFT, y, RIGHT, y, STROKE.dotted);
    y += 18;
    const cNo = LEFT + 6, cDate = LEFT + 30, cPos = LEFT + 88, cDesc = LEFT + 230, cPlate = LEFT + 355, cPhoto = LEFT + 420;
    const header = () => {
      y += 4;
      const h = P.colHead;
      text('NR.', cNo, h); text('DATUM', cDate, h); text('POSITION', cPos, h); text('BESCHREIBUNG', cDesc, h);
      text('KFZ', cPlate, h); text('FOTO', cPhoto, h);
      text('BETRAG', COL_TOTAL - v.measure('BETRAG', h), h);
      y += 5;
      v.line(LEFT, y, RIGHT, y, STROKE.rule);
    };
    header();
    numbered.forEach((rc, i) => {
      if (y + 17 > BOTTOM) { finishPage(); newPage(); header(); }
      const top = y;
      y += 11.5;
      text(`${i + 1}`, cNo, P.normal);
      text(Dates.display(rc.date), cDate, P.normal);
      text(fit(POSITIONS[rc.position].label, cDesc - cPos - 6, P.normal), cPos, P.normal);
      text(fit(rc.description || '', cPlate - cDesc - 6, P.normal), cDesc, P.normal);
      text(fit(rc.licensePlate || '', cPhoto - cPlate - 4, P.normal), cPlate, P.normal);
      text(images.photos[rc.photoFile] ? 'ja' : 'fehlt', cPhoto, P.normal);
      const t = amountText(rc.amount || 0);
      text(t, COL_TOTAL - v.measure(t, P.normal), P.normal);
      y = top + 16;
      v.line(LEFT, y - 0.5, RIGHT, y - 0.5, STROKE.hair);
    });
    y += 4;
    v.line(COL_AMOUNT - 60, y, RIGHT, y, STROKE.hair);
    y += 13;
    text('Summe', COL_AMOUNT - 70, P.small);
    const sum = amountText(Money.round(numbered.reduce((a, x) => a + (x.amount || 0), 0)));
    text(sum, COL_TOTAL - v.measure(sum, P.bold), P.bold);
    finishPage();

    // ---------------- je Beleg eine Seite mit Foto
    numbered.forEach((rc, i) => {
      const img = images.photos[rc.photoFile];
      if (!img) return;
      newPage();
      text(fit(`Beleg ${i + 1} · ${POSITIONS[rc.position].label}`, RIGHT - LEFT - 130, P.heading), LEFT, P.heading);
      const t = amountText(rc.amount || 0);
      text(t, RIGHT - v.measure(t, P.heading), P.heading);
      y += 14;
      const sub = [Dates.display(rc.date), rc.description, rc.licensePlate ? `Kfz ${rc.licensePlate}` : ''].filter((x) => x && x.trim()).join('  ·  ');
      text(fit(sub, RIGHT - LEFT, P.muted), LEFT, P.muted);
      y += 6;
      v.line(LEFT, y, RIGHT, y, STROKE.rule);
      y += 12;
      const availW = RIGHT - LEFT, availH = BOTTOM - y;
      const sc = Math.min(availW / img.width, availH / img.height);
      const w = img.width * sc, h = img.height * sc;
      const left = LEFT + (availW - w) / 2;
      v.image(img, left, y, w, h);
      v.rect(left, y, w, h, STROKE.hair);
      finishPage();
    });
  }
}

export function pdfFileName(trip) {
  const dest = (trip.destination || 'Reise').replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, '_').slice(0, 40);
  return `Reisekosten_${dest}_${trip.startDate}.pdf`;
}

/** Erzeugt das PDF als Blob. */
export async function exportPdf(trip) {
  const images = await loadImages(trip);
  const surface = new PdfSurface();
  layout(surface, trip, images);
  return surface.result();
}

/** Erzeugt die Seiten als Bilder (Canvas) für die Vorschau. */
export async function previewPages(trip, scale = 2) {
  const images = await loadImages(trip);
  const surface = new CanvasSurface(scale);
  layout(surface, trip, images);
  return surface.result();
}
