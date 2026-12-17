import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
});

import type { CalibrationState } from '../calibration/store';
import { gainDb } from '../settings/compressor';
import { defaultSettings } from '../settings/dsp-store';
import { standard } from './standard';

const simple = (gainSoftDb: number, gainLoudDb: number, expanderDb = -100) => ({ bypass: false, gainSoftDb, gainLoudDb, expanderDb });

describe('Variante Standard – Einfach', () => {
  it('Beispiel aus dem Kommentar: S = 10, L = 3 → Pre Gain 10, Schwelle −40, Ratio 1,30', () => {
    const r = standard.simple(simple(10, 3), defaultSettings());
    expect(r.preGainDb).toBe(10);
    expect(r.comp.compEnabled).toBe(true);
    expect(r.comp.bands[0].threshold).toBe(-40);
    expect(r.comp.bands[0].ratio).toBeCloseTo(1.3, 2);
  });

  it('laute Stelle bekommt wirklich nur L dB (Nachrechnung mit der Kennlinie)', () => {
    const r = standard.simple(simple(10, 3), defaultSettings());
    const loudIn = -20 + r.preGainDb; // laute Stelle nach dem Pre Gain
    const net = r.preGainDb + gainDb(r.comp.bands[0], loudIn, true, false);
    expect(net).toBeCloseTo(3, 0);
  });

  it('S = L → Kompressor aus; Expander-Schwelle + Pre Gain', () => {
    const r = standard.simple(simple(6, 6, -70), defaultSettings());
    expect(r.comp.compEnabled).toBe(false);
    expect(r.comp.expEnabled).toBe(true);
    expect(r.comp.bands[0].expThreshold).toBe(-64);
  });
});

describe('Variante Standard – Kalibrierung', () => {
  it('Anhebung = Abstand zum Mittel der leisesten Werte, höchstens 15 dB', () => {
    const levels: CalibrationState['levels'] = {
      '250': { min: -40 },
      '500': { min: -40 },
      '1000': { min: -40 },
      '2000': { min: -40 },
      '4000': { min: -28 },
      '6000': { min: -40 },
      '8000': { inaudible: true },
    };
    const state = { index: 0, reached: 0, setup: {}, expander: { threshold: -80 }, levels, mic: {} } as CalibrationState;
    const r = standard.calibration(state, defaultSettings());
    const at = (f: number) => r.filters.find((x) => x.freq === f)!;
    // Mittel der bekannten: (−40·5 − 28) / 6 = −38 → 4 kHz: +10, sonst 0 (nie negativ), 8 kHz nicht hörbar: 15
    expect(at(4000).gain).toBe(10);
    expect(at(1000).gain).toBe(0);
    expect(at(8000).gain).toBe(15);
    expect(r.comp.expEnabled).toBe(true);
    expect(r.comp.bands[0].expThreshold).toBe(-80);
  });
});
