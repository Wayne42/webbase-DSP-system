# Webbase-DSP-System

Ein Hochschulprojekt: Ein [ADAU1452](#abk-adau1452)-[DSP](#abk-dsp) (48 [kHz](#abk-hz)) bildet Hörgeräte-Funktionen für Stereo-Lautsprecher nach. Ein [ESP32](#abk-esp32) steuert den [DSP](#abk-dsp) per [SPI](#abk-spi). Bedient wird alles über eine Weboberfläche, die per Bluetooth mit dem [ESP32](#abk-esp32) spricht. Das Repository enthält die [ESP32](#abk-esp32)-Firmware, die Weboberfläche und die [DSP](#abk-dsp)-Konfiguration.

+ Geräte:
    + [ESP32](#abk-esp32) (Arduino)
    + [ADAU1452](#abk-adau1452)-Board [ebay](https://www.ebay.de/itm/156411835090)

| Bild | Beschreibung |
|------------|-------------|
| ![DSP GUI](./docs/images/Full-Hardware-Setup.jpg) | Hardware-Aufbau |
| ![Web Interface](./docs/images/WebUI_ESP-Project.png) | Weboberfläche |

---

## Inhalt
- [Installation](#installation)
- [Bedienung](#bedienung)
- [Signalkette und Komponenten](#signalkette-und-komponenten)
- [Weitere Hinweise](#weitere-hinweise)
- [dB-Rechnungen nachvollziehen](#db-rechnungen-nachvollziehen)
- [Projektstruktur](#projektstruktur)
- [Abkürzungsverzeichnis](#abkürzungsverzeichnis)

---

## Installation

1. Repository klonen:
```bash
git clone https://github.com/lucae98/webbase-DSP-system.git
cd webbase-DSP-system
```

2. PlatformIO-Projekt öffnen ([ESP32](#abk-esp32), Ordner `firmware/`):
    + [VS Code](#abk-vscode) mit der PlatformIO-Erweiterung verwenden
    + In `platformio.ini` das passende [ESP32](#abk-esp32)-Board wählen

3. Weboberfläche (Ordner `web/`):
    + Wird automatisch auf GitHub Pages veröffentlicht (siehe `.github/workflows/pages.yml`)
    + Lokal testen: `cd web && python -m http.server 8000` &rarr; `http://localhost:8000` in Chrome oder Edge öffnen (per Doppelklick auf die Datei lädt sie nicht)
    + Web Bluetooth gibt es nur in Chrome und Edge (Android, Windows, macOS) und nur über [HTTPS](#abk-https) oder localhost

4. [Sigma Studio](https://www.analog.com/en/resources/evaluation-hardware-and-software/software/ss_sigst_02.html) 4.7 ([ADAU1452](#abk-adau1452)) installieren
    + Konfiguration prüfen und anpassen
    + Weitere Infos in den Sigma-Studio-Tutorials
    + Verbindung über einen [JTAG](#abk-jtag)-Adapter wie diesen: [TinySine-USBi-JTAG](https://www.hs-sound.de/TinySine-USBi-JTAG)
    + [USBi](#abk-usbi) und [ESP32](#abk-esp32) nicht gleichzeitig auf dem [SPI](#abk-spi)-Bus betreiben

5. Anschlüsse:

    + Die Pins können je nach Board abweichen.

    + **[SPI](#abk-spi):**

        | Gerät | Pin | &rarr; | Gerät | Pin |
        |--------|-----|--------|--------|-----|
        |[ESP32](#abk-esp32) [MOSI](#abk-mosi)|23|&rarr;|ADAU [MOSI](#abk-mosi)|[MOSI](#abk-mosi)|
        |[ESP32](#abk-esp32) [MISO](#abk-miso)|19|&rarr;|ADAU [MISO](#abk-miso)|[MISO](#abk-miso)|
        |[ESP32](#abk-esp32) [CLK](#abk-clk)|18|&rarr;|ADAU [CLK](#abk-clk)|[CLK](#abk-clk)|
        |[ESP32](#abk-esp32) [CS](#abk-cs)|5|&rarr;|ADAU [CS](#abk-cs)|[CS](#abk-cs)|
        |[ESP32](#abk-esp32) [GND](#abk-gnd)|[GND](#abk-gnd)|&rarr;|ADAU [GND](#abk-gnd)|[GND](#abk-gnd)|
        |Netzteil|[USB](#abk-usb)|&rarr;|[ESP32](#abk-esp32)|Micro [USB](#abk-usb)|
        |Netzteil|[USB](#abk-usb)|&rarr;|ADAU |Nur ein Micro-[USB](#abk-usb) nötig|

    + **Audio:**

        | Gerät | Pin | &rarr; | Gerät |
        |--------|-----|--------|--------|
        |ADAU IN [L](#abk-lr) |RED IN 1|&rarr;|Audioquelle [L](#abk-lr)|
        |ADAU IN [R](#abk-lr) |RED IN 2|&rarr;|Audioquelle [R](#abk-lr)|
        |ADAU OUT [L](#abk-lr) |GREEN OUT 1|&rarr;|Audioziel [L](#abk-lr)|
        |ADAU OUT [R](#abk-lr) |GREEN OUT 2|&rarr;|Audioziel [R](#abk-lr)|


## Bedienung

 + **[ESP32](#abk-esp32)-Firmware:** In [VS Code](#abk-vscode) mit PlatformIO flashen (`pio run -t upload`).
 + **[ADAU1452](#abk-adau1452)-Firmware:** SigmaStudio-Projekt öffnen und auf den [DSP](#abk-dsp) laden. Für den Self-Boot ins [EEPROM](#abk-eeprom) schreiben, sonst startet der [DSP](#abk-dsp) mit einem alten Programm.
 + **Weboberfläche:** GitHub-Pages-Seite in Chrome oder Edge öffnen &rarr; „Per Bluetooth verbinden“ &rarr; „DSP-Hoergeraet“ wählen &rarr; [PIN](#abk-pin) 246813 (siehe `firmware/include/BleHandler.h`). Die Seite lässt sich als App installieren ([PWA](#abk-pwa)).
 + **Ansichten:** Equalizer (alle Einstellungen, Ausgangspegel, Diagnose) und Kalibrierung & Hörtest (misst den Hörplatz mit dem Handy-Mikrofon ein, macht einen Hörtest und stellt [EQ](#abk-eq), Kompressor und Expander passend ein).


## Signalkette und Komponenten

```
Eingang → PreGain → Kompressor + Expander (4 Bänder) → EQ (8 Filter) → PostGain → Limiter → Mute → Ausgang
```

| Komponente | Werte (Start / Bereich) | Begründung |
|---|---|---|
| PreGain | 0 [dB](#abk-db) / −30 … +30 [dB](#abk-db) | Passt den Eingangspegel an, bevor Kompressor und Expander ihre Schwellen anwenden. |
| Expander (Teil des Kompressors) | Schwelle −60 [dBFS](#abk-dbfs), 1:2, max. −40 [dB](#abk-db) / Schwelle −100 [dBFS](#abk-dbfs) … Kompressor-Schwelle | Senkt Rauschen ab, bevor der [EQ](#abk-eq) es anhebt. Kein eigener Block nötig, er wirkt pro Band wie bei Hörgeräten. |
| Kompressor ([WDRC](#abk-wdrc)), 4 Bänder | Trennung 700 / 1500 / 3500 [Hz](#abk-hz), Schwelle −40 [dBFS](#abk-dbfs), Ratio 2:1 / Schwelle −90 … 0 [dBFS](#abk-dbfs), Ratio 1 … 10 | Leise Töne werden voll angehoben, laute weniger. Pro Band, weil der Hörverlust von der Frequenz abhängt. Er senkt nur ab, die Anhebung macht der [EQ](#abk-eq). |
| Kompressor-Zeiten | Hold 5 [ms](#abk-ms), Attack/Release fest in SigmaStudio (Ziel 5 / 100 [ms](#abk-ms)) | Folgen den Silben der Sprache, ohne zu „pumpen“. |
| Cross Link (Kompressor) | aus | Mit Cross Link an war der rechte Kanal stumm. [L](#abk-lr) und [R](#abk-lr) regeln deshalb getrennt, aber mit gleichen Kurven. |
| [EQ](#abk-eq), 8 Filter | 250, 500, 1[k](#abk-hz), 2[k](#abk-hz), 4[k](#abk-hz), 6[k](#abk-hz), 8[k](#abk-hz), 16[k](#abk-hz) [Hz](#abk-hz), [Q](#abk-q) 1,4 … 2,8, Gain aus dem Hörtest (Filter 8 bleibt dabei neutral) | Frequenzabhängige Anhebung nach Audiogramm. Bypass = neutrale Koeffizienten. |
| PostGain | 0 [dB](#abk-db) / −30 … +30 [dB](#abk-db) | Gesamtlautstärke. Sitzt vor dem Limiter, damit der Limiter unabhängig von der Lautstärke schützt. |
| Limiter | −3 [dBFS](#abk-dbfs) / −24 … −3 [dBFS](#abk-dbfs), aus = +27 [dBFS](#abk-dbfs) | Schützt Ohren und Lautsprecher und fängt [EQ](#abk-eq)-Spitzen ab. Gesteuert über gegenläufige Pre/Post-Gains, weil die Kennlinie im [DSP](#abk-dsp) eine feste Tabelle ist. Grenze in [dBFS](#abk-dbfs), nicht in [dB SPL](#abk-dbspl). |
| Mute | Start: Ton an | Startwert wie im [DSP](#abk-dsp), damit nach dem Einschalten nicht alles stumm ist. |
| Diagnose (7-Band-Pegel, 250 [Hz](#abk-hz) bis 8 [kHz](#abk-hz)) | 4 Messpunkte: vorher [L](#abk-lr)/[R](#abk-lr) (nach dem Eingang), nachher [L](#abk-lr)/[R](#abk-lr) (vor dem Ausgang) | Zeigt pro Band, was die ganze Kette verändert. |
| Nutzen der Hörhilfe (Diagnose, „dB am Hörplatz“) | hörbarer Anteil ohne / mit Hörhilfe und wie viel leiser man stellen kann | Rechnet die Pegel mit der Messtabelle vom Einmessen in echte Lautstärke um und vergleicht sie mit der Hörschwelle (Näherung nach ANSI S3.5). „Ohne“ heißt: gleiche Verstärkerstellung, aber ohne PreGain, Kompressor, [EQ](#abk-eq) und PostGain. |
| Testsignale im Browser (Diagnose) | bis zu 12 Töne und Rauschen gleichzeitig, −80 … −10 [dBFS](#abk-dbfs), 20 [Hz](#abk-hz) … 20 [kHz](#abk-hz) | Spielt das Gerät ab, das am Eingang des [ADAU1452](#abk-adau1452) hängt (Seite dort mit `#testsignale` öffnen). Sie laufen durch die ganze Kette, so sieht man in der Diagnose, was PreGain, Kompressor, Expander und [EQ](#abk-eq) machen. |
| Ausgangspegel | [L](#abk-lr)/[R](#abk-lr) am Ausgang, Live-Messwerte standardmäßig aus | Misst am Ende der Kette. Die laufende Abfrage verursachte ein Störgeräusch, deshalb per Schalter abschaltbar (aus = der [DSP](#abk-dsp) wird gar nicht abgefragt). |
| PreGain aus dem Hörtest (Mindest-Boost) | Rauschen wird lauter, bis man es gerade hört; Anhebung 0 … +20 [dB](#abk-db), dabei PostGain −10 [dB](#abk-db) | Leise Stellen der Musik (−60 [dBFS](#abk-dbfs)) sollen gerade hörbar ankommen. Vorher wird alles zurückgesetzt, damit alte Einstellungen das Ergebnis nicht verfälschen. |
| Einmessen | Versatz [dBFS](#abk-dbfs) → [dB SPL](#abk-dbspl), insgesamt und je Band; Mikrofon-Korrektur 112,4 [dB](#abk-db) | Das Handy-Mikrofon misst am Hörplatz, wie laut der [DSP](#abk-dsp) dort ankommt. Nur so ist die Hörschwelle mit normalem Hören und normaler Sprache vergleichbar. Ca. ±5 [dB](#abk-db) genau. |
| Hörtest | 7 schmale Rauschbänder 250 [Hz](#abk-hz) … 8 [kHz](#abk-hz), gehört: 10 [dB](#abk-db) leiser, nicht gehört: 5 [dB](#abk-db) lauter | Feste Stufen sind genauer als ein gleitend lauter werdender Ton. Rauschbänder schwanken im Raum weniger als Sinustöne. Alternativ stellt man jeden Ton per Regler selbst gerade noch hörbar ein (schneller, etwas ungenauer). Jeder Schritt und jede Frequenz lässt sich einzeln wiederholen. |
| [EQ](#abk-eq) aus dem Hörtest | Hörschwelle + 5 [dB](#abk-db) − Sprachpegel (mit PreGain), dazu 15 / 30 / 45 % des Hörverlusts, den der PreGain nicht ausgleicht, ab 10 [dB](#abk-db), höchstens 15 [dB](#abk-db) | Sprache wird hörbar, schlecht gehörte Bereiche zusätzlich deutlicher. Jedes Band für sich; die Überlappung der Filter ist herausgerechnet. Wer normal hört, bekommt keine Anhebung. |
| Kompressor aus dem Hörtest | 4 Töne auf „laut, aber noch angenehm“ einstellen; Ratio so, dass laute Stellen (20 [dB](#abk-db) über Sprache) genau dort enden, höchstens 4:1, Schwelle 5 [dB](#abk-db) über normaler Sprache. Übersprungen: ab 20 / 40 / 60 [dB](#abk-db) Hörverlust 1,5:1 / 2:1 / 2,5:1 | Laute Töne wirken trotz Hörverlust fast so laut wie sonst und müssen gebremst werden, wo der [EQ](#abk-eq) anhebt. |
| Expander aus dem Hörtest | Grundrauschen bei pausierter Musik messen, Schwelle 8 [dB](#abk-db) darüber; nur wenn das Rauschen nach der Anhebung hörbar wäre. Nie höher als 25 [dB](#abk-db) unter normaler Sprache und 10 [dB](#abk-db) unter den leisen Stellen | Sonst würde die Anhebung auch leises Rauschen hörbar machen. |
| Testsignale | Rauschbänder bis −15 [dBFS](#abk-dbfs), rosa Rauschen bis −20 [dBFS](#abk-dbfs), Sinus bis −10 [dBFS](#abk-dbfs), höchstens 60 s | Erzeugt der [DSP](#abk-dsp) selbst, damit der Ton aus den Lautsprechern kommt und nicht aus dem Handy. Sie umgehen Limiter und [EQ](#abk-eq), deshalb ist der Pegel fest begrenzt. Die Musik ist solange stumm. |


## Weitere Hinweise

- **Nur Bluetooth, kein [WLAN](#abk-wlan):** Der [ESP32](#abk-esp32) wird ausschließlich per Bluetooth gesteuert ([BLE](#abk-ble), Gerät „DSP-Hoergeraet“, Kopplung mit [PIN](#abk-pin)). Grund: Bluetooth und Mikrofon brauchen im Browser [HTTPS](#abk-https), das der [ESP32](#abk-esp32) nicht liefern kann. Deshalb liegt die Weboberfläche auf GitHub Pages.
- **Einstellungen auf dem [ESP32](#abk-esp32):** Sie liegen im [NVS](#abk-nvs) und bleiben auch beim Flashen neuer Firmware erhalten. Nach dem Einschalten werden sie automatisch an den [DSP](#abk-dsp) gesendet, außerdem per Knopf „Alle an DSP senden“. „Alles zurücksetzen“ stellt den Klang auf neutral (Gains 0 dB, Filter, Kompressor und Expander aus); der Limiter bleibt zum Schutz an. Die Weboberfläche lädt alle Werte vom [ESP32](#abk-esp32), damit es nur eine gültige Quelle gibt.
- **[DSP](#abk-dsp)-Adressen:** Jeder SigmaStudio-Export kann alle Adressen verschieben, auch die Safeload-Register. Deshalb nach jedem Export `firmware/include/DSPSignals.h` mit `dsp/ParamAddress.dat` abgleichen.
- **Diagnose-Bypass:** In der Diagnose lassen sich [EQ](#abk-eq), Kompressor, Expander und Limiter einzeln oder alle zusammen umgehen, außerdem lässt sich die Anzeige anhalten. Der Bypass wird nicht gespeichert, damit ein vergessener Bypass nach einem Neustart weg ist.
- **Befehle:** alle in `firmware/src/Api.cpp` (z. B. `/limiter`, `/compressor`, `/settings`, `/applyAll`, `/reset`, `/diagBypass`, `/calibration`, `/hearing`, `/testSignal`). Die Weboberfläche ruft sie in `web/js/services/dsp-api.js` auf.
- **Weboberfläche in Schichten:** Darstellung, Abfragen vom [ESP32](#abk-esp32) und Berechnungen sind getrennt (siehe Projektstruktur). Wer nur das Aussehen ändert, fasst `index.html`, `main.css` und die passende Datei in `web/js/ui/` an. Keine Build-Werkzeuge, die Dateien laufen direkt im Browser.


## dB-Rechnungen nachvollziehen

Die Herleitungen stehen direkt im Quellcode, jeweils mit Formel, Begründung und Zahlenbeispiel. Empfohlene Reihenfolge:

| Schritt | Datei | Inhalt |
|---|---|---|
| 1 | [levels.js](web/js/logic/levels.js) | Was sind dB, dBFS und dB SPL? Überblick über alle Rechnungen |
| 2 | [dsp-levels.js](web/js/logic/dsp-levels.js) | Rohwert aus dem DSP → dBFS |
| 3 | [calibration.js](web/js/logic/calibration.js) | dBFS → dB SPL am Hörplatz |
| 4 | [hearing-test.js](web/js/logic/hearing-test.js) | Wie die Hörschwelle gesucht wird |
| 5 | [fitting.js](web/js/logic/fitting.js) | Hörschwelle → PreGain, EQ, Kompressor, Expander |
| 6 | [eq-design.js](web/js/logic/eq-design.js) | EQ-Wunsch → Filter, die sich überlappen |
| 7 | [compressor.js](web/js/logic/compressor.js) | Kennlinie von Kompressor und Expander |
| 8 | [benefit.js](web/js/logic/benefit.js) | Wie viel mit und ohne Hörhilfe hörbar ist |
| Firmware | [DSPSignals.cpp](firmware/src/DSPSignals.cpp), [IO.cpp](firmware/src/IO.cpp) | Filter-Koeffizienten, Festkomma, Limiter, Kompressor-Tabelle |

Zum Anpassen genügt meist [config.js](web/js/config.js): Dort stehen alle Zahlen mit ihrer Herkunft und über `FITTING` eine Liste
„Was ändere ich, wenn …“.

## Projektstruktur

```text
webbase-DSP-system/
├─ docs/          Bilder, Ideen für neue Funktionen (FEATURES.md)
├─ dsp/           SigmaStudio-Projekt und Exporte (ParamAddress.dat usw.)
├─ firmware/      ESP32-Firmware (PlatformIO), Bedienung per Bluetooth LE
│  ├─ src/main.cpp        Ablauf: setup() + loop()
│  ├─ src/Api.cpp         alle Befehle der Weboberfläche
│  ├─ src/BleHandler.cpp  Bluetooth: Befehle empfangen, Antworten + Messwerte senden
│  ├─ src/DSPSignals.cpp  SPI zum DSP, Filterkoeffizienten
│  ├─ src/TestSignal.cpp  Testtöne im DSP ein- und ausblenden
│  ├─ src/IO.cpp          Einstellungen und Messwerte im Speicher
│  ├─ src/Settings.cpp    Einstellungen im NVS speichern, beim Start an den DSP senden
│  └─ include/DSPSignals.h  DSP-Adressen (nach jedem SigmaStudio-Export abgleichen!)
├─ sim/           Jupyter-Notebook zur Simulation der Biquad-Filter
├─ web/           Weboberfläche (PWA), veröffentlicht auf GitHub Pages
│  ├─ index.html, main.css   Aufbau und Aussehen
│  ├─ sw.js, manifest.webmanifest, icons/   PWA (offline, installierbar)
│  └─ js/
│     ├─ main.js       Einstieg: verbindet die Schichten
│     ├─ config.js     feste Werte (Grenzen, Frequenzen, Bluetooth-UUIDs)
│     ├─ ui/           Darstellung, je Karte eine Datei (ui/charts/ = Diagramme)
│     ├─ services/     Bluetooth, Befehle an den ESP32, Ton und Mikrofon
│     ├─ logic/        Berechnungen (ohne Bildschirm und ohne Bluetooth)
│     └─ state/        gemeinsamer Zustand + Anzeige-Optionen im Browser
└─ README.md
```

Abkürzungen im Verzeichnisbaum: [BLE](#abk-ble) (Bluetooth LE), [DSP](#abk-dsp), [ESP32](#abk-esp32), [NVS](#abk-nvs), [PWA](#abk-pwa), [SPI](#abk-spi), [UUID](#abk-uuid).

Datenfluss der Weboberfläche: [ESP32](#abk-esp32) → `services/` → Zustand (`state/store.js`) → `ui/` zeichnet neu. Ein Klick geht von `ui/` über `services/dsp-api.js` zum [ESP32](#abk-esp32).


## Abkürzungsverzeichnis

| Abkürzung | Bedeutung | Erklärung |
|---|---|---|
| <a id="abk-adau1452"></a>ADAU1452 | Typbezeichnung von Analog Devices | Der Audio-[DSP](#abk-dsp) auf dem Board. |
| <a id="abk-ble"></a>BLE | Bluetooth Low Energy | Stromsparendes Bluetooth. Darüber spricht die Weboberfläche mit dem [ESP32](#abk-esp32). |
| <a id="abk-clk"></a>CLK | Clock | Taktleitung des [SPI](#abk-spi)-Busses. |
| <a id="abk-cs"></a>CS | Chip Select | Leitung, die den angesprochenen Baustein am [SPI](#abk-spi)-Bus auswählt. |
| <a id="abk-db"></a>dB | Dezibel | Logarithmisches Maß für Pegel und Verstärkung. +6 dB ≈ doppelte Amplitude, +20 dB = zehnfache. |
| <a id="abk-dbfs"></a>dBFS | Dezibel Full Scale | Digitaler Pegel, bezogen auf den größten darstellbaren Wert (0 dBFS). Sagt nichts über die reale Lautstärke. |
| <a id="abk-dbspl"></a>dB SPL | Dezibel Sound Pressure Level | Schalldruckpegel, also die reale Lautstärke am Hörplatz (bezogen auf 20 µPa). |
| <a id="abk-dsp"></a>DSP | Digital Signal Processor | Digitaler Signalprozessor, der das Audiosignal in Echtzeit bearbeitet. |
| <a id="abk-eeprom"></a>EEPROM | Electrically Erasable Programmable Read-Only Memory | Speicher auf dem Board, aus dem der [DSP](#abk-dsp) beim Einschalten sein Programm lädt (Self-Boot). |
| <a id="abk-eq"></a>EQ | Equalizer | Filter, die einzelne Frequenzbereiche anheben oder absenken. |
| <a id="abk-esp32"></a>ESP32 | Typbezeichnung von Espressif | Mikrocontroller mit Bluetooth und [WLAN](#abk-wlan). Steuert den [DSP](#abk-dsp). |
| <a id="abk-gnd"></a>GND | Ground | Masse, gemeinsamer Bezugspunkt der Spannungen. |
| <a id="abk-https"></a>HTTPS | Hypertext Transfer Protocol Secure | Verschlüsselte Webverbindung. Browser erlauben Bluetooth und Mikrofon nur damit (oder auf localhost). |
| <a id="abk-hz"></a>Hz, kHz, k | Hertz, Kilohertz | Einheit der Frequenz. 1 kHz = 1000 Hz, in Tabellen kurz „1k“. |
| <a id="abk-jtag"></a>JTAG | Joint Test Action Group | Schnittstelle zum Programmieren und Testen von Bausteinen. Hier der Programmieradapter für den [DSP](#abk-dsp). |
| <a id="abk-lr"></a>L, R | links, rechts | Die beiden Stereokanäle. |
| <a id="abk-miso"></a>MISO | Master In, Slave Out | [SPI](#abk-spi)-Datenleitung vom [DSP](#abk-dsp) zum [ESP32](#abk-esp32). |
| <a id="abk-mosi"></a>MOSI | Master Out, Slave In | [SPI](#abk-spi)-Datenleitung vom [ESP32](#abk-esp32) zum [DSP](#abk-dsp). |
| <a id="abk-ms"></a>ms | Millisekunde | Tausendstel Sekunde. |
| <a id="abk-nvs"></a>NVS | Non-Volatile Storage | Speicher im [ESP32](#abk-esp32), der beim Ausschalten und beim Flashen erhalten bleibt. |
| <a id="abk-pin"></a>PIN | Personal Identification Number | Zahlencode für die Bluetooth-Kopplung. (Nicht zu verwechseln mit „Pin“ = Anschluss.) |
| <a id="abk-pwa"></a>PWA | Progressive Web App | Webseite, die sich wie eine App installieren lässt und auch offline startet. |
| <a id="abk-q"></a>Q | Güte (Quality factor) | Bandbreite eines Filters. Größeres Q = schmaleres Filter. |
| <a id="abk-spi"></a>SPI | Serial Peripheral Interface | Serieller Bus zwischen [ESP32](#abk-esp32) und [DSP](#abk-dsp). |
| <a id="abk-usb"></a>USB | Universal Serial Bus | Anschluss für Strom und Daten. |
| <a id="abk-usbi"></a>USBi | USB Interface | Programmieradapter von Analog Devices, mit dem SigmaStudio den [DSP](#abk-dsp) beschreibt. |
| <a id="abk-uuid"></a>UUID | Universally Unique Identifier | Eindeutige Kennung, hier für die Bluetooth-Dienste des [ESP32](#abk-esp32). |
| <a id="abk-vscode"></a>VS Code | Visual Studio Code | Code-Editor, in dem PlatformIO läuft. |
| <a id="abk-wdrc"></a>WDRC | Wide Dynamic Range Compression | Kompression über einen großen Dynamikbereich, wie in Hörgeräten: leise Töne bleiben hörbar, laute werden nicht zu laut. |
| <a id="abk-wlan"></a>WLAN | Wireless Local Area Network | Funknetz. Wird in diesem Projekt nicht mehr genutzt. |
