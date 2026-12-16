// Zustand der Kalibrierung: aktueller Schritt und alle Eingaben/Messwerte.
// Liegt im Browser (localStorage), damit nichts verloren geht (Tab-Wechsel, Neuladen).
import { createStore } from '../services/store';
import { STEPS, type Bound } from './steps';

const STORAGE_KEY = 'dsp2.calibration';

/** leiseste / lauteste angenehme Reglerstellung (dB) */
export interface Range {
  min?: number;
  max?: number;
  /** "Ich höre auch ganz laut nichts" (nur beim leisesten Wert möglich) */
  inaudible?: boolean;
}

/** Mikrofon-Messung je Frequenz: gemessener Pegel bei leise / mittel / laut */
export interface MicPoint {
  min?: number;
  mid?: number;
  max?: number;
}
export type MicLevel = keyof MicPoint;

/** Expander gegen das Grundrauschen des Lautsprechers */
export interface ExpanderSetting {
  /** Schwelle in dBFS: darunter wird ausgeblendet */
  threshold?: number;
  /** "Ich höre kein Störgeräusch" → Expander bleibt aus */
  noHiss?: boolean;
}

export interface CalibrationState {
  /** aktueller Bildschirm (Index in STEPS) */
  index: number;
  /** weitester bisher erreichter Bildschirm (bis dorthin darf man springen) */
  reached: number;
  /** abgehakte Punkte der Lautsprecher-Checkliste */
  setup: Record<string, boolean>;
  /** Expander-Einstellung (Schritt "Stille") */
  expander: ExpanderSetting;
  /** Grenzen je "noise" bzw. Frequenz (levelKey) */
  levels: Record<string, Range>;
  /** Mikrofon-Messwerte je Frequenz */
  mic: Record<string, MicPoint>;
}

const EMPTY: CalibrationState = { index: 0, reached: 0, setup: {}, expander: {}, levels: {}, mic: {} };

function load(): CalibrationState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as CalibrationState | null;
    if (saved && typeof saved.index === 'number') {
      const last = STEPS.length - 1;
      return { ...EMPTY, ...saved, index: Math.min(saved.index, last), reached: Math.min(saved.reached, last) };
    }
  } catch {
    /* kaputte Daten → neu anfangen */
  }
  return EMPTY;
}

export const calibration = createStore<CalibrationState>(load());
calibration.subscribe(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(calibration.get())));

const update = (change: (s: CalibrationState) => Partial<CalibrationState>) => {
  const s = calibration.get();
  calibration.set({ ...s, ...change(s) });
};

// ---------------- Navigation ----------------

export function goTo(index: number): void {
  update((s) => (index >= 0 && index <= s.reached ? { index } : {}));
}

export function next(): void {
  update((s) => {
    const index = Math.min(s.index + 1, STEPS.length - 1);
    return { index, reached: Math.max(s.reached, index) };
  });
}

export function back(): void {
  update((s) => ({ index: Math.max(s.index - 1, 0) }));
}

/** Alles löschen und von vorn beginnen */
export function restart(): void {
  calibration.set(EMPTY);
}

// ---------------- Eingaben ----------------

export function setSetupCheck(id: string, checked: boolean): void {
  update((s) => ({ setup: { ...s.setup, [id]: checked } }));
}

export function setExpander(change: ExpanderSetting): void {
  update((s) => ({ expander: { ...s.expander, ...change } }));
}

export function setLevel(key: string, bound: Bound, value: number): void {
  update((s) => {
    const range = { ...s.levels[key], [bound]: value };
    if (bound === 'min') range.inaudible = false;
    // lauteste darf nicht unter der leisesten liegen
    if (bound === 'min' && range.max !== undefined && range.max < value) range.max = value;
    return { levels: { ...s.levels, [key]: range } };
  });
}

export function setInaudible(key: string, inaudible: boolean): void {
  update((s) => ({ levels: { ...s.levels, [key]: { ...s.levels[key], inaudible } } }));
}

export function setMic(freq: number, level: MicLevel, value: number | undefined): void {
  update((s) => ({ mic: { ...s.mic, [freq]: { ...s.mic[freq], [level]: value } } }));
}

export function clearMic(freq: number): void {
  update((s) => ({ mic: { ...s.mic, [freq]: {} } }));
}
