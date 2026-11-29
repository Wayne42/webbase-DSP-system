// -------------------------------------
// Feste Werte der Weboberfläche an einer Stelle.
// Werte mit "Firmware:" müssen zur Firmware (ESP32) passen.
// -------------------------------------

// Firmware: NUM_FILTERS in include/IO.h
export const FILTER_COUNT = 8;

// Eingabegrenzen
export const GAIN_LIMIT_DB = 30; // Pre/Post Gain: -30 ... +30 dB
export const FILTER_LIMITS = { freqMin: 10, freqMax: 24000, gainMin: -45, gainMax: 45 };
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
export const RTA_BAND_COUNT = 8;
// Nur Ersatz, bis die Frequenzen aus dem DSP gelesen sind (Stand Export 28.11.2026)
export const RTA_DEFAULT_FREQUENCIES = [100, 1100, 2100, 3100, 4100, 5100, 6100, 7100];
export const RTA_SILENCE_DB = -90;   // ist "vorher" leiser, ist die Änderung nicht aussagekräftig
export const RTA_FLOOR_DB = -119.9;  // Firmware begrenzt Stille auf -120 dB

// Hörtest
export const HEARING_TEST = {
    frequencies: [250, 500, 1000, 2000, 4000, 6000, 8000, 16000], // Reihenfolge = Filter 1 ... 8
    levelMinDb: -80,      // Startlautstärke des Tons in dBFS
    levelMaxDb: 0,        // Endlautstärke in dBFS
    rampDbPerSec: 5,      // Anstieg -> 16 s von -80 bis 0 dBFS
    pauseMinMs: 1000,     // zufällige Pause vor jedem Ton, damit man nicht "mitzählt"
    pauseMaxMs: 2500,
    filterQ: 1.4,         // ca. 1 Oktave Bandbreite
    noiseTargetDb: -60    // Hörschwelle des Rauschens soll nach dem Pre Gain hier liegen
};

// Kalibrierung dBFS <-> dB SPL
export const CALIBRATION = {
    // Android-Kompatibilitätsrichtlinie (CDD): 90 dB SPL bei 1 kHz -> RMS 2500/32768 = -22,4 dBFS
    micOffsetDefaultDb: 112.4,
    measureSeconds: 5,
    noiseSeconds: 3,
    minDspLevelDb: -70,   // darunter liegt am DSP-Ausgang kein brauchbares Signal an
    minDistanceDb: 10,    // Messsignal soll mind. 10 dB über dem Umgebungsgeräusch liegen
    minMicLevelDb: -100,  // darunter liefert das Mikrofon praktisch nichts
    offsetMinDb: 20,      // plausibler Versatz (Firmware prüft dasselbe)
    offsetMaxDb: 200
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
