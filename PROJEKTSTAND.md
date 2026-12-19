# Projektstand Reisekosten-App

Stand: 19.12.2026 · Android-App **1.18** (versionCode 19) · Web-App **1.9** (iPhone/iPad)

## Überblick

Erfassung von Reisekostenabrechnungen nach dem Formular „Reisekostenabrechnung“ (Vorlage 2015),
mit Belegfotos, Pauschalen je Jahr und PDF-Ausgabe. Zwei gleichwertige Apps mit gleicher Rechenlogik
und gleichem PDF-Layout:

| | Android-App | Web-App (iPhone/iPad) |
|---|---|---|
| Technik | Kotlin 2.1, Jetpack Compose, Material 3 | Vanilla JS, Preact/htm, jsPDF, IndexedDB, PWA |
| Version | 1.18 | 1.9 |
| Bezug | `Reisekosten-App-1.18.apk`, GitHub Pages `android.html` | https://tnsoft69.github.io/Reisekosten/ |
| Größe | 12 MB | ca. 5 MB Texterkennung zusätzlich, einmalig geladen |

Beide Apps speichern alles nur auf dem Gerät. Es gibt keinen Server, und die Android-App hat keine Internet-Berechtigung.

## Funktionen

- **Start:** Reiter „In Bearbeitung“ und „Archiv“ (= fertiggestellte Abrechnungen), jeweils mit Anzahl.
- **Je Abrechnung im Archiv/in der Liste:** Teilen (mit Datenschutz-Hinweis), PDF öffnen, PDF-Vorschau,
  Löschen (mit Rückfrage), Haken „Betrag erhalten“.
- **Kopf:** Reisender*, Reiseort (Vorschläge: ca. 500 deutsche Orte, ca. 530 Auslandsorte inkl. je ~90–105
  aus AT/CH/NL), Inland/Ausland mit Reiseland, Reisezweck*, Kostenstelle, Reisezeit.
  (*) Pflichtfelder: PDF und Fertigstellen erst, wenn ausgefüllt.
- **Auslandsort erkannt** (Vorschlag gewählt oder eindeutiger Name getippt) → „Ausland“ + Land + Pauschbetrag
  werden voreingestellt; deutscher Ort → zurück auf Inland. Alles manuell änderbar.
- **Abschnitte:** 1 Verpflegungsmehraufwand Inland, 2 Verpflegungsmehraufwand Ausland, 3 Fahrtkosten
  (inkl. Tankbelege mit Pflicht-Kfz-Kennzeichen), 4 Unterbringung, 5 Nebenkosten, Kürzung Mahlzeiten,
  Vorschuss, Auszahlungsbetrag. Verpflegungstage automatisch aus der Reisezeit.
- **Pauschalen:** Inland 2014–2026 (2027 vorläufig). Ausland: vollständige BMF-Ländertabellen 2023–2026
  (2026 mit BMF-Schreiben vom 05.12.2025 Eintrag für Eintrag abgeglichen, 214 Einträge, keine Abweichung).
  Nicht aufgeführte Länder: Hinweis auf Luxemburg-Satz. Übernachtungspauschale Ausland wird vorgeschlagen.
- **Belege:** Foto (Kamera/Galerie), Kontrolle „Übernehmen“, Zuordnung zur Position, Status-Symbole.
  **Texterkennung** liest Betrag und Datum vom Foto (Android: ML Kit, Web: Tesseract.js; beides offline).
- **Elektronische Signatur** per Finger, **Fertigstellen** (PDF + Teilen, danach im Archiv).
- **PDF:** Layout „F – Punktlinien“ (von Thomas gewählt), Seite 1 bis Unterschrift auf eine Seite skaliert,
  Belegliste und Fotoseiten, Fuß „© Jahr tnSoft · Seite n“, Dateiname `Reise_TT.MM.JJJJ.pdf` (Enddatum).
- **Komplettsicherung:** Android ZIP, Web JSON (Symbol ⛁); Wiederherstellen möglich.
- **Hinweis-Fenster (ⓘ):** Datenschutz, Daten nur auf dem Gerät.

## Prüfungen (zuletzt)

- Android: 25 Unit-Tests grün (Rechenlogik, Ländertabelle, Belegtext-Erkennung, Pflichtfelder). Oberfläche nur
  kompiliert, nicht auf einem Gerät getestet (kein Emulator in der Cloud).
- Web: 18 Tests grün (`node tests/calc.test.mjs`); Ende-zu-Ende im Browser (Playwright) getestet, inkl.
  Texterkennung offline.

## Offene Punkte

1. **Version 1.18 auf dem Gerät prüfen:** Erstmals mit R8-Verkleinerung gebaut. Bestehende Reise öffnen und
   Beleg fotografieren; bei Problemen funktioniert 1.17 (gleicher Schlüssel).
2. **PDF-Dateiname am iPhone:** Thomas meldete einen anderen Namen als bei Android. Im Code identisch;
   in Web 1.7.1 wird beim Teilen kein Zusatztitel mehr mitgegeben. Screenshot/Bestätigung von Thomas steht aus.
3. **„PDF“-Knopf am iPhone** (öffnet das PDF in einem neuen Fenster) ist in der installierten Web-App ungetestet.
4. **Unterschrift „nicht ganz angezeigt“** (Meldung zu v1.12, Gerät/Stelle unklar) – Screenshot erbeten.
5. Texterkennung bei echten, schiefen Kassenzetteln noch nicht im Alltag erprobt.

## Weitere Ideen (noch nicht beauftragt)

Reisen durch mehrere Länder (Land je Tag), Frühstück automatisch kürzen bei Hotel, Reise als Vorlage kopieren,
Jahresübersicht/CSV-Export, km-Berechnung zwischen Orten.

## Versionsverlauf (kurz)

1.0 erste APK · 1.1–1.8 Felder, Belege, Signatur, PDF-Layouts, Sicherheit (eigener Release-Schlüssel ab 1.7)
· 1.9–1.12 tnSoft-Copyright, Hinweis-Fenster, PDF-Name, Komplettsicherung · 1.13 VMA vor Fahrtkosten,
Auslandspauschale korrigiert · 1.14 Orte AT/CH/NL, Ausland automatisch · 1.15 weltweite BMF-Tabelle,
Texterkennung, Pflichtfelder · 1.16 Teilen/PDF/Vorschau in der Liste · 1.17 Reiter In Bearbeitung/Archiv,
Knopf Löschen · 1.18 APK 33 → 12 MB, Tabelle 2026 amtlich abgeglichen.
Web-App: 1.0 … 1.9 jeweils parallel (Web 1.9 = Android 1.17/1.18).
