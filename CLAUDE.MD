# Projekt: Hörgeräte-Funktionen für Lautsprecher (ADAU1452 + ESP32)

Diese Datei fasst die bisherigen Entscheidungen zusammen. Sprache im Projekt: Deutsch.

## Ziel
Hörgeräte-Funktionen auf einem ADAU1452-DSP für Stereo-Lautsprecher nachbilden.
Alle Funktionen sollen später per ESP32 parametriert und einzeln abgeschaltet werden können.

Umzusetzende Funktionen:
- [A] Expander / Noise Gate (Rauschen absenken) – KEIN eigener Block, Teil der WDRC-Kurve (siehe [B])
- [B] Mehrband-Kompression (WDRC), 4 Bänder – UMGESETZT, Hardware-Test offen
- [C] Audiogramm-EQ (8 Punkte) – BEREITS VORHANDEN
- [D] Limiter (MPO, Schutz für Ohren und Lautsprecher) – UMGESETZT, Hardware-Test offen

## Projektstruktur
```
firmware/                    ESP32 (PlatformIO), Bedienung nur per Bluetooth
  src/main.cpp               Ablauf: setup() + loop() (kurz, mit Übersicht)
  src/Api.cpp                alle Befehle der Weboberfläche (/filter3, /limiter, ...)
  src/BleHandler.cpp         Bluetooth: Befehle empfangen, Antworten + Messwerte senden
  src/Sound.cpp              Klang-Einstellungen (Struct "sound") und write…(): umrechnen und sofort in den DSP schreiben
  src/Dsp.cpp                SPI zum DSP: dspSafeload, dspWrite, dspRead
  src/Meter.cpp              Messwerte und Bandfrequenzen aus dem DSP lesen
  src/TestSignal.cpp         Testtöne im DSP ein- und ausblenden
  src/Settings.cpp           Einstellungen im NVS speichern, beim Start an den DSP senden
  include/DspAddresses.h     DSP-Adressen (nach jedem SigmaStudio-Export abgleichen!)
web/                         Weboberfläche (PWA), wird auf GitHub Pages veröffentlicht
  index.html, main.css       Aufbau + Aussehen (Ansichten Equalizer, Kalibrierung & Hörtest)
  js/main.js                 Einstieg: verbindet die Schichten, Aktionen, Start-Reihenfolge
  js/config.js               feste Werte (Grenzen, Frequenzen, BLE-UUIDs)
  js/logic/                  Berechnungen, reine Funktionen (kein DOM, kein Bluetooth)
  js/services/               Bluetooth (ble-transport, ble-protocol), Befehle (dsp-api), Ton/Mikrofon (audio)
  js/state/                  zentraler Zustand (store) + Anzeige-Optionen im Browser (preferences)
  js/ui/                     Darstellung, je Karte eine Datei (ui/charts/ = Diagramme)
  sw.js, manifest.webmanifest, icons/   PWA (Offline, Installation)
dsp/                         SigmaStudio-Projekt und Exporte (ParamAddress.dat usw.)
README.md                    Dokumentation: Installation, Hardware, Komponenten-Tabelle mit Begründungen
```

## Hardware
- Board: "ADAU1452_CS42448" (China-Board, genauer Name unbekannt)
  - DSP: ADAU1452
  - Codec: Cirrus CS42448 (6 analoge Eingänge, 8 analoge Ausgänge, TDM)
- Programmierung: USBi über SPI (5-poliger Header), EEPROM für Self-Boot vorhanden
- ESP32 steuert den DSP. Der ESP32 schreibt bereits die Filter-Koeffizienten
  (inkl. Güte) des Audiogramm-EQs.
- ACHTUNG: USBi und ESP32 nicht gleichzeitig auf dem SPI-Bus aktiv.
- Stereo. Signalquelle soll flexibel sein (später Quellenwahl vor den PreGains).
- SigmaStudio Version 4.7, Abtastrate 48 kHz seit 03.12.2026 (vorher 96 kHz, DSP war zu 102 % voll,
  jetzt 50 %). Muss an ALLEN Stellen passen: Schaltplan, Register START_PULSE und SERIAL_BYTE_0_1 / 4_1 (FS = 2),
  Firmware DSP_SAMPLINGFREQ. Dateinamen im Ordner dsp/ heißen weiterhin "96kHz_…".

