// Rechenlogik – 1:1 aus der Android-App übertragen (Calculator.kt, Rates.kt, Model.kt).
import { FOREIGN_2023, FOREIGN_2024, FOREIGN_2025, FOREIGN_2026, FOREIGN_PLACES, GERMAN_CITIES } from './data.js';

export const POSITIONS = {
  PUBLIC_TRANSPORT: { section: '1a', label: 'Bahn, öffentliche Verkehrsmittel' },
  TAXI: { section: '1c', label: 'Taxi' },
  FUEL: { section: '1d', label: 'Tankbelege' },
  HOTEL: { section: '2a', label: 'Hotelrechnungen' },
  PHONE_POSTAGE: { section: '5', label: 'Telefon, Telefax, Porti' },
  PARKING: { section: '5', label: 'Garage, Parkgebühren' },
  OTHER: { section: '5', label: 'Sonstiges (z. B. Bewirtung)' },
};
export const POSITION_KEYS = Object.keys(POSITIONS);

export const VEHICLES = { CAR: 'Pkw', OTHER: 'Motorrad/Motorroller/E-Bike u. a.' };

// ------------------------------------------------------------------ Money / Dates
export const Money = {
  round: (v) => Math.round((v + Number.EPSILON) * 100) / 100,
  format: (v) => (v ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  /** Kilometer ohne überflüssige Nachkommastellen: „412“, „412,5“. */
  formatKm: (v) => (v ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 2 }),
  /** Akzeptiert "12,50", "12.50", "1.234,56" und leere Eingaben (= 0). */
  parse(text) {
    const t = String(text ?? '').trim().replace(/\s/g, '').replace('€', '');
    if (t === '') return 0;
    const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
    const v = Number(n);
    return Number.isFinite(v) ? v : null;
  },
};

const pad = (n) => String(n).padStart(2, '0');
export const Dates = {
  today: () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; },
  parse(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  },
  display(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return s || '';
    const [y, m, d] = s.split('-');
    return `${d}.${m}.${y}`;
  },
  minutes(t) {
    if (!/^\d{1,2}:\d{2}$/.test(t || '')) return null;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  },
};

// ------------------------------------------------------------------ Pauschalen
export const FIRST_YEAR = 2014;
// Inland 2027 geprüft: EStG in der Fassung des Gesetzes vom 08.12.2026
export const LAST_DOMESTIC_YEAR = 2027;
// Letztes Jahr mit amtlicher Ländertabelle (BMF-Schreiben)
export const LAST_FOREIGN_YEAR = 2026;
export const selectableYears = () => {
  const out = [];
  for (let y = LAST_FOREIGN_YEAR + 1; y >= FIRST_YEAR; y--) out.push(y);
  return out;
};

// Zusatz in der Jahresauswahl, z. B. „ (Ausland vorläufig)“
export function yearSuffix(year) {
  if (year > LAST_DOMESTIC_YEAR) return ' (vorläufig)';
  return year > LAST_FOREIGN_YEAR ? ' (Ausland vorläufig)' : '';
}

// Hinweis zum Pauschalenjahr; fehlende Auslandssätze betreffen nur Auslandsreisen
export function statusText(year, abroad) {
  if (year > LAST_DOMESTIC_YEAR) return `Für ${year} sind noch keine Werte hinterlegt – es gelten vorläufig die Werte von ${LAST_DOMESTIC_YEAR}. Bitte prüfen.`;
  if (year > LAST_FOREIGN_YEAR) return abroad ? `Für ${year} sind noch keine Auslandspauschalen hinterlegt – es gelten vorläufig die Werte von ${LAST_FOREIGN_YEAR}. Bitte prüfen.` : null;
  if (year < FIRST_YEAR) return `Vor 2014 galt ein anderes Reisekostenrecht. Es werden die Werte von ${FIRST_YEAR} verwendet.`;
  return null;
}

export function domesticRates(year) {
  const y = Math.min(Math.max(year, FIRST_YEAR), LAST_DOMESTIC_YEAR);
  return y <= 2019
    ? { year, mealSmall: 12, mealLarge: 24, breakfastCut: 4.8, lunchDinnerCut: 9.6, kmCar: 0.3, kmOther: 0.2, lodgingFlat: 20 }
    : { year, mealSmall: 14, mealLarge: 28, breakfastCut: 5.6, lunchDinnerCut: 11.2, kmCar: 0.3, kmOther: 0.2, lodgingFlat: 20 };
}

