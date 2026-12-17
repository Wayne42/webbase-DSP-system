// Mit welchen Lautstärken misst das Mikrofon je Frequenz? Aus den Zwischenergebnissen des Ton-Tests:
//   leise  = leiseste angenehme Lautstärke dieses Tons
//   laut   = lauteste angenehme Lautstärke dieses Tons
//   mittel = genau dazwischen (in dB gemittelt)
// Beispiel: leise −50 dBFS, laut −10 dBFS → mittel −30 dBFS.
// Fehlen Werte (z. B. Ton nicht hörbar), wird der ganze Reglerbereich genommen.
import { CALIBRATION } from '../config';
import { levelMax } from './steps';
import type { MicPoint, Range } from './store';

export type MicPlan = Required<MicPoint>;

export function micPlan(range: Range | undefined, freq: number): MicPlan {
  const low = !range || range.inaudible || range.min === undefined ? CALIBRATION.levelMinDb : range.min;
  const high = !range || range.inaudible || range.max === undefined ? levelMax(freq) : range.max;
  return { min: low, mid: Math.round((low + high) / 2), max: high };
}
