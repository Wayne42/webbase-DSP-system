import { describe, expect, it } from 'vitest';

import { dbfsToRaw, powerSum, rawToDbfs, sumSignals } from './levels';
import type { TestSignal } from './store';

const sig = (type: TestSignal['type'], level: number): TestSignal => ({ id: 0, type, on: true, freq: 1000, level });

describe('Diagnose-Pegel', () => {
  it('Rohwert ↔ dBFS (Beispiel aus dem Kommentar)', () => {
    expect(rawToDbfs(20)).toBeCloseTo(-30.1, 1);
    expect(rawToDbfs(30)).toBe(0);
    expect(dbfsToRaw(rawToDbfs(17.3))).toBeCloseTo(17.3, 9);
  });

  it('Leistungen addieren sich', () => {
    expect(powerSum([-20, -20])).toBeCloseTo(-16.99, 2);
    expect(powerSum([])).toBe(-Infinity);
  });

  it('Testsignale: Spitzen über 0 dBFS werden erkannt', () => {
    expect(sumSignals([sig('sine', -6)]).clipping).toBe(false); // Spitze 0,5 · √2 = 0,71
    expect(sumSignals([sig('sine', -6), sig('sine', -6)]).clipping).toBe(true); // 1,41
    expect(sumSignals([sig('pink', -10)]).clipping).toBe(true); // 0,32 · 4 = 1,26
  });
});