const toRate = ([country, place, large, small, lodging]) => ({
  country, place, large, small, lodging,
  displayName: place ? `${country} – ${place}` : country,
});
const F2026 = FOREIGN_2026.map(toRate);
const F2025 = FOREIGN_2025.map(toRate);
const F2024 = FOREIGN_2024.map(toRate);
const F2023 = FOREIGN_2023.map(toRate);

export function foreignRates(year) {
  if (year >= 2026) return F2026;
  if (year === 2025) return F2025;
  if (year === 2024) return F2024;
  if (year === 2023) return F2023;
  return [];
}
export function foreignSource(year) {
  if (year > LAST_FOREIGN_YEAR) return `vorläufig Werte ${LAST_FOREIGN_YEAR}, BMF-Schreiben vom 05.12.2025`;
  if (year === 2026) return 'BMF-Schreiben vom 05.12.2025';
  if (year === 2025) return 'BMF-Schreiben vom 02.12.2024';
  if (year === 2024) return 'BMF-Schreiben vom 21.11.2023';
  if (year === 2023) return 'BMF-Schreiben vom 23.11.2022';
  return null;
}

// ------------------------------------------------------------------ Modell
const emptyLine = () => ({ country: '', days: 0, ratePerDay: 0 });

export function newTrip(traveler = '', company = '') {
  const today = Dates.today();
  return normalizeTrip({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
    company,
    traveler,
    startDate: today,
    endDate: today,
    rateYear: Number(today.slice(0, 4)),
    createdAt: Date.now(),
  });
}

/** Ergänzt fehlende Felder (z. B. bei älteren Datensätzen). */
export function normalizeTrip(t) {
  return {
    id: t.id,
    company: '', traveler: '', destination: '', purpose: '', costCenter: '',
    startDate: '', startTime: '', endDate: '', endTime: '',
    rateYear: new Date().getFullYear(), abroad: false, country: '',
    kmDriven: 0, vehicleType: 'CAR', kmRateOverride: null,
    lodgingFlatNightsDomestic: 0, lodgingFlatNightsAbroad: 0, lodgingFlatRateAbroad: 0,
    domOneDayTrips: 0, domArrivalDays: 0, domIntermediateDays: 0, domDepartureDays: 0,
    breakfastsDomestic: 0, breakfastsAbroad: 0, breakfastAbroadRateOverride: null, breakfastAnswer: '',
    lunchDinnersDomestic: 0, lunchDinnersAbroad: 0,
    advanceDate: '', advanceAmount: 0,
    amountOverrides: {}, receipts: [],
    createdAt: 0, signatureFile: null, signedAt: '', completedAt: '', paymentReceivedAt: '',
    ...t,
    foreignOneDay: { ...emptyLine(), ...(t.foreignOneDay || {}) },
    foreignTravelDays: { ...emptyLine(), ...(t.foreignTravelDays || {}) },
    foreignFullDays: { ...emptyLine(), ...(t.foreignFullDays || {}) },
  };
}

// ------------------------------------------------------------------ Berechnung
const R = Money.round;

export function receiptSum(trip, position) {
  return R(trip.receipts.filter((r) => r.position === position).reduce((a, r) => a + (r.amount || 0), 0));
}

/** Betrag einer Position: manueller Wert, sonst Summe der Belege. */
export function amountOf(trip, position) {
  const o = trip.amountOverrides?.[position];
  return o != null ? R(o) : receiptSum(trip, position);
}

/** Verpflegungstage aus Reisebeginn und -ende (§ 9 Abs. 4a Satz 3 EStG). */
export function dayCounts(trip) {
  const sd = Dates.parse(trip.startDate);
  const ed = Dates.parse(trip.endDate);
  if (sd == null || ed == null || ed < sd) return null;
  if (sd === ed) {
    const st = Dates.minutes(trip.startTime);
    const et = Dates.minutes(trip.endTime);
    if (st == null || et == null) return null;
    return { oneDay: et - st > 8 * 60 ? 1 : 0, arrival: 0, intermediate: 0, departure: 0 };
  }
  const between = Math.round((ed - sd) / 86400000);
  return { oneDay: 0, arrival: 1, intermediate: between - 1, departure: 1 };
}