## Signalkette (Zielbild)
```
Input_1R-0L (Kanal 0 = L, 1 = R)
  → Ch1/Ch2_PreGain                      (Input-Trim)
  → [B] WDRC 4 Bänder inkl. Expansion    (Multiband RMS Compressor, in Arbeit)
  → Ch1/Ch2_Filter1..8                   ([C] Audiogramm, vorhanden)
  → Ch1/Ch2_PostGain                     (Master-Volume)
  → ChX_Limiter_Pre → ChX_Limiter_Main → ChX_Limiter_Post   ([D])
  → Ch1/Ch2_Mute → Ch1/Ch2_Meter → OUT_L / OUT_R
```
Zu prüfen: OUT_L ist auf Ausgang 1 gestellt – L/R-Zuordnung einmal testen.

Begründung der Reihenfolge:
- Kompression (inkl. Expansion) vor EQ: Schwellen beziehen sich auf den Eingangspegel
  (wie bei Hörgeräten); EQ-Änderungen verschieben die Kompression nicht; EQ und WDRC
  bleiben unabhängig abschaltbar. Rauschen wird abgesenkt, bevor der EQ es anhebt.
- Volume vor Limiter: Limiter schützt unabhängig von der Lautstärke.
- Limiter zuletzt: fängt auch Spitzen durch EQ-Anhebungen ab.

## [C] Audiogramm-EQ (vorhanden)
- 8 Filter pro Kanal: "ChX_FilterN_ESPCoeffCalculation_with Slew"
- Frequenzen: 250, 500, 1k, 2k, 4k, 6k, 8k, 16k Hz
- Koeffizienten (inkl. Güte) berechnet der ESP32 – soll flexibel bleiben.
- Empfehlungen: 250 Hz als Low-Shelf, 16 kHz als High-Shelf (Nähe Nyquist),
  Gain bei 16 kHz auf ca. +10 dB begrenzen. L und R mit gleichem EQ
  (bei Lautsprechern hören beide Ohren beide Kanäle).
- Bypass: neutrale Koeffizienten schreiben (b0 = 1, Rest 0), kein Mux nötig.
- Biquad-Hinweis: bei SigmaDSP sind a1/a2 im Vorzeichen invertiert;
  Reihenfolge im Speicher per Capture Window prüfen.

## [D] Limiter
Block: Dynamics Processors → Peak → Full Range → No Ext Detector Input
       → 2-Channel → Peak (no gain), Name "ChX_Limiter_Main"
Einstellungen:
- Kurve (Show Graph): Knick bei (−3 | −3), oberer Punkt auf (+40 | −3) → Ratio ∞
- Soft Knee: aus
- Hold: 5 ms
- Decay: 50 dB/s (nach Gehör 30–100)
- Kein Attack-Regler (Peak-Detektor reagiert sofort)
- −3 dB sind digitaler Pegel (dBFS), nicht Schalldruck → später mit
  Schallpegelmessung prüfen und ggf. senken.

Kurve ist als Punkte-Tabelle gespeichert → ESP32 ändert sie NICHT direkt.
Steuerung stattdessen über Gain-Trick mit ChX_Limiter_Pre / ChX_Limiter_Post:
- Pre +X dB / Post −X dB → effektive Grenze = −3 − X dB
- "Aus": Pre −30 dB / Post +30 dB → Grenze bei +27 dB, greift nie
- Pre und Post immer gegenläufig!

UMGESETZT (ESP32 + Weboberfläche):
- Pre/Post sind Gain-Blöcke (HWGainADAU145X Alg5 / Alg6), je einer für beide Kanäle
  (aktuelle Adressen: DSPAddresses in firmware/include/DspAddresses.h).
- Bypass über Pre/Post (Variante A), kein Mux.
- Firmware: writeLimiter() in Sound.cpp, Befehl /limiter
  (enabled = 0/1, threshold = dBFS, begrenzt auf −24 … −3).
  Schreibt zuerst den Block, der leiser macht, dann den anderen.
- Weboberfläche: Karte "Limiter" (Schalter + Grenze) zwischen Post Gain und Ausgang.
- Nach Änderungen in SigmaStudio verschieben sich die Adressen (beim Einbau von
  Kompressor/Diagnose sogar ALLE, inkl. Safeload 24–30 → 96–102) → DSPAddresses in
  DspAddresses.h nach jedem Export mit dsp/ParamAddress.dat abgleichen.
  Zuordnung Block ↔ Kanal über *_NetList.xml im Export (Verdrahtung).

OFFEN:
- Auf Hardware testen: Limiter greift bei eingestellter Grenze, kein Knacken beim Umschalten.

## [B] WDRC inkl. Expander
STAND 28.11.2026: Block "ChX_Multiband_Compressor" (RMS4BandCompS300Alg1, 2 Kanäle) ist
eingebaut, Cross Link (linkEnable) aus. Im DSP stehen Testkurven (Band 0 neutral, 1–3 Test)
→ endgültige Kurven schreibt später der ESP32.
TABELLENFORMAT (aus Test-Export 28.11.2026 22:43 entschlüsselt, alle Bänder geprüft):
- Parameter "points" ab DSPAddresses::Comp_Points (Stand 04.12.2026: 311) (MOD_CHX_MULTIBAND_COMPRESSOR_..._POINTS_00),
  216 Werte = 4 Bänder × 54, Band b beginnt bei Comp_Points + 54·b. Eine Tabelle pro Band
  gilt für beide Kanäle.
