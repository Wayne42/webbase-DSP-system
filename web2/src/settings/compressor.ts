// Kennlinie des Kompressors/Expanders: wie viel dB ein Band bei Eingangspegel x wegnimmt.
// GLEICHE FORMEL wie in der Firmware (src/Sound.cpp, writeCompressor) und der alten Oberfläche
// (web/js/logic/compressor.js) → bei Änderungen alle synchron halten!
//
//   Kompressor (über der Schwelle T, Ratio R):   Absenkung = (x − T) · (1 − 1/R)
//   Expander   (unter der Schwelle E, fest 1:2): Absenkung = (E − x) · (2 − 1), höchstens 40 dB
//
// Beispiel: T = −40, R = 2, x = −20 → (−20 − (−40)) · (1 − 1/2) = 10 dB leiser → Ausgang −30 dBFS.
// Beispiel: E = −60, x = −70 → (−60 − (−70)) · 1 = 10 dB leiser → Ausgang −80 dBFS.
// Die Kurve hebt nie an (Anhebung macht der EQ).
import { ADVANCED } from '../config';
import type { CompBand } from './dsp-store';

export function gainDb(band: CompBand, x: number, compOn: boolean, expOn: boolean): number {
  let gain = 0;
  if (compOn && x > band.threshold) gain -= (x - band.threshold) * (1 - 1 / band.ratio);
  if (expOn && x < band.expThreshold) {
    gain -= Math.min((band.expThreshold - x) * (ADVANCED.comp.expRatio - 1), ADVANCED.comp.expMaxAttDb);
  }
  return gain;
}

/** Ausgang über Eingang, je 1 dB */
export function curvePoints(band: CompBand, xMin: number, xMax: number, compOn: boolean, expOn: boolean): { x: number; y: number }[] {
  const points = [];
  for (let x = xMin; x <= xMax; x += 1) points.push({ x, y: x + gainDb(band, x, compOn, expOn) });
  return points;
}
