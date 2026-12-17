import { describe, expect, it } from 'vitest';

import type { Filter } from './dsp-store';
import { filterDb, totalDb } from './eq';

const bell = (freq: number, gain: number, q = 1.4, bypass = false): Filter => ({ freq, gain, q, bypass });

describe('EQ-Frequenzgang', () => {
  it('trifft bei der Mittenfrequenz genau die Verstärkung', () => {
    expect(filterDb(bell(1000, 6), 1000)).toBeCloseTo(6, 6);
    expect(filterDb(bell(4000, -9, 3), 4000)).toBeCloseTo(-9, 6);
  });

  it('ist weit weg von der Mitte nahe 0 dB', () => {
    expect(Math.abs(filterDb(bell(1000, 6), 20))).toBeLessThan(0.1);
  });

  it('größeres Q = schmaler', () => {
    const wide = filterDb(bell(1000, 6, 0.7), 2000);
    const narrow = filterDb(bell(1000, 6, 5), 2000);
    expect(wide).toBeGreaterThan(narrow);
  });

  // Unabhängige Gegenprobe: Sinus Sample für Sample durch den Filter schicken (wie der DSP rechnet)
  // und die Ausgangs-Amplitude messen. Muss zum Graphen (filterDb) passen.
  it('passt zu einem echten Sinus durch den Filter (Zeitbereich)', () => {
    const fs = 48000;
    const simulateDb = (flt: Filter, f: number) => {
      const w = (2 * Math.PI * flt.freq) / fs;
      const A = 10 ** (flt.gain / 40);
      const alpha = Math.sin(w) / (2 * flt.q);
      const a0 = 1 + alpha / A;
      const b = [(1 + alpha * A) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha * A) / a0];
      const a = [(-2 * Math.cos(w)) / a0, (1 - alpha / A) / a0];
      let [x1, x2, y1, y2] = [0, 0, 0, 0];
      let [powIn, powOut] = [0, 0];
      const n = fs; // 1 s; nur die zweite Hälfte messen (Einschwingen vorbei)
      for (let i = 0; i < n; i++) {
        const x = Math.sin((2 * Math.PI * f * i) / fs);
        const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
        [x2, x1, y2, y1] = [x1, x, y1, y];
        if (i >= n / 2) {
          powIn += x * x;
          powOut += y * y;
        }
      }
      // Effektivwert (RMS), nicht Spitzenwert: bei hohen Frequenzen (z. B. 12 kHz = 4 Samples je Schwingung)
      // treffen die Samples die Spitze fast nie, der Spitzenwert wäre zu klein.
      return 10 * Math.log10(powOut / powIn);
    };
    const cases: [Filter, number][] = [
      [bell(1000, 6), 1000],
      [bell(1000, 6), 700],
      [bell(250, -10, 0.7), 400],
      [bell(4000, 12, 4), 4500],
      [bell(16000, 8, 1.4), 12000],
    ];
    for (const [flt, f] of cases) expect(filterDb(flt, f)).toBeCloseTo(simulateDb(flt, f), 1);
  });

  it('umgangene Filter und 0 dB wirken nicht; Filter addieren sich', () => {
    expect(filterDb(bell(1000, 6, 1.4, true), 1000)).toBe(0);
    expect(totalDb([bell(1000, 6), bell(1000, 3)], 1000)).toBeCloseTo(9, 6);
  });
});
