# Reisekosten – Web-App für iPhone und iPad

Gleicher Funktionsumfang und gleiches PDF (Layout „F – Punktlinien“) wie die Android-App 1.8.
Läuft komplett auf dem Gerät: keine Anmeldung, keine Daten im Internet. Nach dem ersten Öffnen auch offline nutzbar.

## Android
Die Android-App gibt es unter `android.html` (Download der signierten APK, aktuell Version 1.25).

## Auf dem iPhone/iPad installieren
1. Die Internetadresse der App in **Safari** öffnen.
2. Unten auf das Teilen-Symbol tippen (Quadrat mit Pfeil nach oben).
3. „**Zum Home-Bildschirm**“ wählen und „Hinzufügen“ tippen.
4. Ab jetzt die App über das Koffer-Symbol auf dem Home-Bildschirm starten (nicht über Safari),
   denn Safari und die installierte App haben getrennte Datenspeicher.

## Wichtig zu den Daten
- Abrechnungen und Belegfotos liegen nur auf dem Gerät.
- Über das Symbol ⛁ oben rechts in der Übersicht ab und zu eine **Sicherung erstellen** (z. B. in „Dateien“/iCloud Drive).
  Mit „Sicherung einlesen“ lassen sich die Daten wiederherstellen oder auf ein anderes Gerät übertragen.
- Wird das App-Symbol vom Home-Bildschirm gelöscht, löscht iOS auch die Daten.

## Technik
Reine statische Webseite (HTML/JS), keine Server-Logik. Dateien: index.html, app.js (Oberfläche),
calc.js (Rechenlogik, aus Calculator.kt übertragen), data.js (Länderpauschalen 2025/2026, Orte),
pdf.js (PDF und Vorschau), db.js (Speicher IndexedDB, Sicherung), sw.js (Offline), vendor/ (Preact+htm, jsPDF).
Bereitstellen: Ordnerinhalt auf einen beliebigen HTTPS-Webspace legen (z. B. GitHub Pages).
Nach Änderungen in sw.js die VERSION erhöhen, damit die Geräte das Update laden.
