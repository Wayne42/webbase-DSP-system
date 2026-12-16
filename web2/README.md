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
src/calibration/steps.ts     Ablauf der Kalibrierung (alle Bildschirme, Gruppen)
src/calibration/store.ts     Zustand der Kalibrierung (Schritt, Eingaben, im Browser gespeichert)
src/calibration/demo.ts      PLATZHALTER: Mikrofon und EQ-Rechnung vorgetäuscht (wird ersetzt)
src/components/calibration/  je Schritt eine Datei + Fortschritt, Fußleiste, EQ-Diagramm, CSS
src/pages/CalibrationPage    setzt die Kalibrierung zusammen (wann darf man weiter?)
```