/** Kalendertage der Reise einschließlich An- und Abreisetag; 0 ohne gültige Reisezeit. */
export function tripDays(trip) {
  const sd = Dates.parse(trip.startDate), ed = Dates.parse(trip.endDate);
  return sd == null || ed == null || ed < sd ? 0 : Math.round((ed - sd) / 86400000) + 1;
}

/** Zusatz hinter der Reisedauer im PDF, z. B. „ (3 Tage)“. */
export function tripDaysText(trip) {
  const n = tripDays(trip);
  return n === 0 ? '' : n === 1 ? ' (1 Tag)' : ` (${n} Tage)`;
}

/** Übernachtungen der Reise. */
export const nightsOf = (trip) => Math.max(0, tripDays(trip) - 1);

/** Gilt eine Antwort noch? Ändern sich Nächte oder Inland/Ausland, wird neu gefragt. */
const breakfastKey = (trip) => `${nightsOf(trip)}-${trip.abroad ? 'A' : 'I'}`;

/** Hotelübernachtung ohne Antwort auf die Frühstücksfrage? Von Hand eingetragene Frühstücke gelten als Antwort. */
export function needsBreakfastAnswer(trip) {
  const hotel = amountOf(trip, 'HOTEL') !== 0 || trip.receipts.some((r) => r.position === 'HOTEL');
  if (!hotel || nightsOf(trip) === 0) return false;
  return trip.breakfastAnswer ? trip.breakfastAnswer !== breakfastKey(trip) : trip.breakfastsDomestic + trip.breakfastsAbroad === 0;
}

/** Trägt die Zahl der Hotel-Frühstücke (höchstens eines je Nacht) in die Kürzung ein. */
export function withBreakfasts(trip, count) {
  const n = Math.min(Math.max(0, count), nightsOf(trip));
  return { ...trip, breakfastsDomestic: trip.abroad ? 0 : n, breakfastsAbroad: trip.abroad ? n : 0, breakfastAnswer: breakfastKey(trip) };
}

export function summarize(trip) {
  const r = domesticRates(trip.rateYear);
  const kmRate = trip.kmRateOverride ?? (trip.vehicleType === 'CAR' ? r.kmCar : r.kmOther);

  const publicTransport = amountOf(trip, 'PUBLIC_TRANSPORT');
  const car = R(trip.kmDriven * kmRate);
  const taxi = amountOf(trip, 'TAXI');
  const fuel = amountOf(trip, 'FUEL');
  const travelTotal = R(publicTransport + car + taxi + fuel);

  const hotel = amountOf(trip, 'HOTEL');
  const lodgingFlat = R(trip.lodgingFlatNightsDomestic * r.lodgingFlat + trip.lodgingFlatNightsAbroad * trip.lodgingFlatRateAbroad);
  const lodgingTotal = R(hotel + lodgingFlat);

  const domOneDay = R(trip.domOneDayTrips * r.mealSmall);
  const domArrival = R(trip.domArrivalDays * r.mealSmall);
  const domIntermediate = R(trip.domIntermediateDays * r.mealLarge);
  const domDeparture = R(trip.domDepartureDays * r.mealSmall);
  const domMultiTotal = R(domArrival + domIntermediate + domDeparture);
  const domTotal = R(domOneDay + domMultiTotal);

  const line = (l) => R(l.days * l.ratePerDay);
  const foreignOneDay = line(trip.foreignOneDay);
  const foreignTravelDays = line(trip.foreignTravelDays);
  const foreignFullDays = line(trip.foreignFullDays);
  const foreignTotal = R(foreignOneDay + foreignTravelDays + foreignFullDays);

  const phone = amountOf(trip, 'PHONE_POSTAGE');
  const parking = amountOf(trip, 'PARKING');
  const other = amountOf(trip, 'OTHER');
  const incidentalTotal = R(phone + parking + other);

  const grossTotal = R(travelTotal + lodgingTotal + domTotal + foreignTotal + incidentalTotal);

  const foreignLarge = trip.foreignFullDays.ratePerDay;
  const breakfastAbroadRate = trip.breakfastAbroadRateOverride ?? R(foreignLarge * 0.2);
  const lunchDinnerAbroadRate = R(foreignLarge * 0.4);

  const cutBreakfastDomestic = R(trip.breakfastsDomestic * r.breakfastCut);
  const cutBreakfastAbroad = R(trip.breakfastsAbroad * breakfastAbroadRate);
  const cutLunchDinnerDomestic = R(trip.lunchDinnersDomestic * r.lunchDinnerCut);
  const cutLunchDinnerAbroad = R(trip.lunchDinnersAbroad * lunchDinnerAbroadRate);
  // Die Kürzung darf die Verpflegungspauschalen nicht übersteigen.
  const cutTotal = R(Math.min(cutBreakfastDomestic + cutBreakfastAbroad + cutLunchDinnerDomestic + cutLunchDinnerAbroad, domTotal + foreignTotal));

  const advance = R(Math.max(0, trip.advanceAmount));
  const payout = R(grossTotal - cutTotal - advance);

  return {
    rates: r, kmRate,
    publicTransport, car, taxi, fuel, travelTotal,
    hotel, lodgingFlat, lodgingTotal,
    domOneDay, domArrival, domIntermediate, domDeparture, domMultiTotal, domTotal,
    foreignOneDay, foreignTravelDays, foreignFullDays, foreignTotal,
    phone, parking, other, incidentalTotal,
    grossTotal,
    breakfastAbroadRate, lunchDinnerAbroadRate,
    cutBreakfastDomestic, cutBreakfastAbroad, cutLunchDinnerDomestic, cutLunchDinnerAbroad, cutTotal,
    advance, payout,
  };
}

