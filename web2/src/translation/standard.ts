// Variante "Standard": einfache, nachvollziehbare Regeln als Ausgangspunkt. Zahlen oben in RULES.
//
// EINFACH
//   Leise Geräusche +S dB, laute Geräusche +L dB (L ≤ S):
//     Pre Gain = S                      → alles wird um S lauter
//     Kompressor in allen 4 Bändern nimmt bei lauten Stellen (S − L) dB wieder weg:
//       Schwelle T = QUIET + S          (ruhige Sprache, nach dem Pre Gain gemessen)
//       laute Stelle liegt LOUD − QUIET dB über der ruhigen; dort soll (S − L) weggenommen werden:
//       (LOUD − QUIET) · (1 − 1/R) = S − L   →   R = 1 / (1 − (S − L) / (LOUD − QUIET))
//     Beispiel: S = 10, L = 3, QUIET = −50, LOUD = −20 → T = −40, 30 · (1 − 1/R) = 7 → R = 1,30
//     S = L → Kompressor aus.
//   Störgeräusch ausblenden E (dBFS am Eingang): Expander an, Schwelle E + S (wegen Pre Gain),
//     höchstens bis zur Kompressor-Schwelle. Ganz links (−100) = Expander aus.
//
// KALIBRIERUNG
//   EQ: Wo der leiseste angenehme Ton höher liegt als im Mittel aller Frequenzen, hört man schlechter →
//       Anhebung = Unterschied (höchstens MAX_EQ_DB). Ein Filter je Hörtest-Frequenz, Q = EQ_Q.
//       Beispiel: Mittel −40, bei 4 kHz −28 → +12 dB bei 4 kHz.
//   Expander: Schwelle aus dem Schritt "Stille" (+ Pre Gain).
//   Kompressor, Gains, Limiter: bleiben, wie sie sind.
import { CALIBRATION, ADVANCED } from '../config';
import { levelKey } from '../calibration/steps';
import type { DspSettings } from '../settings/dsp-store';
import type { Translation } from './types';

const RULES = {
  /** ruhige Sprache am Eingang (dBFS) */
  QUIET: -50,
  /** laute Stelle am Eingang (dBFS) */
  LOUD: -20,
  /** größte EQ-Anhebung aus der Kalibrierung (dB) */
  MAX_EQ_DB: 15,
  /** Güte der EQ-Filter aus der Kalibrierung */
  EQ_Q: 1.4,
};

const C = ADVANCED.comp;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Expander in allen Bändern setzen (threshold am Eingang, dBFS; undefined = aus) */
function withExpander(current: DspSettings, threshold: number | undefined): DspSettings {
  if (threshold === undefined || threshold <= CALIBRATION.expanderMinDb) {
    return { ...current, comp: { ...current.comp, expEnabled: false } };
  }
  const bands = current.comp.bands.map((b) => ({ ...b, expThreshold: clamp(Math.round(threshold + current.preGainDb), C.expMin, b.threshold) }));
  return { ...current, comp: { ...current.comp, expEnabled: true, bands } };
}

export const standard: Translation = {
  id: 'standard',
  name: 'Standard',
  description: 'Einfache Regeln: Pre Gain für leise Töne, Kompressor nimmt bei lauten wieder weg; EQ aus dem Unterschied der Hörschwellen.',

  simple(input, current) {
    const S = input.gainSoftDb;
    const L = Math.min(input.gainLoudDb, S);
    const reduce = S - L;
    const span = RULES.LOUD - RULES.QUIET;
    const ratio = reduce <= 0 ? 1 : clamp(1 / (1 - Math.min(reduce, span * 0.9) / span), C.ratioMin, C.ratioMax);
    const threshold = clamp(RULES.QUIET + S, C.thrMin, C.thrMax);

    const next: DspSettings = {
      ...current,
      preGainDb: clamp(S, ADVANCED.gain.min, ADVANCED.gain.max),
      comp: {
        ...current.comp,
        compEnabled: reduce > 0,
        bands: current.comp.bands.map((b) => ({ ...b, threshold, ratio: Math.round(ratio * 100) / 100 })),
      },
    };
    return withExpander(next, input.expanderDb);
  },

  expanderStep(threshold, current) {
    return withExpander(current, threshold);
  },

  calibration(state, current) {
    const freqs = CALIBRATION.frequencies;
    const mins = freqs.map((f) => state.levels[levelKey(f)]).map((r) => (r && !r.inaudible ? r.min : undefined));
    const known = mins.filter((v): v is number => v !== undefined);
    const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;

    // ein Filter je Hörtest-Frequenz (aufsteigend), übrige Filter bleiben, wie sie sind
    const sorted = [...freqs].sort((a, b) => a - b);
    const filters = current.filters.map((f, i) => {
      const freq = sorted[i];
      if (freq === undefined) return f;
      const r = state.levels[levelKey(freq)];
      const gain = r?.inaudible ? RULES.MAX_EQ_DB : r?.min === undefined ? 0 : clamp(r.min - average, 0, RULES.MAX_EQ_DB);
      return { freq, gain: Math.round(gain * 2) / 2, q: RULES.EQ_Q, bypass: false };
    });

    const threshold = state.expander.noHiss ? undefined : state.expander.threshold;
    return withExpander({ ...current, filters }, threshold);
  },
};