- Wert = LINEARER Verstärkungsfaktor (8.24) bei Eingangspegel x_i:
  x_i = −135 + 3·i dBFS, i = 0 … 52 (also −135 … +21 dBFS, 3-dB-Schritte)
  gain_i = 10^((y(x_i) − x_i) / 20), y = Kennlinie (Ausgang über Eingang), stückweise linear.
- Eintrag i = 53 (x = +24) ist immer gain_52 / √2 (exakt, nachgeprüft), d. h. Ausgang ab +21 dBFS flach.
- Neutral = alle 1.0 (Eintrag 53: 0.7071). Max. darstellbar ca. 127 (+42 dB).
- Belege: Band 3 (−10 dB parallel) → 0.3162 konstant; Band 1 x=−99 (Expansion 1:1,875)
  → 0.019668; Band 1 x=−39 (2:1 ab −40) → 0.9432; Band 2 4:1 ab −20 bei x=−18 → 0.840.
Block: Dynamics Processors → Multiband Compressor → Single Precision → RMS (4 Band),
"Multiband RMS Compressor". Trennfrequenzen, Kurve und Zeiten pro Band einstellbar.
- 1 Block für beide Kanäle (2 Kanäle), Kanäle arbeiten GETRENNT (nicht stereo-gekoppelt),
  L und R bekommen dieselben Kurven.
- Cross Link Gain: AUS lassen! Test 28.11.2026: alle Cross Links an → rechter Kanal stumm
  (auch mit neutralen Kurven). Bedeutung unklar, ist NICHT die erhoffte Stereo-Kopplung.
- Aufgabenteilung: Kompressor nimmt nur Verstärkung weg, die Anhebung macht der EQ
  (aus dem Hörtest). Netto: leise Töne voll angehoben, laute weniger.
- Trennfrequenzen 700 / 1500 / 3500 Hz, Linkwitz-Riley 24 (Bänder 0–3: Bass, Vokale, Vokale/Klarheit, Konsonanten)
- Pro Band: Attack 5 ms, Release 100 ms, Hold 0 bis wenige ms, Pre-gain 0
- Kurve (Startwert, alle Bänder gleich), 5 Punkte:
  (−135|−135), (−100|−135), (−60|−60), (−40|−40), (+20|−10)
  → Expansion 1:2 unter −60 dBFS ([A], Rauschen absenken), linear −60…−40,
    Kompression 2:1 über −40 dBFS
- Nach Gehör prüfen ("Comp"-Anzeige): normale laute Sprache 3–8 dB Minderung;
  Pumpen → Ratio kleiner / Release länger; Wortanfänge abgehackt → Expander-Schwelle tiefer.
- UMGESETZT (ESP32 + Weboberfläche): writeCompressor() in Sound.cpp, Befehl /compressor
  (compEnabled, expEnabled, expN, thrN, ratioN für N = 1…4). Pro Band Expander-Schwelle
  (−100 … Kompressor-Schwelle), Kompressor-Schwelle (−90 … 0 dBFS), Ratio (1 … 10).
  Expander fest 1:2, max. 40 dB Absenkung. Kompressor/Expander einzeln abschaltbar
  (Bereich der Kennlinie wird weggelassen). Kurve hebt nie an. Startwerte −60 / −40 / 2:1.
  Gleiche Formel in web/js/logic/compressor.js (gainDb) für das Kennlinien-Diagramm → synchron halten!
- Trennfrequenzen aus den Export-Koeffizienten nachgerechnet: 700 / 1500 / 3500 Hz (passt).
  Trennfrequenzen und Attack/Release bleiben fest in SigmaStudio (Hold = 5 ms laut Export).
- Später aus Hörtest: Ratio je nach Hörverlust im Band (gegenüber bester Frequenz):
  ≤20 dB 1:1, 20–40 dB 1,5:1, 40–60 dB 2:1, >60 dB 2,5–3:1.

## Diagnose: Mehrband-Pegel vorher/nachher (UMGESETZT, Hardware-Test offen)
- 4 "Level Detector Designer"-Blöcke (Pass thru), je L und R:
  vorher = direkt nach dem Eingang (Blöcke Ch1_Before / Ch2_Before),
  nachher = nach Sum_L / Sum_R (Musik + Testsignal), vor dem Ausgangs-Meter (Ch1_After / Ch2_After).
