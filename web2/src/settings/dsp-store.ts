// Alle Einstellungen des DSP (Bildschirm "Erweitert"; "Ton aus" teilt sich auch "Einfach").
// Aufbau wie in der alten Oberfläche / Firmware (Gains, Kompressor, Filter, Limiter, Mute).
// PLATZHALTER: liegt vorerst nur im Browser (localStorage). Später kommen die Werte vom ESP32 (/settings)
// und jede Änderung wird gesendet – dann wird nur diese Datei angepasst, die Oberfläche bleibt.
import { ADVANCED } from '../config';
import { createStore } from '../services/store';

export interface CompBand {
  /** Expander-Schwelle (dBFS): darunter wird abgesenkt (1:2) */
  expThreshold: number;
  /** Kompressor-Schwelle (dBFS): darüber wird verdichtet */
  threshold: number;
  /** Ratio n:1 */
  ratio: number;
}

export interface Filter {
  freq: number;
  gain: number;
  q: number;
  /** Filter umgehen (neutral) */
  bypass: boolean;
}

export interface DspSettings {
  preGainDb: number;
  postGainDb: number;
  muted: boolean;
  limiter: { enabled: boolean; thresholdDb: number };
  comp: { compEnabled: boolean; expEnabled: boolean; bands: CompBand[] };
  filters: Filter[];
}

const STORAGE_KEY = 'dsp2.dsp';

/** Startwerte = Zustand nach "Alles zurücksetzen" (wie /reset der Firmware) */
export function defaultSettings(): DspSettings {
  return {
    preGainDb: 0,
    postGainDb: 0,
    muted: false,
    limiter: { enabled: true, thresholdDb: -3 },
    comp: {
      compEnabled: false,
      expEnabled: false,
      bands: ADVANCED.compBands.map(() => ({ expThreshold: -60, threshold: -40, ratio: 2 })),
    },
    filters: ADVANCED.filter.defaults.map((freq) => ({ freq, gain: 0, q: ADVANCED.filter.defaultQ, bypass: false })),
  };
}

function load(): DspSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as DspSettings | null;
    // nur übernehmen, wenn Anzahl Filter und Bänder passen (z. B. alter Stand mit 4 Bändern → Startwerte)
    if (saved?.filters?.length === ADVANCED.filter.count && saved.comp?.bands?.length === ADVANCED.compBands.length) {
      return { ...defaultSettings(), ...saved };
    }
  } catch {
    /* kaputte Daten → Startwerte */
  }
  return defaultSettings();
}

export const dspSettings = createStore<DspSettings>(load());
dspSettings.subscribe(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(dspSettings.get())));

const update = (change: (s: DspSettings) => Partial<DspSettings>) => {
  const s = dspSettings.get();
  dspSettings.set({ ...s, ...change(s) });
};

export const setPreGain = (preGainDb: number) => update(() => ({ preGainDb }));
export const setPostGain = (postGainDb: number) => update(() => ({ postGainDb }));
export const setMuted = (muted: boolean) => update(() => ({ muted }));
export const setLimiter = (change: Partial<DspSettings['limiter']>) => update((s) => ({ limiter: { ...s.limiter, ...change } }));

export function setCompSwitch(change: Partial<Pick<DspSettings['comp'], 'compEnabled' | 'expEnabled'>>): void {
  update((s) => ({ comp: { ...s.comp, ...change } }));
}

/** Band ändern. Regel: Expander-Schwelle liegt nie über der Kompressor-Schwelle. */
export function setCompBand(index: number, change: Partial<CompBand>): void {
  update((s) => {
    const bands = s.comp.bands.map((b, i) => {
      if (i !== index) return b;
      const next = { ...b, ...change };
      if (change.threshold !== undefined && next.expThreshold > next.threshold) next.expThreshold = next.threshold;
      if (change.expThreshold !== undefined && next.expThreshold > next.threshold) next.expThreshold = next.threshold;
      return next;
    });
    return { comp: { ...s.comp, bands } };
  });
}

/** Werte eines Bands auf alle Bänder übernehmen */
export function copyCompBandToAll(index: number): void {
  update((s) => ({ comp: { ...s.comp, bands: s.comp.bands.map(() => ({ ...s.comp.bands[index] })) } }));
}

export function setFilter(index: number, change: Partial<Filter>): void {
  update((s) => ({ filters: s.filters.map((f, i) => (i === index ? { ...f, ...change } : f)) }));
}

export function resetAll(): void {
  dspSettings.set(defaultSettings());
}
