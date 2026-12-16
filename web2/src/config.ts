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
  /** Reglerbereich der Testtöne in dBFS. PLATZHALTER, bis feststeht, welche Pegel der DSP wirklich abspielt. */
  levelMinDb: -60,
  levelMaxDb: 0,
  levelStepDb: 1,
  /** Expander-Schwelle in dBFS (Grundrauschen ausblenden): ganz links = aus. PLATZHALTER-Bereich. */
  expanderMinDb: -100,
  expanderMaxDb: -40,
  expanderStepDb: 1,
} as const;