- 7 Bänder Band Pass, STAND Export 03.12.2026 (alle 4 Blöcke gleich): 250, 500, 1k, 2k, 4k, 6k, 8k Hz,
  Bandwidth 1, 1, 1, 1, 0,7, 0,5, 0,5, Decay 60 dB/s. 16 kHz bewusst weggelassen.
  Bandzahl: NUM_RTA_BANDS (DspAddresses.h) = RTA_BAND_COUNT (web/js/config.js).
  ACHTUNG Namen: Feld "Decay (dB/s)" im Level Detector Designer = Parameter TCONST
  (TCONST = Decay / (10·log10(e) · Abtastrate)); Parameter DECAY gehört zum Feld "Time Constant".
  Die Weboberfläche passt sich automatisch an: der ESP32 berechnet die
  Mittenfrequenzen aus den Bandpass-Koeffizienten im DSP (Befehl /settings → "rtaFreqs",
  Koeffizienten ab _RTA_Out_0 − 5 · Bandzahl) und warnt, wenn die 4 Blöcke abweichen.
- EINHEIT DER BANDPEGEL (am Gerät gemessen 04.12.2026, nirgends dokumentiert): _RTA_Out = log2(Leistung) + 30, also dBFS = 3,0103 · (roh − 30).
  Herleitung, Messwerte und Gegenprobe: web/js/logic/dsp-levels.js. Ausgangspegel (Meter, Parameter X) dagegen = Leistung, kleinster Wert −72 dBFS.
  Jedes Diagnose-Band besteht aus 3 gleichen Bandpässen hintereinander ("biquad3"), eine Oktave daneben −22 dB.
  Rauschen am Eingang (ohne Signal) liegt je Band bei etwa −102 dBFS. Der frühere Pegel-Abgleich (/rtaRaw, /rtaScale) ist entfernt.
- Firmware: meterRead() in Meter.cpp (Version 2) liefert alle 250 ms Pre-/PostGain und die ROHWERTE des DSP (8.24, unverändert): Ausgangspegel L/R (Leistung)
  und 28 Bandpegel (preL, preR, postL, postR). Umgerechnet wird nur in der Weboberfläche (addLevels in logic/dsp-levels.js).
- ANZEIGE (Vorgabe des Nutzers): überall Rohwerte, wo der DSP gelesen wird. Diagnose: Einheit Rohwert (Standard) / dBFS / dB am Hörplatz, dazu Tabelle mit
  allen 28 Rohwerten; Live-Diagramme in "Laut", "Stille", Ergebnis nur Rohwerte; Ausgangspegel und Messtabelle (bandRaws) zusätzlich roh.
  Werte über +3 dBFS lösen eine Warnung aus.
- Weboberfläche (Vorgabe des Nutzers: EIN einfaches Diagramm): Linien vorher/nachher, darunter die Änderung je Band, Kanal L/R, anhalten.
  Über die Zeit geglättet (RTA_SMOOTHING), y-Achse passt sich an (RTA_RANGE: mind. 20 dB, sofort größer, erst nach 3 s enger).
- MESSTABELLE + dB AM HÖRPLATZ: Beim Einmessen wird je Band der echte Diagnose-Pegel "nachher" (dBFS, Mittel L/R) und der Mikrofonpegel (dBFS)
  festgehalten, dazu die Mikrofon-Korrektur (dB SPL = Mikrofon + Korrektur). Gespeichert auf dem ESP32 (/calibration mit level, mic, micOffset,
  bandLevels, bandMics, bandRaws als Zahlenlisten; NVS; der ESP32 bewahrt /calibration und /hearing nur auf, ohne sie zu deuten), angezeigt beim Einmessen und unten in der Diagnose (ui/calibration-table.js, logic/calibration.js).
  Hörschwellen in dB SPL liegen ebenfalls auf dem ESP32 (/hearing). Warnung, wenn Bandpegel und Ausgangspegel > 6 dB auseinanderliegen
  (dann stimmt die Einheit der Bandpegel nicht).
- Diagnose-Umschalter dBFS / dB am Hörplatz (L+R, gestrichelt die Hörschwelle) mit "Was bringt die Hörhilfe gerade?" (logic/benefit.js):
  hörbarer Anteil ohne/mit (an SII, ANSI S3.5 angelehnt) und wie viel lauter man ohne Hörhilfe drehen müsste. "Ohne" = Eingangspegel bei gleicher
  Verstärkerstellung.
