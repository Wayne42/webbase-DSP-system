// -------------------------------------
// Feste Werte der Weboberfläche an einer Stelle.
// Werte mit "Firmware:" müssen zur Firmware (ESP32) passen.
// -------------------------------------

// Firmware: NUM_FILTERS in include/IO.h
export const FILTER_COUNT = 8;

// Eingabegrenzen
export const GAIN_LIMIT_DB = 30; // Pre/Post Gain: -30 ... +30 dB
export const FILTER_LIMITS = { freqMin: 10, freqMax: 20000, gainMin: -45, gainMax: 45 };
// Bereich der Slider; im Feld daneben sind auch Werte außerhalb möglich (bis FILTER_LIMITS)
export const FILTER_SLIDERS = {
    freq: { min: 20, max: 20000, log: true },
    gain: { min: -20, max: 20, step: 0.5 },
    q: { min: 0.3, max: 10, log: true }
};
// Anzeige für Filter, die noch nicht eingestellt sind (neutral, wird nicht gesendet)
export const FILTER_DEFAULTS = [250, 500, 1000, 2000, 4000, 6000, 8000, 16000].map(freq => ({ freq, gain: 0, q: 1.4 }));
export const FILTER_TYPE = 'bell';

// Firmware: GlobalData::Limiter (MIN_THRESHOLD_DB / MAIN_THRESHOLD_DB)
export const LIMITER_LIMITS = { min: -24, max: -3 };

// Kompressor + Expander. Firmware: GlobalData::Compressor (gleiche Formel wie logic/compressor.js)
export const COMP_BANDS = [
    { name: 'Band 1', range: 'unter 700 Hz' },
    { name: 'Band 2', range: '700 Hz – 1,5 kHz' },
    { name: 'Band 3', range: '1,5 – 3,5 kHz' },
    { name: 'Band 4', range: 'über 3,5 kHz' }
];
export const COMP_LIMITS = { thrMin: -90, thrMax: 0, expMin: -100, ratioMin: 1, ratioMax: 10 };
export const COMP_EXP_RATIO = 2;       // Expansion 1:2 (fest)
export const COMP_EXP_MAX_ATT_DB = 40; // maximale Absenkung durch den Expander

// Diagnose (Mehrband-Pegel). Firmware: NUM_RTA_BANDS in include/IO.h
export const RTA_BAND_COUNT = 7;
// Nur Ersatz, bis die Frequenzen aus dem DSP gelesen sind (Stand Export 03.12.2026)
export const RTA_DEFAULT_FREQUENCIES = [250, 500, 1000, 2000, 4000, 6000, 8000];
export const RTA_SILENCE_DB = -90;   // leiser gilt als Stille und wird nicht gezeichnet
export const RTA_MAX_VALID_DB = 3;    // darüber stimmt die Umrechnung in dBFS nicht (0 ist das Maximum, etwas Messfehler erlaubt)
export const RTA_SMOOTHING = 0.3;    // Anteil der neuen Messung (alle 250 ms), kleiner = ruhiger
// y-Achse passt sich den Werten an
export const RTA_RANGE = {
    initial: { min: -80, max: 0, step: 10 },
    initialRaw: { min: 0, max: 1, step: 0.2 }, // Rohwerte
    marginDb: 3,       // Rand über und unter den Werten
    minSpanDb: 20,     // nie enger als so, sonst sieht jedes Wackeln riesig aus
    shrinkDb: 10,      // erst enger, wenn so viel gespart wird ...
    shrinkAfter: 12    // ... und das so viele Messungen lang passt (3 s)
};

// Abtastrate des DSP. Firmware: DSP_SAMPLINGFREQ in include/IO.h
export const SAMPLE_RATE = 48000;

// Bänder von Einmessen, Hörtest und EQ: Band n gehört zu Filter n+1 (Filter 8 bleibt neutral)
//   q          Güte des EQ-Filters; schmaler, wo die Bänder enger liegen
//   speechSpl  Pegel normaler Sprache in diesem Band (dB SPL, Oktavpegel, ANSI S3.5)
//   normalSpl  Hörschwelle normal hörender Menschen (dB SPL, freies Schallfeld, ISO 389-7, gerundet)
export const TEST_BANDS = [
    { freq: 250, q: 1.4, speechSpl: 57, normalSpl: 11 },
    { freq: 500, q: 1.4, speechSpl: 60, normalSpl: 4 },
    { freq: 1000, q: 1.4, speechSpl: 54, normalSpl: 2 },
    { freq: 2000, q: 1.4, speechSpl: 49, normalSpl: -1.5 },
    { freq: 4000, q: 1.8, speechSpl: 44, normalSpl: -5.5 },
    { freq: 6000, q: 2.8, speechSpl: 41, normalSpl: 4 },
    { freq: 8000, q: 2.4, speechSpl: 39, normalSpl: 12 }
];

