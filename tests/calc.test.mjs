import assert from 'node:assert/strict';
import * as C from '../calc.js';
import { FOREIGN_PLACES } from '../data.js';
const trip = (y = 2026, o = {}) => C.normalizeTrip({ id: 't', rateYear: y, ...o });
const rc = (id, position, amount, extra = {}) => ({ id, position, amount, description: '', date: '', photoFile: null, licensePlate: '', ...extra });
const eq = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} != ${b}`);
const tests = {
  ratesPerYear() { eq(C.domesticRates(2015).mealSmall, 12); eq(C.domesticRates(2019).mealLarge, 24); eq(C.domesticRates(2026).lunchDinnerCut, 11.2); eq(C.domesticRates(2027).mealLarge, 28); eq(C.domesticRates(2027).kmCar, 0.3); assert.equal(C.statusText(2027, false), null); assert.ok(C.statusText(2027, true)); assert.equal(C.statusText(2026, true), null); assert.equal(C.yearSuffix(2027), ' (Ausland vorläufig)'); assert.ok(C.foreignSource(2027).startsWith('vorläufig')); assert.ok(C.statusText(2028, false)); },
  foreignTables() { const at = C.foreignRates(2026).find(x => x.country === 'Österreich'); eq(at.large, 50); eq(at.small, 33); eq(C.foreignRates(2025).find(x => x.country === 'Niederlande').large, 47); eq(C.foreignRates(2026).find(x => x.country === 'Niederlande').large, 58); assert.equal(C.foreignRates(2015).length, 0); },
  dayCountsOneDay() { const t = trip(2026, { startDate: '2026-03-02', startTime: '07:00', endDate: '2026-03-02', endTime: '15:30' }); assert.deepEqual(C.dayCounts(t), { oneDay: 1, arrival: 0, intermediate: 0, departure: 0 }); assert.equal(C.dayCounts({ ...t, endTime: '15:00' }).oneDay, 0); },
  dayCountsMultiDay() { const t = trip(2026, { startDate: '2026-03-02', endDate: '2026-03-05' }); assert.deepEqual(C.dayCounts(t), { oneDay: 0, arrival: 1, intermediate: 2, departure: 1 }); assert.equal(C.dayCounts({ ...t, endDate: '2026-03-03' }).intermediate, 0); assert.equal(C.dayCounts({ ...t, startDate: '2026-03-28', endDate: '2026-03-31' }).intermediate, 2); },
  fullExample2026() {
    let t = trip(2026, { startDate: '2026-03-02', startTime: '06:00', endDate: '2026-03-04', endTime: '20:00', kmDriven: 412, breakfastsDomestic: 2, advanceAmount: 100,
      receipts: [rc('r1', 'HOTEL', 120), rc('r2', 'HOTEL', 115.5), rc('r3', 'PARKING', 12), rc('r4', 'TAXI', 23.4)] });
    t = C.applyAutoDays(t); const s = C.summarize(t);
    eq(s.car, 123.6); eq(s.travelTotal, 147); eq(s.lodgingTotal, 235.5); eq(s.domTotal, 56); eq(s.incidentalTotal, 12); eq(s.grossTotal, 450.5); eq(s.cutTotal, 11.2); eq(s.payout, 339.3);
  },
  overrideBeatsReceipts() { const t = trip(2026, { receipts: [rc('r', 'TAXI', 10)], amountOverrides: { TAXI: 15 } }); eq(C.summarize(t).taxi, 15); eq(C.receiptSum(t, 'TAXI'), 10); },
  form2015Values() { const s = C.summarize(trip(2015, { kmDriven: 100, domOneDayTrips: 1, breakfastsDomestic: 1, domArrivalDays: 1 })); eq(s.car, 30); eq(s.domTotal, 24); eq(s.cutTotal, 4.8); },
  foreignDaysAndCuts() { let t = trip(2026, { startDate: '2026-05-04', endDate: '2026-05-06', abroad: true, country: 'Schweiz – im Übrigen' }); t = { ...C.applyAutoDays(t), breakfastsAbroad: 2, lunchDinnersAbroad: 1 }; const s = C.summarize(t); eq(s.foreignTravelDays, 94); eq(s.foreignFullDays, 70); eq(s.breakfastAbroadRate, 14); eq(s.cutTotal, 56); },
  cutsNeverExceed() { eq(C.summarize(trip(2026, { domOneDayTrips: 1, breakfastsDomestic: 1, lunchDinnersDomestic: 2 })).cutTotal, 14); },
  moneyParsing() { eq(C.Money.parse('1.234,56'), 1234.56); eq(C.Money.parse('12,50 €'), 12.5); eq(C.Money.parse('12.50'), 12.5); eq(C.Money.parse(''), 0); assert.equal(C.Money.parse('abc'), null); assert.equal(C.Money.format(1234.5), '1.234,50'); },
  fuel() { const t = trip(2026, { receipts: [rc('f1', 'FUEL', 65.3, { licensePlate: 'M-AB 123', photoFile: 'a' }), rc('f2', 'FUEL', 20, { licensePlate: 'M-AB 123' }), rc('t', 'TAXI', 10, { photoFile: 'b' })] }); eq(C.summarize(t).fuel, 85.3); eq(C.summarize(t).travelTotal, 95.3); assert.equal(C.receiptsWithoutPhoto(t), 1); assert.equal(C.lastLicensePlate(t), 'M-AB 123'); },
  missing() { const t = trip(2026, { amountOverrides: { PARKING: 5 } }); assert.equal(C.missingReceipt(t, 'PARKING'), true); assert.equal(C.missingReceipt(t, 'TAXI'), false); },
  autoDays() {
    const dom = C.applyAutoDays(trip(2026, { startDate: '2026-05-04', endDate: '2026-05-07' }));
    assert.equal(dom.domIntermediateDays, 2); assert.equal(dom.foreignFullDays.days, 0);
    const ab = C.applyAutoDays({ ...dom, abroad: true, country: 'Österreich' });
    assert.equal(ab.domArrivalDays, 0); assert.equal(ab.foreignTravelDays.days, 2); assert.equal(ab.foreignFullDays.days, 2); eq(ab.foreignFullDays.ratePerDay, 50); eq(ab.foreignTravelDays.ratePerDay, 33); assert.equal(ab.foreignFullDays.country, 'Österreich');
    const one = trip(2026, { startDate: '2026-05-04', endDate: '2026-05-04', domOneDayTrips: 1 }); assert.deepEqual(C.applyAutoDays(one), one);
  },
  foreignPlainName() {
    assert.equal(C.findForeign(2026, 'frankreich').displayName, 'Frankreich – im Übrigen');
    assert.equal(C.findForeign(2026, ' Österreich ').displayName, 'Österreich');
    assert.equal(C.findForeign(2026, 'Rom').displayName, 'Italien – Rom');
    assert.equal(C.findForeign(2026, 'Vereinigte Staaten (USA)').displayName, 'Vereinigte Staaten (USA) – im Übrigen');
    const t = C.applyAutoDays(trip(2026, { startDate: '2026-05-04', endDate: '2026-05-06', abroad: true, country: 'Frankreich' }));
    eq(t.foreignFullDays.ratePerDay, 53); eq(t.foreignTravelDays.ratePerDay, 36); eq(C.summarize(t).foreignTotal, 125);
  },
  foreignPlaceSetsAbroad() {
    const base = trip(2026, { startDate: '2026-05-04', endDate: '2026-05-06' });
    const wien = C.withDestination(base, 'Wien');
    assert.equal(wien.abroad, true); assert.equal(wien.country, 'Österreich'); eq(wien.foreignFullDays.ratePerDay, 50); eq(wien.lodgingFlatRateAbroad, 117);
    assert.equal(C.withDestination(base, 'Bern').country, 'Schweiz – Bern');
    assert.equal(C.withDestination(base, 'Zürich').country, 'Schweiz – im Übrigen');
    assert.equal(C.withDestination(base, 'utrecht').country, 'Niederlande');
    const ny = C.withDestination(base, 'New York'); assert.equal(ny.country, 'Vereinigte Staaten (USA) – New York City'); eq(ny.foreignFullDays.ratePerDay, 66);
    const back = C.withDestination(wien, 'München'); assert.equal(back.abroad, false); assert.equal(back.domArrivalDays, 1);
    assert.equal(C.withDestination(wien, 'Irgendwo').abroad, true);
    assert.equal(C.isCompleteName('Salzburg'), true); assert.equal(C.isCompleteName('Wien'), false); assert.equal(C.isCompleteName('Salz'), false);
  },
  worldwideCountryTable() {
    eq(C.findForeign(2026, 'Pakistan').large, 41); eq(C.findForeign(2026, 'Pakistan').lodging, 199);
    assert.equal(C.findForeign(2026, 'USA').displayName, 'Vereinigte Staaten (USA) – im Übrigen');
    assert.equal(C.findForeign(2026, 'England').displayName, 'Vereinigtes Königreich – im Übrigen');
    assert.equal(C.findForeign(2026, 'Holland').displayName, 'Niederlande');
    assert.equal(C.findForeign(2026, 'Neu Delhi').displayName, 'Indien – Neu Delhi');
    assert.equal(C.findForeign(2026, 'Hongkong').displayName, 'China – Hongkong');
    assert.equal(C.withDestination(trip(2026), 'Osaka').country, 'Japan – Osaka');
    assert.equal(C.findForeign(2026, 'Atlantis'), null);
    eq(C.findForeign(2024, 'Österreich').large, 50); eq(C.findForeign(2023, 'Österreich').large, 40);
    assert.equal(C.foreignRates(2022).length, 0);
    const unresolved = Object.entries(FOREIGN_PLACES).filter(([p, c]) => !C.findForeign(2026, p) && !C.findForeign(2026, c));
    assert.deepEqual(unresolved, []);
  },
  requiredFields() {
    assert.deepEqual(C.missingRequired(trip(2026)), ['Firma', 'Reisender', 'Reisezweck']);
    assert.deepEqual(C.missingRequired(trip(2026, { company: 'tnSoft', traveler: 'Thomas', purpose: ' ' })), ['Reisezweck']);
    const ok = { company: 'tnSoft', traveler: 'Thomas', purpose: 'Messe' };
    assert.deepEqual(C.missingRequired(trip(2026, ok)), []);
    assert.deepEqual(C.missingRequired(trip(2026, { ...ok, receipts: [{ id: 'r', position: 'FUEL', amount: 50, licensePlate: '' }] })), ['Kfz-Kennzeichen bei Tankbeleg']);
    assert.deepEqual(C.missingRequired(trip(2026, { ...ok, receipts: [{ id: 'r', position: 'FUEL', amount: 50, licensePlate: 'M-AB 1' }] })), []);
  },
  tripDaysAndKm() {
    const t = trip(2026, { startDate: '2026-12-16', endDate: '2026-12-18' });
    assert.equal(C.tripDaysText(t), ' (3 Tage)');
    assert.equal(C.tripDaysText({ ...t, endDate: '2026-12-16' }), ' (1 Tag)');
    assert.equal(C.tripDaysText({ ...t, endDate: '' }), ''); assert.equal(C.tripDaysText({ ...t, endDate: '2026-12-01' }), '');
    assert.equal(C.tripDays(trip(2026, { startDate: '2026-12-30', endDate: '2027-01-02' })), 4);
    assert.equal(C.Money.formatKm(412), '412'); assert.equal(C.Money.formatKm(412.5), '412,5'); assert.equal(C.Money.formatKm(1234), '1.234'); assert.equal(C.Money.formatKm(0), '0');
  },
  hotelBreakfast() {
    const base = C.applyAutoDays(trip(2026, { startDate: '2026-05-04', endDate: '2026-05-06' }));
    assert.equal(C.needsBreakfastAnswer(base), false);                                  // kein Hotel
    const hotel = { ...base, receipts: [rc('h', 'HOTEL', 200)] };
    assert.equal(C.needsBreakfastAnswer(hotel), true);
    assert.equal(C.needsBreakfastAnswer({ ...base, amountOverrides: { HOTEL: 90 } }), true);
    assert.equal(C.needsBreakfastAnswer({ ...hotel, endDate: '2026-05-04' }), false);   // keine Nacht
    assert.equal(C.needsBreakfastAnswer({ ...hotel, breakfastsDomestic: 1 }), false);   // von Hand eingetragen
    const yes = C.withBreakfasts(hotel, 5); assert.equal(yes.breakfastsDomestic, 2); eq(C.summarize(yes).cutTotal, 11.2);
    assert.equal(C.needsBreakfastAnswer(yes), false);
    const no = C.withBreakfasts(hotel, 0); eq(C.summarize(no).cutTotal, 0); assert.equal(C.needsBreakfastAnswer(no), false);
    assert.equal(C.needsBreakfastAnswer({ ...yes, endDate: '2026-05-07' }), true);      // andere Reisezeit
    const at = C.withDestination(yes, 'Wien'); assert.equal(C.needsBreakfastAnswer(at), true);
    const at2 = C.withBreakfasts(at, 2); assert.equal(at2.breakfastsDomestic, 0); assert.equal(at2.breakfastsAbroad, 2); eq(C.summarize(at2).cutTotal, 20);
  },
  receiptText() {
    const P = C.parseReceiptText;
    assert.deepEqual(P('REWE Markt GmbH\nBananen 1,99\nWasser 6x1,5l 3,54\nPfand 1,50\nSUMME EUR 9,52\nGegeben Bar 20,00\nRückgeld 10,48\nMwSt 7% 0,52 Netto 7,48\n12.03.2026 14:22'), { amount: 9.52, date: '2026-03-12' });
    assert.deepEqual(P('ARAL\nSuper E10 45,23 l\n1,799 EUR/l\nBetrag EUR 81,37\nGirocard 81,37\nUSt 19% 12,99\nDatum 04.05.26'), { amount: 81.37, date: '2026-05-04' });
    assert.deepEqual(P('Hotel Adler\nÜbernachtung 2 x 89,00 178,00\nGesamtbetrag 1.203,00\nNetto 1.010,92\nDatum: 31.12.2025'), { amount: 1203, date: '2025-12-31' });
    assert.deepEqual(P('Kiosk\n3,20\n1,80\n27.02.2026'), { amount: 3.2, date: '2026-02-27' });
    assert.deepEqual(P('Taxi Müller\nZu zahlen\n23,40 EUR\n31.02.2026 01.04.2026'), { amount: 23.4, date: '2026-04-01' });
    assert.deepEqual(P('nur Text'), { amount: null, date: null });
  },
};
let fail = 0;
for (const [n, f] of Object.entries(tests)) { try { f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, e.message); } }
process.exit(fail ? 1 : 0);