- TESTSIGNALE IM BROWSER (in der Diagnose-Karte, ui/signal-generator.js, services/signal-generator.js, logic/signals.js): mehrere Töne/Rauschen
  gleichzeitig, "Alle ausschalten", Kanal L/R. Läuft auf dem Gerät am EINGANG des ADAU (nicht auf dem steuernden Handy), ohne Bluetooth,
  Direktlink "#testsignale". Pegel = RMS in dBFS wie in der Diagnose. Nicht verwechseln mit den Testtönen des DSP (/testSignal, hinter der Kette).
- Die alte Pegelanzeige sitzt am Ausgang → in der Weboberfläche jetzt "Ausgangspegel".
- LIVE-MESSWERTE ABSCHALTBAR (29.11.2026): Die laufende Abfrage (SPI-Lesen + BLE-Pakete alle
  250 ms) verursachte ein Störgeräusch. Schalter "Live-Messwerte" in der Karte Ausgangspegel,
  Standard AUS (localStorage "dsp.liveMeter"). Aus = Weboberfläche kündigt das BLE-Abo der
  Messwerte (stopNotifications) → ESP32 liest den DSP gar nicht. DspTransport.setMeterEnabled().
- Zurücksetzen (Befehl /reset, Knopf "Alles zurücksetzen" auf der Startseite): Gains 0 dB, Filter nicht eingestellt + Bypass,
  Kompressor/Expander aus, Ton an, Limiter an bei −3 dBFS. Kalibrierung und Hörtest-Ergebnis bleiben.
- Diagnose-Bypass (Befehl /diagBypass: eq, comp, exp, limiter 0/1, optional pre für den Vergleich im Hörtest): Firmware schreibt neutrale
  Werte (EQ-Koeffizienten, Kompressor-/Expander-Bereich, Limiter "aus"), ohne die Einstellungen
  zu ändern. NICHT gespeichert, nach Neustart alles aktiv. Zustand steht in /settings
  ("diagBypass"). Weboberfläche: Knöpfe EQ/Kompressor/Expander/Limiter/Alles umgehen/Alles aktiv,
  Warnhinweis oben, betroffene Chips durchgestrichen; "Anzeige anhalten" friert die Diagramme ein.

## Testsignale aus dem DSP (Firmware UMGESETZT 04.12.2026, Hardware-Test offen)
Grund: Das Handy ist nur Fernbedienung, Töne sollen aus den Lautsprechern am DSP kommen.
- DSP: Test_Sinus + (Test_White_Noise → Pink Flt1 → Test_Band) → Sum_Test → Test_Gain → Test_Mute_L / Test_Mute_R
  → Sum_L / Sum_R (hinter Ch1/Ch2_Mute, also OHNE Limiter und ohne EQ/Kompressor), dann Diagnose, Meter, Ausgang.
- Firmware: TestSignal.h/.cpp, Befehl /testSignal (type off|silence|sine|noise|band, hold, freq, level, channel L|R|LR, duration ms).
  Blendet 100 ms aus, stellt die Quelle um, blendet ein; Musik ist solange stumm (Mute::setTestSignalActive).
  Höchstpegel fest: Sinus −10 dBFS (Spitze), Rauschen −20, Rauschband −15 dBFS (RMS, ungefähr).
  band = 2 Bandpässe (Q 4) in Test_Band, ca. 1/4 Oktave. hold: Musik bleibt bis zum nächsten Ton stumm (max. 15 s). Höchstens 60 s, endet auch bei
  Bluetooth-Trennung, Mute und "Alle an DSP senden".
- Sinusfrequenz: inc = 2·f / Abtastrate (aus dem Export nachgerechnet). Sinus aus = gain_0 = 0.
- Debug-Knopf unten in "Kalibrierung & Hörtest" (/testSignal type=reset, testSignalResetAndCheck): Testkanäle stumm, Töne aus, Test_Band
  neutral, Werte werden aus dem DSP zurückgelesen (Details im seriellen Monitor). Ändert keine Einstellungen oder Messwerte.
- Der Browser erzeugt für den Hörtest keine Töne mehr.

## [A] Expander
Kein eigener Block: als Expansions-Bereich in der WDRC-Kurve pro Band umgesetzt (siehe [B]).
Begründung: wie bei Hörgeräten pro Band, keine zusätzlichen Adressen, Detektor-Zeiten
passen (schnell auf, langsam zu).