// Hörtest: kurze Rauschbänder in festen Stufen. Firmware: include/TestSignal.h (TEST_*)
export const HEARING_TEST = {
    order: [2, 3, 4, 5, 6, 1, 0, 2], // Reihenfolge der Bänder; 1 kHz am Ende noch einmal zur Kontrolle
    levelMinDb: -95,       // leisester Ton (dBFS)
    levelMaxDb: -15,       // lautester Ton (dBFS), Grenze der Firmware
    maxSpl: 85,            // nie lauter als so (dB SPL am Hörplatz)
    startSpl: 50,          // erster Ton je Band, deutlich hörbar
    stepDownDb: 10,        // gehört -> leiser
    stepUpDb: 5,           // nicht gehört -> lauter
    toneMs: 1200,
    answerMs: 900,         // so lange nach dem Ton zählt ein Klick noch
    earlyMs: 150,          // ein Klick so kurz nach dem Start kann keine Reaktion auf den Ton sein
    pauseMinMs: 800,       // zufällige Pause, damit man nicht "mitzählt"
    pauseMaxMs: 2300,
    maxRepeatDiffDb: 10,   // weicht die Kontrolle stärker ab, ist der Test unsicher
    maxFalseClicks: 5
};

// Hörtest, selbst einstellen: der Ton pulsiert, die Person stellt ihn gerade noch hörbar ein
export const SLIDER_TEST = {
    toneMs: 900,
    pauseMs: 500,
    buttonStepDb: 2        // Knöpfe "leiser" / "lauter"
};

// Leiseste Lautstärke: Rauschen wird lauter, bis man es gerade hört -> PreGain
export const NOISE_TEST = {
    startDb: -94,          // dBFS
    maxDb: -20,            // Firmware: TEST_NOISE_MAX_DB
    stepDb: 2,
    stepMs: 700,           // knapp 3 dB pro Sekunde
    pauseMinMs: 800,       // zufällige Stille vorher
    pauseMaxMs: 2500,
    runs: 2,
    maxDiffDb: 6,          // weichen die Durchgänge stärker ab, folgt ein dritter
    restartBelowDb: 14     // spätere Durchgänge beginnen so weit unter dem ersten Ergebnis
};

// Grundrauschen am Eingang messen (Musik pausiert) -> Expander
export const HISS_TEST = {
    seconds: 5,
    minSamples: 8,         // die Messwerte kommen alle 250 ms
    maxDb: -45,            // lauter am Eingang heißt: Da läuft noch Musik
    drawFromDb: -100       // tiefere Grenzen im Diagramm weglassen
};

// Einmessen mit dem Mikrofon
export const CALIBRATION = {
    // Android-Kompatibilitätsrichtlinie (CDD): 90 dB SPL bei 1 kHz -> RMS 2500/32768 = -22,4 dBFS
    micOffsetDefaultDb: 112.4,
    ambientSeconds: 3,
    probeLevelDb: -40,     // erst leise prüfen, wie laut die Anlage ist
    probeSeconds: 1,
    targetSpl: 65,         // Lautstärke zum Einmessen
    noiseMaxDb: -20,       // lautestes Rauschen. Firmware: TEST_NOISE_MAX_DB
    minSpl: 50,            // leiser am Hörplatz -> Verstärker lauter stellen
    settleMs: 700,         // Ein-/Ausblenden, Nachhall und Bluetooth abwarten
    noiseSeconds: 4,
    bandSeconds: 2,
    maxMeterDiffDb: 6,     // so weit dürfen Bandpegel und Ausgangspegel des DSP beim selben Ton auseinanderliegen
    minDistanceDb: 8,      // Messton soll so weit über dem Raumgeräusch liegen
    minDspLevelDb: -70,    // darunter kommt am DSP-Ausgang nichts an
    minMicLevelDb: -100,   // darunter liefert das Mikrofon praktisch nichts
    offsetMinDb: 20,       // plausibler Versatz (Firmware prüft dasselbe)
    offsetMaxDb: 200
};