function applyDomesticDays(trip, c) {
  return { ...trip, domOneDayTrips: c.oneDay, domArrivalDays: c.arrival, domIntermediateDays: c.intermediate, domDepartureDays: c.departure };
}

function applyForeignDays(trip, c, rate) {
  const country = rate?.displayName ?? null;
  const upd = (l, days, value, always = false) => ({
    ...l,
    country: (days > 0 || always) && country != null ? country : l.country,
    days,
    ratePerDay: (days > 0 || always) && value != null ? value : l.ratePerDay,
  });
  return {
    ...trip,
    foreignOneDay: upd(trip.foreignOneDay, c.oneDay, rate?.small),
    foreignTravelDays: upd(trip.foreignTravelDays, c.arrival + c.departure, rate?.small),
    // 24-Std.-Satz immer übernehmen: Grundlage der Kürzung für gestellte Mahlzeiten
    foreignFullDays: upd(trip.foreignFullDays, c.intermediate, rate?.large, true),
  };
}

/**
 * Sucht den Pauschbetrag zu einer Eingabe wie „Frankreich“, „Österreich“ oder „Rom“.
 * Bei Ländern mit mehreren Orten gilt ohne genauere Angabe der Satz „im Übrigen“.
 */
/** Gebräuchliche Kurz- und Umgangsnamen → Name in der Ländertabelle. */
const COUNTRY_ALIASES = {
  'usa': 'Vereinigte Staaten (USA)', 'vereinigte staaten': 'Vereinigte Staaten (USA)',
  'vereinigte staaten von amerika': 'Vereinigte Staaten (USA)', 'amerika': 'Vereinigte Staaten (USA)',
  'england': 'Vereinigtes Königreich', 'großbritannien': 'Vereinigtes Königreich',
  'grossbritannien': 'Vereinigtes Königreich', 'uk': 'Vereinigtes Königreich',
  'schottland': 'Vereinigtes Königreich', 'wales': 'Vereinigtes Königreich', 'nordirland': 'Vereinigtes Königreich',
  'holland': 'Niederlande', 'tschechische republik': 'Tschechien', 'slowakische republik': 'Slowakei',
  'russland': 'Russische Föderation', 'belarus': 'Weißrussland', 'korea': 'Südkorea',
  'republik korea': 'Südkorea', 'moldau': 'Republik Moldau', 'moldawien': 'Republik Moldau',
  'vae': 'Vereinigte Arabische Emirate', 'emirate': 'Vereinigte Arabische Emirate',
  'elfenbeinküste': 'Côte d’Ivoire', 'hongkong': 'China – Hongkong', 'mazedonien': 'Nordmazedonien',
};

