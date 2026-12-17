// Zustand des Bildschirms "Diagnose" (nur Anzeige/Bedienung, keine DSP-Einstellungen).
//   live      Live-Messwerte an/aus (gespeichert, Standard AUS: die laufende Abfrage kann ein Störgeräusch verursachen)
//   frozen    Anzeige angehalten
//   channel   Kanal der Band-Anzeige
//   unit      Einheit der Band-Anzeige
//   bypass    "Zum Vergleich umgehen" – wie in der Firmware NICHT gespeichert, nach Neuladen alles aktiv
//   signals   Testsignale aus diesem Gerät
import { DIAGNOSIS } from '../config';
import { createStore } from '../services/store';

export type Channel = 'L' | 'R';
export type Unit = 'raw' | 'dbfs' | 'spl';
export type BypassKey = 'eq' | 'comp' | 'exp' | 'limiter';
export type SignalType = 'sine' | 'band' | 'pink' | 'white';
export type SignalChannel = 'LR' | 'L' | 'R';

export interface TestSignal {
  id: number;
  type: SignalType;
  on: boolean;
  /** Hz (nur Ton und Rauschband) */
  freq: number;
  /** RMS in dBFS, wie die Diagnose */
  level: number;
}

export interface DiagnosisState {
  live: boolean;
  frozen: boolean;
  channel: Channel;
  unit: Unit;
  bypass: Record<BypassKey, boolean>;
  signals: TestSignal[];
  signalChannel: SignalChannel;
}

const LIVE_KEY = 'dsp2.liveMeter';
const VIEW_KEY = 'dsp2.diagnosisView';

function loadView(): Pick<DiagnosisState, 'channel' | 'unit'> {
  try {
    return { channel: 'L', unit: 'raw', ...JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') };
  } catch {
    return { channel: 'L', unit: 'raw' };
  }
}

export const diagnosis = createStore<DiagnosisState>({
  live: localStorage.getItem(LIVE_KEY) === '1',
  frozen: false,
  ...loadView(),
  bypass: { eq: false, comp: false, exp: false, limiter: false },
  signals: [],
  signalChannel: 'LR',
});
diagnosis.subscribe(() => {
  const s = diagnosis.get();
  localStorage.setItem(LIVE_KEY, s.live ? '1' : '0');
  localStorage.setItem(VIEW_KEY, JSON.stringify({ channel: s.channel, unit: s.unit }));
});

export function updateDiagnosis(change: Partial<DiagnosisState>): void {
  diagnosis.set({ ...diagnosis.get(), ...change });
}

export function setLive(live: boolean): void {
  updateDiagnosis({ live, frozen: false });
}

export function setBypass(key: BypassKey, on: boolean): void {
  updateDiagnosis({ bypass: { ...diagnosis.get().bypass, [key]: on } });
}

export function setAllBypass(on: boolean): void {
  updateDiagnosis({ bypass: { eq: on, comp: on, exp: on, limiter: on } });
}

// ---------- Testsignale ----------
let nextId = 1;
const S = DIAGNOSIS.signal;

export function addSignal(type: SignalType, freq: number = S.freqStart): void {
  const signal: TestSignal = { id: nextId++, type, on: true, freq, level: S.levelStart };
  updateDiagnosis({ signals: [...diagnosis.get().signals, signal] });
}

/** je ein Ton pro Diagnose-Band; ersetzt die Liste. Pegel so, dass die Summe 0 dBFS nicht überschreitet. */
export function setSignalsAllBands(): void {
  const level = S.levelStart - Math.round(10 * Math.log10(DIAGNOSIS.bands.length));
  updateDiagnosis({ signals: DIAGNOSIS.bands.map((freq) => ({ id: nextId++, type: 'sine', on: true, freq, level })) });
}

export function updateSignal(id: number, change: Partial<TestSignal>): void {
  updateDiagnosis({ signals: diagnosis.get().signals.map((s) => (s.id === id ? { ...s, ...change } : s)) });
}

export function removeSignal(id: number): void {
  updateDiagnosis({ signals: diagnosis.get().signals.filter((s) => s.id !== id) });
}

export function stopAllSignals(): void {
  updateDiagnosis({ signals: diagnosis.get().signals.map((s) => ({ ...s, on: false })) });
}
