# Hörgeräte-Funktionen – Änderungen

ADAU1452-DSP (96 kHz) bildet Hörgeräte-Funktionen für Stereo-Lautsprecher nach. Der ESP32 stellt alles über die Weboberfläche ein.

```
Eingang → PreGain → Kompressor + Expander (4 Bänder) → EQ (8 Filter) → PostGain → Limiter → Mute → Ausgang
```

## Komponenten

| Komponente | Werte (Start / Bereich) | Begründung |
|---|---|---|
| PreGain | 0 dB / −30 … +30 dB | Passt den Eingangspegel an, bevor Kompressor und Expander ihre Schwellen anwenden. |
| Expander (Teil des Kompressors) | Schwelle −60 dBFS, 1:2, max. −40 dB / Schwelle −100 dBFS … Kompressor-Schwelle | Senkt Rauschen ab, bevor der EQ es anhebt. Kein eigener Block nötig, er wirkt pro Band wie bei Hörgeräten. |
| Kompressor (WDRC), 4 Bänder | Trennung 700 / 1500 / 3500 Hz, Schwelle −40 dBFS, Ratio 2:1 / Schwelle −90 … 0 dBFS, Ratio 1 … 10 | Leise Töne werden voll angehoben, laute weniger. Pro Band, weil der Hörverlust von der Frequenz abhängt. Er senkt nur ab, die Anhebung macht der EQ. |
| Kompressor-Zeiten | Hold 5 ms, Attack/Release fest in SigmaStudio (Ziel 5 / 100 ms) | Folgen den Silben der Sprache, ohne zu „pumpen“. |
| Cross Link (Kompressor) | aus | Mit Cross Link an war der rechte Kanal stumm. L und R regeln deshalb getrennt, aber mit gleichen Kurven. |
| EQ, 8 Filter | 250, 500, 1k, 2k, 4k, 6k, 8k, 16k Hz, Q 1,4, Gain aus dem Hörtest | Frequenzabhängige Anhebung nach Audiogramm. Bypass = neutrale Koeffizienten. |
| PostGain | 0 dB / −30 … +30 dB | Gesamtlautstärke. Sitzt vor dem Limiter, damit der Limiter unabhängig von der Lautstärke schützt. |
| Limiter | −3 dBFS / −24 … −3 dBFS, aus = +27 dBFS | Schützt Ohren und Lautsprecher und fängt EQ-Spitzen ab. Gesteuert über gegenläufige Pre/Post-Gains, weil die Kennlinie im DSP eine feste Tabelle ist. Grenze in dBFS, nicht in dB SPL. |
| Mute | Start: Ton an | Startwert wie im DSP, damit nach dem Einschalten nicht alles stumm ist. |
| Diagnose (8-Band-Pegel) | 4 Messpunkte: vorher L/R (nach dem Eingang), nachher L/R (vor dem Ausgang) | Zeigt pro Band, was die ganze Kette verändert. |
| Ausgangspegel | L/R am Ausgang, Live-Messwerte standardmäßig aus | Bisher als „Eingangspegel“ beschriftet, misst aber am Ende der Kette. Die laufende Abfrage verursachte ein Störgeräusch, deshalb per Schalter abschaltbar (aus = der DSP wird gar nicht abgefragt). |
| Kalibrierung | Versatz dBFS → dB SPL, Mikrofon-Korrektur Startwert 112,4 dB | Handy-Mikrofon misst am Hörplatz, gleichzeitig der Ausgangspegel des DSP. Danach zeigen Ausgangspegel und Limiter reale Lautstärken. Ohne Schallpegelmesser ca. ±5 dB genau, mit Referenzwert genau. |

## Weitere Änderungen

- **Einstellungen auf dem ESP32:** Sie liegen im NVS, bleiben also auch beim Flashen neuer Firmware erhalten. Nach dem Einschalten werden sie automatisch an den DSP gesendet, außerdem per Knopf „Alle an DSP senden“. Die Weboberfläche lädt alle Werte vom ESP32, damit es nur eine gültige Quelle gibt.
- **DSP-Adressen:** Jeder SigmaStudio-Export kann alle Adressen verschieben, auch die Safeload-Register. Deshalb nach jedem Export `firmware/include/DSPSignals.h` mit `dsp/ParamAddress.dat` abgleichen.
- **Fehler behoben:** Neue Filterwerte heben den Bypass jetzt auch in der Firmware auf, nicht nur in der Oberfläche.
- **Diagnose-Bypass:** In der Diagnose lassen sich EQ, Kompressor, Expander und Limiter einzeln oder alle zusammen umgehen, außerdem lässt sich die Anzeige anhalten. Der Bypass wird nicht gespeichert, damit ein vergessener Bypass nach einem Neustart weg ist.
- **Neue Befehle:** `/limiter`, `/compressor`, `/settings`, `/applyAll`, `/diagBypass` (alle in `firmware/src/Api.cpp`).
- **Nur noch Bluetooth, kein WLAN:** Der ESP32 wird ausschließlich per Bluetooth gesteuert (BLE, Gerät „DSP-Hoergeraet“, Kopplung mit PIN). Die Weboberfläche liegt im Ordner `web/` und wird als installierbare App (PWA) auf GitHub Pages veröffentlicht. Grund: Bluetooth und Mikrofon brauchen im Browser HTTPS, das der ESP32 nicht liefern kann. Der WLAN-Teil (Webserver, Access Point, Dateisystem) wurde entfernt, damit das Programm einfacher und verständlicher wird.

## Offen

- Test auf der Hardware, inkl. Format der Diagnose-Werte.
- Kalibrierung auf der Hardware durchführen. Der Hörtest misst noch im Browser-Pegel, nicht in dB SPL.