export function findForeign(year, name) {
  const raw = (name || '').trim().toLowerCase();
  const q = (COUNTRY_ALIASES[raw] || raw).toLowerCase();
  if (!q) return null;
  const list = foreignRates(year);
  const exact = list.find((x) => x.displayName.toLowerCase() === q);
  if (exact) return exact;
  const same = list.filter((x) => x.country.toLowerCase() === q);
  if (same.length === 1) return same[0];
  const rest = same.find((x) => (x.place || '').toLowerCase() === 'im übrigen');
  if (rest) return rest;
  const samePlace = list.filter((x) => (x.place || '').toLowerCase() === q);
  if (samePlace.length === 1) return samePlace[0];
  const byPlace = list.filter((x) => x.place && x.place.split(/[ ,]/).some((w) => w.toLowerCase() === q));
  if (byPlace.length === 1) return byPlace[0];
  // Ortsname am Anfang, z. B. „New York“ für „New York City“
  const byStart = list.filter((x) => (x.place || '').toLowerCase().startsWith(q + ' '));
  return byStart.length === 1 ? byStart[0] : null;
}

/** Überträgt die Verpflegungstage aus der Reisezeit nach Punkt 1 (Inland) bzw. 2 (Ausland). */
export function applyAutoDays(trip) {
  const c = dayCounts(trip);
  if (!c) return trip;
  const none = { oneDay: 0, arrival: 0, intermediate: 0, departure: 0 };
  if (!trip.abroad) {
    const t = applyDomesticDays(trip, c);
    return {
      ...t,
      foreignOneDay: { ...t.foreignOneDay, days: 0 },
      foreignTravelDays: { ...t.foreignTravelDays, days: 0 },
      foreignFullDays: { ...t.foreignFullDays, days: 0 },
    };
  }
  const rate = findForeign(trip.rateYear, trip.country);
  const t = applyForeignDays(applyDomesticDays(trip, none), c, rate);
  // Übernachtungspauschale des Landes vorschlagen, solange keine eingetragen ist
  if (rate) return t.lodgingFlatRateAbroad === 0 ? { ...t, lodgingFlatRateAbroad: rate.lodging } : t;
  if (!trip.country.trim()) return t;
  const named = (l, always = false) => (l.days > 0 || always ? { ...l, country: trip.country } : l);
  return {
    ...t,
    foreignOneDay: named(t.foreignOneDay),
    foreignTravelDays: named(t.foreignTravelDays),
    foreignFullDays: named(t.foreignFullDays, true),
  };
}

/** Land zu einem bekannten Ort im Ausland, sonst null. */
export function foreignCountryOf(place) {
  const q = (place || '').trim().toLowerCase();
  if (!q) return null;
  const key = Object.keys(FOREIGN_PLACES).find((k) => k.toLowerCase() === q);
  return key ? FOREIGN_PLACES[key] : null;
}

/**
 * Eingabe ist ein bekannter Ort, den kein anderer bekannter Ort fortsetzt
 * (z. B. „Salzburg“ ja, „Wien“ nein wegen „Wiener Neustadt“).
 */
export function isCompleteName(text) {
  const q = (text || '').trim().toLowerCase();
  if (!q) return false;
  const all = [...GERMAN_CITIES, ...Object.keys(FOREIGN_PLACES)].map((x) => x.toLowerCase());
  return all.filter((x) => x.startsWith(q)).length === 1 && all.includes(q);
}

/** Bekannter deutscher Ort? */
export const isGerman = (place) => { const q = (place || '').trim().toLowerCase(); return !!q && GERMAN_CITIES.some((c) => c.toLowerCase() === q); };

/**
 * Setzt den Reiseort. Ist er als Ort im Ausland bekannt, werden „Ausland“ und das Land
 * voreingestellt; ein bekannter deutscher Ort stellt auf „Inland“ zurück. Beides bleibt änderbar.
 */
export function withDestination(trip, destination) {
  const t = { ...trip, destination };
  const country = foreignCountryOf(destination);
  if (country) {
    const name = findForeign(t.rateYear, destination)?.displayName ?? findForeign(t.rateYear, country)?.displayName ?? country;
    return t.abroad && t.country === name ? t : applyAutoDays({ ...t, abroad: true, country: name });
  }
  if (t.abroad && isGerman(destination)) return applyAutoDays({ ...t, abroad: false });
  return t;
}

export const receiptsWithoutPhoto = (trip, position = null) =>
  trip.receipts.filter((r) => (position == null || r.position === position) && !r.photoFile).length;

