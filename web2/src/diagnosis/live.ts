// Messwerte für die Diagnose: echt vom ESP32 (wenn verbunden) oder vorgetäuscht (diagnosis/demo.ts).
// Alle 250 ms neu, geglättet (DIAGNOSIS.smoothing). Nur solange "Live" an und nicht angehalten ist;
// danach bleiben die letzten Werte stehen.
//
// Umrechnung der Rohwerte aus dem Messwert-Paket (services/ble/protocol.ts, decodeMeter):
//   Bandpegel  roh → dBFS = 3,0103 · (roh − 30)            (diagnosis/levels.ts, rawToDbfs)
//   Ausgang    Leistung → dBFS = 10 · log10(Leistung)       (0 → unter −72 dBFS, kleinster Wert des DSP)
import { useEffect, useState } from 'react';

import { DIAGNOSIS } from '../config';
import { ble, type MeterFrame } from '../services/ble';
import { demoMeasure } from './demo';
import { rawToDbfs } from './levels';
import type { Channel } from './store';

export interface Levels {
  /** je Kanal ein Wert pro Band (dBFS) */
  pre: Record<Channel, number[]>;
  post: Record<Channel, number[]>;
  /** Ausgangspegel L/R (dBFS) */
  out: Record<Channel, number>;
}

const powerToDb = (p: number) => (p > 0 ? 10 * Math.log10(p) : -Infinity);

/** Messwert-Paket des ESP32 → Levels (dBFS) */
export function frameToLevels(f: MeterFrame): Levels {
  const bands = (a: Float64Array) => Array.from(a, rawToDbfs);
  return {
    pre: { L: bands(f.preL), R: bands(f.preR) },
    post: { L: bands(f.postL), R: bands(f.postR) },
    out: { L: powerToDb(f.outLeft), R: powerToDb(f.outRight) },
  };
}

const smooth = (old: number, next: number) =>
  Number.isFinite(old) && Number.isFinite(next) ? old + DIAGNOSIS.smoothing * (next - old) : next;

function mix(old: Levels | null, next: Levels): Levels {
  if (!old || old.pre.L.length !== next.pre.L.length) return next;
  const m = (a: number[], b: number[]) => b.map((v, i) => smooth(a[i], v));
  return {
    pre: { L: m(old.pre.L, next.pre.L), R: m(old.pre.R, next.pre.R) },
    post: { L: m(old.post.L, next.post.L), R: m(old.post.R, next.post.R) },
    out: { L: smooth(old.out.L, next.out.L), R: smooth(old.out.R, next.out.R) },
  };
}

/** connected: echte Werte vom ESP32 (Abo nur, solange live und nicht angehalten), sonst Demo */
export function useLevels(live: boolean, frozen: boolean, connected: boolean): Levels | null {
  const [levels, setLevels] = useState<Levels | null>(null);

  useEffect(() => {
    if (!live || frozen) return;
    if (connected) {
      // ESP32 liest den DSP nur, solange jemand abonniert hat (Störgeräusch!)
      const release = ble.acquireMeter();
      const unsubscribe = ble.meter.subscribe(() => {
        const frame = ble.meter.get();
        if (frame) setLevels((old) => mix(old, frameToLevels(frame)));
      });
      return () => {
        unsubscribe();
        release();
      };
    }
    const tick = () => setLevels((old) => mix(old, demoMeasure()));
    tick();
    const timer = setInterval(tick, DIAGNOSIS.intervalMs);
    return () => clearInterval(timer);
  }, [live, frozen, connected]);

  return levels;
}