// Einstellungen aus dem Hörtest (Rechenweg: logic/fitting.js)
export const FITTING = {
    postGainDb: -10,        // Platz nach oben, damit der Limiter trotz Anhebung selten eingreift
    quietInputDb: -60,      // so leise Stellen der Musik (dBFS) soll der PreGain gerade hörbar machen
    maxPreGainDb: 20,
    audibleMarginDb: 5,     // normale Sprache soll mindestens so weit über der Hörschwelle liegen
    lossIgnoredDb: 10,      // so viel Abweichung vom Normalen ist üblich
    strengths: { weak: 0.15, medium: 0.3, strong: 0.45 }, // Anteil des Hörverlusts als Zusatz-Boost
    maxBoostDb: 15,
    // Kompressor aus der gemessenen Obergrenze ("laut, aber noch angenehm"):
    loudAboveSpeechDb: 20,  // laute Stellen liegen so weit über normaler Sprache und sollen an der Obergrenze enden
    maxRatio: 4,
    assumedComfortSpl: 90,  // Obergrenze, wenn auch der lauteste Testton noch angenehm war (vorsichtig geschätzt)
    // Ersatz, wenn die Obergrenze nicht gemessen wurde: Verhältnis je nach Hörverlust (dB) im Band
    ratios: [{ loss: 20, ratio: 1.5 }, { loss: 40, ratio: 2 }, { loss: 60, ratio: 2.5 }],
    // je Kompressor-Band: zugehörige TEST_BANDS, Testton für die Obergrenze, Pegel normaler Sprache (dB SPL)
    compBands: [
        { bands: [0, 1], testBand: 1, speechSpl: 62 },
        { bands: [2], testBand: 2, speechSpl: 54 },
        { bands: [3], testBand: 3, speechSpl: 49 },
        { bands: [4, 5, 6], testBand: 4, speechSpl: 45 }
    ],
    compAboveSpeechDb: 5,    // Kompressor: ab so viel über normaler Sprache
    expAboveHissDb: 8,       // Expander: so weit über dem gemessenen Grundrauschen, aber höchstens ...
    expBelowSpeechDb: 25,    // ... so weit unter normaler Sprache ...
    expBelowQuietDb: 10      // ... und unter den leisen Stellen, die der PreGain hörbar machen soll
};

// Pegel-Abgleich der Diagnose: Töne mit bekanntem Pegel (logic/level-fit.js)
export const LEVEL_FIT = {
    band: 2,               // 1 kHz
    topDb: -25,            // lautester Ton (Spitze in dBFS)
    stepDb: 8,
    steps: 4,
    minPoints: 3,
    settleMs: 900,         // Einblenden und Einschwingen der Pegelmessung
    reads: 3,
    maxErrorDb: 1.5,       // so genau muss die Umrechnung alle Töne treffen
    maxMeterErrorDb: 3     // so weit darf der Ausgangspegel vom bekannten Pegel abweichen
};

// Nutzen der Hörhilfe in der Diagnose (logic/benefit.js)
export const BENEFIT = {
    importance: [0.06, 0.17, 0.24, 0.26, 0.15, 0.08, 0.04], // Bedeutung der TEST_BANDS für Sprache (nach ANSI S3.5)
    maxChangeDb: 50,
    smoothing: 0.05        // Anteil der neuen Messung (alle 250 ms), also über etwa 5 s gemittelt
};

// Testsignale aus dem Browser (Diagnose), für das Gerät am Eingang des ADAU. Pegel in dBFS (RMS)
export const GENERATOR = {
    levelMinDb: -80,
    levelMaxDb: -10,
    levelStartDb: -30,
    maxSignals: 12,
    bandQ: 4,              // Rauschen um eine Frequenz: 2 Bandpässe, ca. 1/4 Oktave (wie im Hörtest)
    noiseSeconds: 10,      // Länge der Rausch-Schleife
    fadeSeconds: 0.03
};

// Bluetooth. Firmware: include/BleHandler.h
export const BLE = {
    deviceName: 'DSP-Hoergeraet',
    service: 'a8c1e000-7d4e-4b3a-9f2a-5c6e8d1b2f30',
    command: 'a8c1e001-7d4e-4b3a-9f2a-5c6e8d1b2f30',
    response: 'a8c1e002-7d4e-4b3a-9f2a-5c6e8d1b2f30',
    meter: 'a8c1e003-7d4e-4b3a-9f2a-5c6e8d1b2f30',
    responseTimeoutMs: 6000,
    reconnectMs: 2000,
    maxCommandBytes: 512
};