/** Leere Pflichtfelder (Firma, Reisender, Reisezweck, Kfz-Kennzeichen bei Tankbelegen); PDF und Fertigstellen erst, wenn ausgefüllt. */
export const missingRequired = (trip) => [
  !(trip.company || '').trim() && 'Firma',
  !(trip.traveler || '').trim() && 'Reisender',
  !(trip.purpose || '').trim() && 'Reisezweck',
  (trip.receipts || []).some((r) => r.position === 'FUEL' && !(r.licensePlate || '').trim()) && 'Kfz-Kennzeichen bei Tankbeleg',
].filter(Boolean);

export const missingReceipt = (trip, position) =>
  amountOf(trip, position) !== 0 && !trip.receipts.some((r) => r.position === position);

export function lastLicensePlate(trip) {
  for (let i = trip.receipts.length - 1; i >= 0; i--) if (trip.receipts[i].licensePlate?.trim()) return trip.receipts[i].licensePlate;
  return '';
}

/** Vorschläge: zuerst bereits verwendete Orte, dann Anfang, dann enthalten. */
export function suggest(query, used, all, limit = 12) {
  const q = query.trim().toLowerCase();
  if (!q) return [...new Set(used)].slice(0, limit);
  const seen = new Set();
  const pool = [...used, ...all].filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const starts = pool.filter((x) => x.toLowerCase().startsWith(q));
  const contains = pool.filter((x) => !x.toLowerCase().startsWith(q) && x.toLowerCase().includes(q));
  return [...starts, ...contains].filter((x) => x.toLowerCase() !== q).slice(0, limit);
}

// ------------------------------------------------------------------ Belegtext (Texterkennung)

const OCR_TOTAL = /(summe|gesamt|total|zu zahlen|zahlbetrag|endbetrag|rechnungsbetrag|bruttobetrag|betrag|brutto|amount|kartenzahlung|girocard|ec[- ]?cash|ec[- ]?karte|maestro|visa|mastercard|v pay)/i;
const OCR_SKIP = /(mwst|ust|netto|steuer|tax|%|rückgeld|rueckgeld|wechselgeld|gegeben|zurück|zurueck|pfand|rabatt)/i;
const OCR_AMOUNT = /(?<![\d.,])(\d{1,3}(?:[.' ]\d{3})+|\d{1,6})\s?[,.]\s?(\d{2})(?![\d%])/g;

const OCR_DATE = /(?<!\d)(\d{1,2})\s?[.\/-]\s?(\d{1,2})\s?[.\/-]\s?(\d{4}|\d{2})(?!\d)/g;

function ocrAmounts(line) {
  const out = [];
  // Datum und Literangaben sind keine Beträge
  const clean = line.replace(OCR_DATE, ' ').replace(/\d+[,.]\d+\s?(l|ltr|liter)\b/gi, ' ');
  for (const m of clean.matchAll(OCR_AMOUNT)) {
    const v = Number(m[1].replace(/[.' ]/g, '') + '.' + m[2]);
    if (v > 0 && v < 100000) out.push(v);
  }
  return out;
}

/**
 * Liest Betrag und Datum aus dem erkannten Text eines Belegs.
 * Betrag: Zeile mit „Summe“, „Gesamt“, „zu zahlen“ … (sonst der größte Betrag); Steuer-, Netto- und Rückgeldzeilen zählen nicht.
 * Liefert { amount, date } (date als JJJJ-MM-TT); nicht erkannte Werte sind null.
 */
export function parseReceiptText(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const keyed = [], all = [];
  lines.forEach((line, i) => {
    const skip = OCR_SKIP.test(line) && !/^\W*(summe|gesamt|zu zahlen|total)/i.test(line);
    const values = skip ? [] : ocrAmounts(line);
    all.push(...values);
    if (OCR_TOTAL.test(line) && !skip) {
      if (values.length) keyed.push(values[values.length - 1]);
      else if (i + 1 < lines.length && !OCR_SKIP.test(lines[i + 1])) keyed.push(...ocrAmounts(lines[i + 1]).slice(-1));
    }
  });
  const amount = keyed.length ? Math.max(...keyed) : all.length ? Math.max(...all) : null;
  let date = null;
  for (const m of String(text || '').matchAll(OCR_DATE)) {
    let [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) continue;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCDate() !== d) continue;
    date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    break;
  }
  return { amount: amount == null ? null : Math.round(amount * 100) / 100, date };
}
