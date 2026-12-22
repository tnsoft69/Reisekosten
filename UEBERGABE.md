# Übergabe Reisekosten-App

Alles, was eine neue Sitzung zum Weiterarbeiten braucht. Aktueller Stand: siehe `PROJEKTSTAND.md`.

## Zusammenarbeit mit Thomas

- Thomas schreibt Deutsch; **Antworten auf Deutsch**, kurz und verständlich.
- **Nach jeder Änderung die aktuelle APK hochladen** (`reisekosten-app/Reisekosten-App-<Version>.apk`).
- **Android-App und Web-App immer gleich halten** (Funktionen, Rechenlogik, PDF).
- Optik schlicht, nicht bunt. PDF-Layout „F – Punktlinien“ beibehalten.
- Änderungen ins Repo übernehmen und pushen (GitHub Pages veröffentlicht automatisch).
- Bei Vorschlagswünschen mehrere Varianten zeigen, Thomas wählt.

## Orte

| Was | Wo |
|---|---|
| Android-Quellcode (maßgeblich) | Projektordner `reisekosten-app/quellcode/` (+ `Reisekosten-App-Quellcode.zip`) |
| Web-App-Quellcode | `reisekosten-app/web-app/` (+ `Reisekosten-WebApp.zip`) |
| APKs | `reisekosten-app/Reisekosten-App-1.x.apk` |
| Signaturschlüssel | `reisekosten-app/signatur/` (`reisekosten-release.jks`, `keystore.properties`) |
| GitHub-Repo | `tnsoft69/Reisekosten` (öffentlich), Branch `main`, GitHub Pages aus `main`/Root |
| Web-App online | https://tnsoft69.github.io/Reisekosten/ |
| APK-Download online | https://tnsoft69.github.io/Reisekosten/android.html (Datei `android/Reisekosten-App.apk`) |

Das Repo enthält die **Web-App im Wurzelverzeichnis**, dazu `android/Reisekosten-App.apk` und `android.html`
(Version, Größe und SHA-256 bei jedem Update anpassen). Der Android-Quellcode liegt nur im Projektordner.

## Signaturschlüssel – wichtig

- Alle Updates müssen mit **demselben Schlüssel** signiert werden (Zertifikat SHA-256 `975c2f74…4b41e63`),
  sonst lässt sich die App nicht über die alte installieren.
- **Niemals** `*.jks`, `keystore.properties` oder `local.properties` ins Repo, in die Quellcode-Zip oder in
  `quellcode/` legen. Passwörter nie in Nachrichten oder Dateien wiederholen.

## Android bauen (Cloud-Container)

1. Arbeitskopie anlegen: `cp -r reisekosten-app/quellcode ~/work`.
2. SDK: cmdline-tools, `platforms;android-35`, `build-tools;35.0.0` (z. B. nach `~/android-sdk`);
   `~/work/local.properties` mit `sdk.dir=…` anlegen. `dl.google.com` ist in der Umgebung freigegeben.
3. `signatur/keystore.properties` nach `~/work/` kopieren und `storeFile` auf den **absoluten Pfad** der jks setzen.
4. `repo.maven.apache.org` liefert hier 429 – Init-Skript `~/gradle-init/mirror.gradle` (auch repo1 liefert zeitweise 429: einfach wiederholen, bereits Geladenes bleibt im Cache; `-x lintVitalAnalyzeRelease -x lintVitalRelease` spart Downloads):
   ```groovy
   beforeSettings { s ->
     s.pluginManagement.repositories.maven { name = "central1"; url "https://repo1.maven.org/maven2/" }
     s.dependencyResolutionManagement.repositories.maven { name = "central1"; url "https://repo1.maven.org/maven2/" }
   }
   ```
5. Bauen und testen:
   `./gradlew assembleRelease testDebugUnitTest --no-daemon -q -I ~/gradle-init/mirror.gradle`
   → `app/build/outputs/apk/release/app-release.apk`. Vorher `versionCode`/`versionName` in
   `app/build.gradle.kts` erhöhen.
6. Prüfen: `aapt2 dump badging` (Version), `aapt2 dump permissions` (kein INTERNET), `apksigner verify --print-certs`.
7. Kein Emulator (kein KVM): Oberfläche nur kompilieren, das offen sagen.
8. Zurückspielen nach `quellcode/` **ohne** keystore.properties/local.properties/build, Zip neu erstellen.

Technik-Hinweise: Release mit R8 (`proguard-rules.pro` hält kotlinx.serialization-Klassen), `abiFilters`
arm64-v8a + armeabi-v7a, `useLegacyPackaging = true`. ML Kit `text-recognition:16.0.1` (Modell gebündelt);
INTERNET/ACCESS_NETWORK_STATE per `tools:node="remove"` entfernt. Rechenlogik rein in Kotlin unter `domain/`
(Calculator, Rates, Places, ReceiptText) mit Unit-Tests.

## Web-App

- Dateien: `index.html`, `app.js` (Oberfläche), `calc.js` (Rechenlogik = Calculator.kt), `data.js`
  (Ländertabellen 2023–2026, Orte), `pdf.js`, `db.js` (IndexedDB, Sicherung), `ocr.js` (Texterkennung),
  `sw.js` (Offline), `vendor/` (Preact+htm, jsPDF, `ocr/` Tesseract.js 7 + deutsches Modell).
- Bei jedem Update `APP_VERSION` in `app.js` **und** `VERSION` in `sw.js` erhöhen.
- Tests: `node tests/calc.test.mjs`. Browser-Test mit Playwright (`/opt/node-tools/node_modules/playwright`)
  gegen `python3 -m http.server`. Der Service Worker registriert sich nur unter https (für Offline-Tests
  eine Kopie mit entfernter Prüfung verwenden).
- Deploy: Dateien ins Repo-Wurzelverzeichnis kopieren, committen, pushen.

## Repo und Commits

- Clone nach z. B. `/home/user/reisekosten`, Commit-Autor `tnsoft69 <tnsoft69@users.noreply.github.com>`.
- Push: `git -c push.negotiate=true push origin HEAD:main`.
- `tnsoft69.github.io` ist aus der Cloud nicht erreichbar (Proxy); Pages-Einstellungen kann Claude nicht ändern.

## Daten und Quellen

- Ländertabellen: maschinenlesbar aus https://github.com/david-loe/pauschbetrag-api (`data/*.tsv`), Generator-
  Logik: Namen kürzen (Slowakei, Tschechien, Vereinigtes Königreich, Vereinigte Staaten (USA), Südkorea …),
  Paris-Ort als „Paris u. Dép. 77, 78, 91–95“. Amtliche Kontrolle 2026: BMF-Schreiben vom 05.12.2025
  (PDF bei `www.ihk-muenchen.de`, Host in der Umgebung freigegeben).
- Neues Jahr: Tabelle ergänzen in `domain/Rates.kt` **und** `data.js`/`calc.js`, `LAST_FOREIGN_YEAR` (Ausland)
  bzw. `LAST_DOMESTIC_YEAR` (Inland) erhöhen, `foreign()`/`foreignSource()` um das neue Jahr ergänzen,
  Tests anpassen.
