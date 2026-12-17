# web2 – neue Weboberfläche (Ionic + React + TypeScript)

Läuft parallel zur alten Oberfläche in `web/`. Stand: nur UI-Gerüst, noch ohne Funktionen.

## Voraussetzung
Node.js ≥ 20.19 (besser 22 LTS).

## Befehle (im Ordner web2/)
```
npm install       # einmalig: Pakete laden
npm run dev       # Entwicklungsserver, http://localhost:5173
npm run build     # Typprüfung + fertige Dateien nach dist/
npm run preview   # dist/ lokal ansehen
npm test          # Tests (Bluetooth-Protokoll, Befehls-Warteschlange)
```

## Aufbau
```
src/main.tsx                 Start: Ionic einrichten, Stile laden
src/App.tsx                  Gerüst: Seitenmenü, Routen, untere Leiste
src/screens.tsx              Liste aller Bildschirme (Pfad, Name, Icon) → Routen, Leiste, Menü
src/components/PageLayout    obere Leiste + Inhalt, für jeden Bildschirm gleich
src/components/AppMenu       Seitenmenü
src/pages/                   je Bildschirm eine Datei
src/components/ThemeSwitch   Umschalter Auto/Hell/Dunkel (im Seitenmenü)
src/theme/variables.css      alle Farben, hell (:root) und dunkel (:root.dark)
src/theme/surfaces.css       Verläufe, Körnung, Karten (Milchglas)
src/theme/noise/             Körnungsbilder (SVG), Stärke dort einstellbar
src/theme/theme.ts           Hell/Dunkel: Klasse "dark" am <html>, Wahl im Browser gespeichert
src/pages/ThemePreviewPage   Farbvorschau (Seitenmenü → Weiteres)
src/config.ts                feste Werte (Bluetooth-UUIDs, Zeiten, Grenzen)
src/services/store.ts        kleiner Zustandsspeicher außerhalb von React (useStore)
src/services/ble/            Bluetooth: index (ble, useBleStatus, useMeter), transport (Verbinden),
                             command-queue (Tempo: max. 3 unterwegs, neuester Wert gewinnt),
                             protocol (Stücke, JSON, Messwerte), speed-test, *.test.ts
src/components/ConnectionButton  Bluetooth-Knopf oben rechts
src/components/SettingSlider Regler mit Titel, Wert und −/+ (wiederverwendbar; optional logarithmisch und Wert antippen = genaue Eingabe)
src/components/ToggleTile    große Umschalt-Kachel (Ton aus, Original hören)
src/components/controls.css  Aussehen der wiederverwendbaren Bedienelemente und Hinweisbanner
src/settings/simple-store.ts Werte von "Einfach" (PLATZHALTER: nur im Browser, später vom ESP32)
src/pages/SimplePage         Bildschirm "Einfach"
src/settings/dsp-store.ts    alle DSP-Einstellungen (Gains, Kompressor, Filter, Limiter, Ton aus; PLATZHALTER: nur im Browser)
src/settings/compressor.ts   Kennlinien-Formel (gleich wie Firmware writeCompressor → synchron halten!)
src/settings/eq.ts           Frequenzgang der EQ-Filter (gleiche Biquad-Formel wie Firmware → synchron halten!)
src/components/advanced/     Bausteine für "Erweitert": Kennlinien (7 Bänder), EQ-Graph, Filter-Zeile, Zahlenformat
src/pages/AdvancedPage       Bildschirm "Erweitert": Eingang → Dynamik → Equalizer → Ausgang; System-Aktionen im schwebenden Knopf
src/components/PillGroup     kompakte Auswahl (L/R, Einheit, Band), wiederverwendbar
src/diagnosis/store.ts       Zustand "Diagnose": Live an/aus, Anhalten, Kanal, Einheit, Umgehen (nicht gespeichert), Testsignale
src/diagnosis/levels.ts      Umrechnung Rohwert ↔ dBFS, Leistungs-Summe, Testsignal-Spitzen (Stand alte Firmware)
src/diagnosis/demo.ts        PLATZHALTER: vorgetäuschte Messwerte (rechnen die Kette mit den Einstellungen nach)
src/components/diagnosis/    Ausgangspegel, Band-Diagramm vorher/nachher, Testsignale, Messtabelle
src/pages/DiagnosisPage      Bildschirm "Diagnose"
src/calibration/steps.ts     Ablauf der Kalibrierung (alle Bildschirme, Gruppen)
src/calibration/store.ts     Zustand der Kalibrierung (Schritt, Eingaben, im Browser gespeichert)
src/calibration/demo.ts      PLATZHALTER: Mikrofon und EQ-Rechnung vorgetäuscht (wird ersetzt)
src/components/calibration/  je Schritt eine Datei + Fortschritt, Fußleiste, EQ-Diagramm, CSS
src/pages/CalibrationPage    setzt die Kalibrierung zusammen (wann darf man weiter?)
```
