# Projektstand Reisekosten-App

Stand: 22.12.2026 · Android-App **1.25** (versionCode 26) · Web-App **1.16** (iPhone/iPad)

## Überblick

Erfassung von Reisekostenabrechnungen nach dem Formular „Reisekostenabrechnung“ (Vorlage 2015),
mit Belegfotos, Pauschalen je Jahr und PDF-Ausgabe. Zwei gleichwertige Apps mit gleicher Rechenlogik
und gleichem PDF-Layout:

| | Android-App | Web-App (iPhone/iPad) |
|---|---|---|
| Technik | Kotlin 2.1, Jetpack Compose, Material 3 | Vanilla JS, Preact/htm, jsPDF, IndexedDB, PWA |
| Version | 1.25 | 1.16 |
| Bezug | `Reisekosten-App-1.25.apk`, GitHub Pages `android.html` | https://tnsoft69.github.io/Reisekosten/ |
| Größe | 12 MB | ca. 5 MB Texterkennung zusätzlich, einmalig geladen |

Beide Apps speichern alles nur auf dem Gerät. Es gibt keinen Server, und die Android-App hat keine Internet-Berechtigung.

## Funktionen

- **Start:** Reiter „In Bearbeitung“ und „Archiv“ (= fertiggestellte Abrechnungen), jeweils mit Anzahl.
- **Je Abrechnung im Archiv/in der Liste:** Teilen (mit Datenschutz-Hinweis), PDF öffnen, PDF-Vorschau,
  Löschen (mit Rückfrage), Haken „Betrag erhalten“.
- **Firma*** ganz oben (eigene Karte über „Reise“), wird bei neuen Reisen von der letzten übernommen und steht im PDF
  im PDF nur in der Fußzeile (Zeile unter der Überschrift ab 1.21 entfernt, Wunsch Thomas).
- **Kopf:** Reisender*, Reiseort (Vorschläge: ca. 500 deutsche Orte, ca. 530 Auslandsorte inkl. je ~90–105
  aus AT/CH/NL), Inland/Ausland mit Reiseland, Reisezweck*, Kostenstelle, Reisezeit.
  (*) Pflichtfelder (Firma, Reisender, Reisezweck, Kfz-Kennzeichen bei Tankbelegen) sind rot hinterlegt, solange
  sie leer sind. PDF und Fertigstellen erst, wenn ausgefüllt; sonst Hinweis-Fenster „Pflichtfelder fehlen“ mit Liste.
- **Auslandsort erkannt** (Vorschlag gewählt oder eindeutiger Name getippt) → „Ausland“ + Land + Pauschbetrag
  werden voreingestellt; deutscher Ort → zurück auf Inland. Alles manuell änderbar.
- **Abschnitte:** 1 Verpflegungsmehraufwand Inland, 2 Verpflegungsmehraufwand Ausland, 3 Fahrtkosten
  (inkl. Tankbelege mit Pflicht-Kfz-Kennzeichen), 4 Übernachtungskosten (bis 1.23 „Unterbringungskosten“), 5 Nebenkosten, Kürzung Mahlzeiten,
  Vorschuss, Auszahlungsbetrag. Verpflegungstage automatisch aus der Reisezeit.
- **Pauschalen:** Inland 2014–2027 (2027: § 9 Abs. 4a EStG, Fassung des Gesetzes vom 08.12.2026, und § 5 BRKG am 22.12.2026 geprüft, unverändert). Ausland 2027 vorläufig mit Werten 2026, Hinweis nur bei Auslandsreisen. Ausland: vollständige BMF-Ländertabellen 2023–2026
  (2026 mit BMF-Schreiben vom 05.12.2025 Eintrag für Eintrag abgeglichen, 214 Einträge, keine Abweichung).
  Nicht aufgeführte Länder: Hinweis auf Luxemburg-Satz. Übernachtungspauschale Ausland wird vorgeschlagen.
- **Belege:** Foto (Kamera/Galerie), Kontrolle „Übernehmen“, Zuordnung zur Position, Status-Symbole.
  **Texterkennung** liest Betrag und Datum vom Foto (Android: ML Kit, Web: Tesseract.js; beides offline).
- **Elektronische Signatur** per Finger, **Fertigstellen** (PDF + Teilen, danach im Archiv).
- **PDF:** Layout „F – Punktlinien“ (von Thomas gewählt), Seite 1 bis Unterschrift auf eine Seite skaliert,
  Belegliste und Fotoseiten, Fuß „© Jahr tnSoft · Seite n“, Dateiname `Reise_<Name_des_Reisenden>_TT.MM.JJJJ.pdf` (Enddatum, Leerzeichen → `_`).
  Kopf linksbündig: Titel, dann Reisender/Ort/Reisezweck/Reisedauer in 11 pt fett, darunter Kostenstelle, Pauschalenjahr.
  Hinter der Reisedauer steht die Zahl der Kalendertage, z. B. „(3 Tage)“. Kilometer ohne überflüssige Nachkommastellen.
