// Feste Werte der App. Was hier steht, muss teils zur Firmware passen (markiert mit [Firmware]).

export const BLE = {
  /** [Firmware] BLE_DEVICE_NAME in firmware/include/BleHandler.h */
  deviceName: 'DSP-Hoergeraet',
  /** [Firmware] UUIDs in firmware/include/BleHandler.h */
  service: 'a8c1e000-7d4e-4b3a-9f2a-5c6e8d1b2f30',
  command: 'a8c1e001-7d4e-4b3a-9f2a-5c6e8d1b2f30',
  response: 'a8c1e002-7d4e-4b3a-9f2a-5c6e8d1b2f30',
  meter: 'a8c1e003-7d4e-4b3a-9f2a-5c6e8d1b2f30',

  /** [Firmware] MAX_COMMAND_LENGTH: längster Befehl in Bytes */
  maxCommandBytes: 512,
  /** Höchstens so viele Befehle gleichzeitig unterwegs. [Firmware] COMMAND_QUEUE_LENGTH = 4,
   *  eine Stelle Reserve; mehr würde die Warteschlange im ESP32 überlaufen lassen (Befehl verworfen). */
  maxInFlight: 3,
  /** Wartezeit auf die Antwort, gemessen ab dem erfolgreichen Schreiben */
  responseTimeoutMs: 6000,
  /** Schlägt das Schreiben fehl (z. B. während der PIN-Abfrage), einmal nach dieser Pause wiederholen */
  writeRetryMs: 1500,
  /** Aufbau der Verbindung abbrechen nach */
  connectTimeoutMs: 10000,
  /** Pausen zwischen Wiederverbindungs-Versuchen nach einer Trennung (danach immer die letzte) */
  reconnectDelaysMs: [300, 1000, 2000, 5000],
  /** nach so vielen erfolglosen Versuchen aufgeben (dann wieder per Knopf) */
  reconnectMaxAttempts: 30,
} as const;

/**
 * Bildschirm "Erweitert": alle Einstellungen des DSP. Grenzen wie in der alten Oberfläche (web/js/config.js),
 * dort teils aus der Firmware übernommen (markiert mit [Firmware]).
 */
export const ADVANCED = {
  /** Pre/Post Gain in dB [Firmware] */
  gain: { min: -30, max: 30, step: 0.5 },
  /** Limiter-Grenze in dBFS [Firmware: LIMITER_MIN_DB, LIMITER_BLOCK_DB in src/Sound.cpp] */
  limiter: { min: -24, max: -3, step: 0.5 },
  /** Kompressor/Expander je Band [Firmware: setCompBand in src/Sound.cpp] */
  comp: {
    thrMin: -90,
    thrMax: 0,
    expMin: -100,
    ratioMin: 1,
    ratioMax: 10,
    ratioStep: 0.1,
    /** Expander fest 1:2, höchstens 40 dB Absenkung [Firmware: EXP_MAX_ATT_DB] */
    expRatio: 2,
    expMaxAttDb: 40,
  },
  /**
   * Bänder des Kompressors/Expanders: 4 Bänder, Trennfrequenzen 700 / 1500 / 3500 Hz (fest in SigmaStudio,
   * Block "Multiband RMS Compressor"). Die feine Anpassung je Frequenz macht der EQ.
   *   short = Text auf dem Auswahlknopf, range = Frequenzbereich, tests = Hörtest-/Diagnose-Frequenzen in diesem Band
   */
  compBands: [
    { short: 'bis 700', range: 'unter 700 Hz', tests: [250, 500] },
    { short: '0,7–1,5k', range: '700 Hz – 1,5 kHz', tests: [1000] },
    { short: '1,5–3,5k', range: '1,5 – 3,5 kHz', tests: [2000] },
    { short: 'ab 3,5k', range: 'über 3,5 kHz', tests: [4000, 6000, 8000] },
  ],
  /** Filter: Regler-Bereich; im Eingabefeld ist mehr möglich (input) [Firmware: Grenzen in Api.cpp] */
  filter: {
    count: 8,
    freq: { min: 20, max: 20000, inputMin: 10, inputMax: 20000 },
    gain: { min: -20, max: 20, step: 0.5, inputMin: -45, inputMax: 45 },
    q: { min: 0.3, max: 10, inputMin: 0.1, inputMax: 20 },
    defaults: [250, 500, 1000, 2000, 4000, 6000, 8000, 16000],
    defaultQ: 1.4,
  },
} as const;

/** Bildschirm "Diagnose". Werte aus der alten Oberfläche (web/js/config.js). */
export const DIAGNOSIS = {
  /** Mittenfrequenzen der Diagnose-Bänder [Firmware: NUM_RTA_BANDS, Bandpässe im DSP] */
  bands: [250, 500, 1000, 2000, 4000, 6000, 8000],
  /** neue Messwerte alle … ms [Firmware: meterRead] */
  intervalMs: 250,
  /** Anteil der neuen Messung beim Glätten, kleiner = ruhiger */
  smoothing: 0.3,
  /** darüber Warnung (0 dBFS ist das Maximum, etwas Messfehler erlaubt) */
  maxValidDb: 3,
  /** leiser gilt als Stille */
  silenceDb: -90,
  /** y-Achse: mindestens so viel dB hoch; größer sofort, enger erst nach shrinkAfterMs */
  range: { minSpanDb: 20, shrinkAfterMs: 3000 },
  /** Ausgangspegel: kleinster darstellbarer Wert (dBFS) */
  meterMinDb: -72,
  /** Testsignale (aus diesem Gerät, am Eingang des ADAU) */
  signal: { levelMin: -60, levelMax: 0, levelStart: -20, freqMin: 20, freqMax: 20000, freqStart: 1000 },
} as const;

/** Bildschirm "Einfach". Bereiche sind PLATZHALTER, bis die ESP32-Befehle feststehen. */
export const SIMPLE = {
  /** Verstärkung für leise Geräusche in dB */
  gainSoft: { min: 0, max: 30, step: 1, start: 10 },
  /** Verstärkung für laute Geräusche in dB */
  gainLoud: { min: 0, max: 20, step: 1, start: 3 },
} as const;

export const CALIBRATION = {
  /** Reihenfolge der Töne im Test: Mitte zuerst (am leichtesten zu hören), dann hoch, dann tief. */
  frequencies: [1000, 2000, 4000, 6000, 8000, 500, 250],
  /**
   * Reglerbereich der Testtöne in dBFS (Testton aus dem DSP, Befehl /testSignal).
   * Oben begrenzt die Firmware: Ton (Sinus) höchstens −10, Rauschen −20 dBFS [Firmware: TEST_*_MAX_DB in TestSignal.h].
   */
  levelMinDb: -80,
  levelMaxDb: { noise: -20, tone: -10 },
  levelStepDb: 1,
  /** Expander-Schwelle in dBFS (Grundrauschen ausblenden): ganz links = aus. PLATZHALTER-Bereich. */
  expanderMinDb: -100,
  expanderMaxDb: -40,
  expanderStepDb: 1,
} as const;
