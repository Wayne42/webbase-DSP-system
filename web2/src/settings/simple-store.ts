// Zustand des Bildschirms "Einfach". "Ton aus" liegt in dsp-store.ts (gemeinsam mit "Erweitert").
// PLATZHALTER: liegt vorerst nur im Browser (localStorage). Später kommen die Werte vom ESP32
// und jede Änderung wird dorthin gesendet – dann wird nur diese Datei angepasst, die Oberfläche bleibt.
import { CALIBRATION, SIMPLE } from '../config';
import { createStore } from '../services/store';

export interface SimpleSettings {
  /** "Original hören": alle DSP-Einstellungen überspringen */
  bypass: boolean;
  /** Verstärkung für leise Geräusche (dB) */
  gainSoftDb: number;
  /** Verstärkung für laute Geräusche (dB) */
  gainLoudDb: number;
  /** Expander-Schwelle (dBFS); ganz links = aus */
  expanderDb: number;
}

const STORAGE_KEY = 'dsp2.simple';

const DEFAULTS: SimpleSettings = {
  bypass: false,
  gainSoftDb: SIMPLE.gainSoft.start,
  gainLoudDb: SIMPLE.gainLoud.start,
  expanderDb: CALIBRATION.expanderMinDb,
};

function load(): SimpleSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<SimpleSettings>) };
  } catch {
    return DEFAULTS;
  }
}

export const simpleSettings = createStore<SimpleSettings>(load());
simpleSettings.subscribe(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(simpleSettings.get())));

export function updateSimple(change: Partial<SimpleSettings>): void {
  simpleSettings.set({ ...simpleSettings.get(), ...change });
}