- **Hotel-Frühstück:** Bei Hotelkosten und mindestens einer Nacht fragt die App in Punkt 4 (spätestens beim Fertigstellen),
  ob Frühstück dabei war, und trägt die Kürzung ein (`breakfastAnswer`; neue Frage, wenn sich Nächte oder Inland/Ausland ändern).
- **Komplettsicherung:** Android ZIP, Web JSON (Symbol ⛁); Wiederherstellen möglich.
- **Hinweis-Fenster (ⓘ):** Datenschutz, Daten nur auf dem Gerät.

## Prüfungen (zuletzt)

- Android: 28 Unit-Tests grün (Rechenlogik, Ländertabelle, Belegtext-Erkennung, Pflichtfelder inkl. Firma/Kfz). Oberfläche nur
  kompiliert, nicht auf einem Gerät getestet (kein Emulator in der Cloud).
- Web: 20 Tests grün (`node tests/calc.test.mjs`); Ende-zu-Ende im Browser (Playwright) getestet, inkl.
  Texterkennung offline.

## Offene Punkte

0. **Auslandspauschalen 2027:** Am 22.12.2026 war kein BMF-Schreiben für 2027 auffindbar (Websuche; IHK München nennt noch das
   Schreiben vom 05.12.2025; BMF-Seite blockt Abrufe aus der Cloud mit einer Captcha-Abfrage). Sobald es vorliegt: Tabelle ergänzen, siehe UEBERGABE.md.
1. **Version 1.25 auf dem Gerät prüfen** (PDF-Kopf ohne Firmenzeile, Reisedauer fett mit Tagen, Frühstücksfrage, Android-PDF nur kompiliert; Web-PDF angesehen) (1.18 war die erste mit R8-Verkleinerung). Bestehende Reise öffnen und
   Beleg fotografieren; bei Problemen funktioniert 1.17 (gleicher Schlüssel). Neues Feld Firma und rote Pflichtfelder ansehen.
2. **PDF-Dateiname am iPhone:** Thomas meldete einen anderen Namen als bei Android. Im Code identisch;
   in Web 1.7.1 wird beim Teilen kein Zusatztitel mehr mitgegeben. Screenshot/Bestätigung von Thomas steht aus.
3. **„PDF“-Knopf am iPhone** (öffnet das PDF in einem neuen Fenster) ist in der installierten Web-App ungetestet.
4. **Unterschrift „nicht ganz angezeigt“** (Meldung zu v1.12, Gerät/Stelle unklar) – Screenshot erbeten.
5. Texterkennung bei echten, schiefen Kassenzetteln noch nicht im Alltag erprobt.

## Weitere Ideen (noch nicht beauftragt)

Reisen durch mehrere Länder (Land je Tag), Leere Positionen im PDF ausblenden, Reise als Vorlage kopieren,
Jahresübersicht/CSV-Export, km-Berechnung zwischen Orten.

## Versionsverlauf (kurz)

1.0 erste APK · 1.1–1.8 Felder, Belege, Signatur, PDF-Layouts, Sicherheit (eigener Release-Schlüssel ab 1.7)
· 1.9–1.12 tnSoft-Copyright, Hinweis-Fenster, PDF-Name, Komplettsicherung · 1.13 VMA vor Fahrtkosten,
Auslandspauschale korrigiert · 1.14 Orte AT/CH/NL, Ausland automatisch · 1.15 weltweite BMF-Tabelle,
Texterkennung, Pflichtfelder · 1.16 Teilen/PDF/Vorschau in der Liste · 1.17 Reiter In Bearbeitung/Archiv,
Knopf Löschen · 1.18 APK 33 → 12 MB, Tabelle 2026 amtlich abgeglichen · 1.19 Pflichtfeld Firma, Pflichtfelder rot hinterlegt,
Hinweis-Fenster bei fehlenden Pflichtfeldern · 1.20 PDF-Kopf linksbündig, Reisender/Ort/Reisezweck groß und fett,
Dateiname mit Namen des Reisenden · 1.21 Firmenzeile oben im PDF entfernt (Firma nur noch in der Fußzeile)
· 1.22 Reisedauer im PDF-Kopf groß und fett · 1.23 Zahl der Reisetage, Kilometer ohne Nachkommastellen, Frage nach Hotel-Frühstück
· 1.24 Punkt 4 heißt „Übernachtungskosten“ statt „Unterbringungskosten“
· 1.25 Inland 2027 geprüft, Ausland 2027 als vorläufig gekennzeichnet.
Web-App: 1.0 … 1.16 jeweils parallel (Web 1.16 = Android 1.25).