## Bluetooth (BLE) + PWA auf GitHub Pages (UMGESETZT, Verbindung auf Hardware getestet)
Bedienung NUR noch per Bluetooth: Weboberfläche als PWA auf GitHub Pages
(https://wayne42.github.io/webbase-DSP-system/), ESP32 steuert den ADAU per SPI.
WLAN (Webserver, WebSocket, Access Point, mDNS, SPIFFS, config.json, credentials.h) wurde am
29.11.2026 komplett entfernt, um das Programm zu vereinfachen. Entscheidungen: nur Android,
PWA statt Capacitor. Web Bluetooth nur in Chrome/Edge (Android, Windows, macOS).
- Befehle: firmware/src/Api.cpp (apiHandle). Neue Befehle NUR dort ergänzen (Weboberfläche: web/js/services/dsp-api.js).
- BLE: firmware/src/BleHandler.cpp, NimBLE-Arduino 1.4 (Arduino-Core 2.0.x). Gerätename
  "DSP-Hoergeraet", Service/Characteristics siehe BleHandler.h (UUIDs = BLE in web/js/config.js).
  Befehl (write, JSON {id, path, args}, max. 512 B), Antwort (notify, JSON), Messwerte
  (notify, 125 B binär, meterRead). Notifications in Stücken: Byte 0 = Bit7 letztes,
  Bit6 erstes Stück, Bit0–5 Nummer. Kopplung mit PIN (BLE_PASSKEY, Standard 246813).
  NimBLE-Callbacks laufen in eigenem Task → Befehle per Queue, ausgeführt in bleLoop() (SPI!).
  Bleibt auch bei bestehender Verbindung sichtbar (bis 3 Geräte).
- Messwerte nur lesen, wenn ein Gerät sie abonniert hat (bleMeterLoop in BleHandler.cpp).
- Partitionen: no_ota.csv (2 MB App, NVS unverändert bei 0x9000). Flash 31 %, RAM 12 %.
- Weboberfläche: Ordner web/ (Quelle für GitHub Pages). web/js/services/ble-transport.js =
  Bluetooth-Verbindung. Großer Knopf "Per Bluetooth verbinden" oben (#bleConnectBox) + Anzeige
  oben rechts (Browser verlangen einen Klick). Ohne Web Bluetooth klare Meldung.
- EQ und Hörtest sind EINE Seite (index.html, Ansichten viewEq/viewHoertest), damit die
  Bluetooth-Verbindung beim Wechsel bleibt. Ansichtswechsel: js/ui/navigation.js.
  Wechsel zum EQ lädt /settings neu.
- Weboberfläche AUFBAU (Refaktor 29.11.2026, ES-Module ohne Build-Werkzeug): Datenfluss
  ESP32 → services → store → ui (zeichnet neu); Klick in ui → dsp-api → ESP32. ui-Dateien rechnen
  nicht selbst (logic/) und sprechen nicht direkt mit Bluetooth. Module laden nur über http(s),
  nicht per file:// (lokal z. B. `python -m http.server` im Ordner web/).
- PWA: web/manifest.webmanifest, web/sw.js (Netz zuerst, Cache als Offline-Ersatz; neue Dateien
  dort eintragen), web/icons/. Service Worker nur über https oder localhost.
- Veröffentlichung: .github/workflows/pages.yml kopiert NUR eine Dateiliste aus web/
  (Prüfschritt bricht bei .json ab). Einmalig: Repo → Settings → Pages → Source "GitHub Actions".

## Kalibrierung & Hörtest (UMGESETZT 04.12.2026, Hardware-Test offen)
Eine Ansicht (viewFitting, #hoertest), ein Schritt pro Bildschirm, keine Experten-Ansicht. Vorgabe des Nutzers:
EQ flach und unabhängig pro Band, EQ ersetzt nicht Kompressor/Expander; der Hörtest stellt auch Kompressor und
Expander simpel ein und erklärt jede Einstellung.
- Dateien: ui/fitting.js (Rahmen: Reihenfolge, Leiste, Abbruch), je Schritt eine Datei (fitting-noise, -measure, -hearing, -dynamics, -result),
  state/fitting-data.js (Messwerte im Browser), services/fitting-sender.js (alles, was an den DSP geht, samt Sicherung), services/room-measurement.js (Einmessen),
  ui/slider-panel.js + services/slider-test.js (Regler für Rauschen, Hörtest, Laut), logic/fitting.js (EQ/Kompressor/Expander), logic/eq-design.js (Überlappung
  der Filter herausrechnen), ui/fitting-explanation.js (Begründungen). Alle Werte in config.js (TEST_BANDS, FITTING, ...).
- Start: alte Einstellungen merken (localStorage, "zurückholen"), alles zurücksetzen (/reset), PostGain −10 dB (Platz nach
  oben), Nutzer stellt den Verstärker auf normale (nicht extra laute) Lautstärke und verstellt ihn danach nicht mehr.
- Rauschen (zuerst, Vorgabe des Nutzers): rosa Rauschen aus dem DSP per Regler gerade noch hörbar einstellen. PreGain = Pegel + 60 − PostGain, 0 … 20 dB = Mindest-Boost (ui/fitting-noise.js).
  Wird am Ende in Schritten hochgefahren. EQ, Kompressor und Expander rechnen den PreGain mit ein.
- Einmessen (ca. 1 min): Stille, leise Probe, rosa Rauschen (Pegel automatisch auf ca. 65 dB SPL) → Versatz für
  /calibration; danach jedes Rauschband in drei Lautstärken (−16, −8, 0 dB) → Versatz je Band (dB SPL = Band-Pegel + Versatz,
  aus dem lauten Ton, Raumgeräusch herausgerechnet) und Kontrolle, ob das Mikrofon genauso steigt wie der DSP (checkLinearity in logic/calibration.js, micSteps). Mikrofon-Korrektur fest 112,4 dB.
- MIKROFON: Browser-Bearbeitung aus (RAW_AUDIO in services/audio.js). Chrome auf Android nimmt trotzdem nie die Quelle UNPROCESSED (Chromium-Quelltext,
  aaudio_stream_wrapper.cc), der Hersteller kann also Rauschen/Höhen absenken. Die App zeigt Abtastrate und aktive Bearbeitung an und warnt, wenn ein
  gleichmäßiges Rauschen während der Messung leiser wird (drops, CALIBRATION.maxDropDb). Misst das Mikrofon Höhen zu leise, wird dort auch der Hörverlust
  und damit die EQ-Anhebung unterschätzt.
- Hörtest: 1k, 2k, 4k, 6k, 8k, 500, 250, jeder Ton per Regler gerade noch hörbar. Höchstens 85 dB SPL. Schwellen unter dem Raumgeräusch gelten als verdeckt (kein Hörverlust).
- EQ-Boost = max(0, Schwelle + 5 − Sprachpegel − PreGain) + 15/30/45 % · max(0, Hörverlust − PreGain − 10), höchstens 15 dB. Hörverlust = Abstand
  zur normalen Hörschwelle (ISO 389-7), Sprachpegel nach ANSI S3.5 (Oktavpegel).
- Schritt "Laut" (Kompressor, ui/fitting-dynamics.js): Rauschbänder 500, 1k, 2k, 4k auf "laut, aber noch angenehm" stellen. Ratio so, dass laute
  Stellen (Sprache + 20 dB, mit PreGain und EQ) genau dort enden, max. 4:1; reicht das nicht, beginnt er früher. Schwelle sonst Sprache + 5 dB.
  Auch ganz laut angenehm → Obergrenze 90 dB SPL angenommen.
- Schritt "Stille" (Expander): Musik pausieren, 5 s Eingangspegel je Band (Diagnose-Werte "vorher"). Schwelle = Rauschen + PreGain + 8 dB, höchstens
  25 dB unter Sprache und 10 dB unter den leisen Stellen (−60 dBFS + PreGain). Aus (−100), wenn das Rauschen unter der Hörschwelle bleibt.
- Beide Schritte sind überspringbar; dann Faustwerte: Hörverlust ≥ 20/40/60 dB → 1,5/2/2,5:1, Expander an der höchsten erlaubten Schwelle.
- Live-Diagramme (ui/charts/live-levels.js, auch in der Diagnose) in "Laut", "Stille" und beim Ergebnis (ausblendbar). Im Hörtest bewusst nicht,
  wegen des Störgeräuschs der laufenden Abfrage. actions.watchMeter() schaltet die Messwerte nur so lange ein.
- Getestet mit simulierten Personen (Schwelle 0 … +5 dB genau) und im Browser mit nachgebautem ESP32, Raum und Mikrofon.
- Alles per Regler (Vorgabe des Nutzers: kein Knopfdrücken mit Timing): Ton pulsiert 0,9 s an / 0,5 s aus, Start unhörbar, "Ich höre auch so nichts"
  ganz rechts. Lauter nur in Schritten (3 dB je 150 ms), weil beim Rauschen die echte Lautstärke noch nicht bekannt ist.
- Einzeln wiederholbar: Rauschen, Einmessen, Hörtest (Leiste oben oder Startseite) und jede einzelne Frequenz. Die Schritte speichern
  getrennt (fittingNoise, fittingRoom, fittingHearing); danach wird alles neu berechnet und eingestellt (complete() in ui/fitting.js). Ohne Reset,
  weil die Testtöne PreGain, EQ und Kompressor umgehen. Nur "Ganz neu beginnen" setzt zurück.
- Messwerte des Hörtests liegen im Browser (localStorage "dsp.fitting…"), die Einstellungen auf dem ESP32. Eine Person, keine Profile.

## Equalizer-Ansicht
- Filter 1–8: Frequenz, Gain, Q per Slider (logic/slider-scale.js: Frequenz und Q logarithmisch), Feld daneben für genaue Werte.
  Gesendet wird beim Loslassen bzw. nach der Eingabe, kein Senden-Knopf. Typ (Bell) ist nur Text.
- Karten mit data-collapsible sind einklappbar (ui/collapsible.js), Zustand im Browser ("dsp.collapsed").

## Einstellungen speichern (UMGESETZT)
- Alle Einstellungen (Pre/PostGain, Filter 1–8 inkl. Bypass, Mute, Limiter, Kompressor)
  liegen als JSON im NVS des ESP32 (Preferences, Namespace "dsp", Key "settings"),
  firmware/src/Settings.cpp. NVS bleibt auch beim Flashen neuer Firmware erhalten.
- Gespeichert wird 2 s nach der letzten Änderung (Befehle in Api.cpp rufen settingsMarkChanged()).
- Beim Start: settingsLoad() in setup(), 1 s nach dem Start settingsApplyAllToDsp()
  (DSP bootet vorher aus dem EEPROM). Filter, die nie eingestellt wurden (Q = 0),
  werden nicht geschrieben.
- Knopf "Alle an DSP senden" in der Weboberfläche → Befehl /applyAll.
- Die Weboberfläche lädt alle Werte per Befehl /settings; der Browser speichert keine
  DSP-Werte mehr (nur Anzeige-Optionen). Der ESP32 ist die einzige Quelle.
- Mute-Startwert = 1 (Ton an), wie im DSP.
- Neue Filterwerte heben den Bypass auch in der Firmware auf (vorher nur in der Oberfläche).

## ESP32-Ansteuerung
- Adressen: SigmaStudio → Action → Export System Files → Datei *_PARAM.h,
  nach Blocknamen suchen.
- Zahlenformat: 8.24 Festkomma (1.0 = 0x01000000), 4 Byte pro Parameter.
- Safeload für knackfreie Updates (ADAU145x): Datenregister ab 0x6000,
  Zieladresse 0x6005, Anzahl 0x6006 (Schreiben löst Übernahme aus).
  Genaue Semantik (z. B. Zieladresse ggf. −1) mit Capture Window abgleichen.
- Capture Window (View → Capture Window) zeigt, was SigmaStudio selbst schreibt
  → Vorlage für den ESP32-Code.

Code-Entwurf (an vorhandene SPI-Schreibfunktion anpassen):
```cpp
uint32_t toFixed824(float x) { return (uint32_t)(int32_t)lrintf(x * 16777216.0f); }
float dbToLin(float db) { return powf(10.0f, db / 20.0f); }

void safeload(uint16_t target, const uint32_t* words, uint8_t n) {
  for (uint8_t i = 0; i < n; i++) dspWriteWord(0x6000 + i, words[i]);
  dspWriteWord(0x6005, target);   // ggf. target-1, siehe Capture Window
  dspWriteWord(0x6006, n);
}

void limiterSet(float thrDb, bool limiterOff) {
  float x;
  if (limiterOff) x = -30.0f;
  else {
    if (thrDb > -3.0f)  thrDb = -3.0f;
    if (thrDb < -24.0f) thrDb = -24.0f;
    x = -3.0f - thrDb;
  }
  uint32_t pre  = toFixed824(dbToLin(+x));
  uint32_t post = toFixed824(dbToLin(-x));
  safeload(LIM_PRE_ADDR,  &pre,  1);
  safeload(LIM_POST_ADDR, &post, 1);
}
```

## Dokumentation der dB-Rechnungen im Code (Vorgabe des Nutzers: er will alles selbst nachvollziehen und anpassen können)
- Einstieg: Kopf von web/js/logic/levels.js (Grundlagen, Weg eines Werts durch die Dateien). Jede Formel hat Herleitung und Zahlenbeispiel.
- Zahlen zum Einstellen: web/js/config.js, Herkunft markiert mit [Norm], [Technik], [Faustwert]; über FITTING steht "Was ändere ich, wenn ...".
- Wer eine Formel oder Zahl ändert, passt Herleitung UND Beispiel im Kommentar mit an.

## Nächste Schritte
0. Neue Firmware flashen und "Kalibrierung & Hörtest" auf der Hardware ausprobieren, danach Startwerte in FITTING anpassen.
1. Firmware flashen; per Bluetooth testen: EQ, Mute, Gains, Limiter, Kompressor/Expander,
   Ausgangspegel, Diagnose (Format der RTA-Werte prüfen), Speichern + Neustart.
2. Kalibrierung auf Hardware durchführen; Limiter-Grenze danach in dB SPL festlegen.
3. Kompressor nach Gehör einstellen (Diagnose-Ansicht hilft), dann Startwerte festlegen.
4. Später: Ratio pro Band aus dem Hörtest ableiten; Hörtest über DSP-Testton statt Browser.