// Frequenzgang der EQ-Filter für den Graphen.
// GLEICHE FORMEL wie in der Firmware (src/Sound.cpp, Glocke/Peaking-Biquad nach R. Bristow-Johnson)
// → bei Änderungen synchron halten!
//
//   w = 2π · f0 / fs        A = 10^(gain/40)        alpha = sin(w) / (2 · Q)
//   b0 = 1 + alpha·A   b1 = −2cos(w)   b2 = 1 − alpha·A
//   a0 = 1 + alpha/A   a1 = −2cos(w)   a2 = 1 − alpha/A
//
// Antwort bei Frequenz f: z = e^(jΩ), Ω = 2π · f / fs, |H| = |b0 + b1·z⁻¹ + b2·z⁻²| / |a0 + a1·z⁻¹ + a2·z⁻²|
// Beispiel: f = f0 → |H| = A² = 10^(gain/20), also genau "gain" dB.
// Mehrere Filter hintereinander: die dB-Werte addieren sich.
import type { Filter } from './dsp-store';

/** Abtastrate des DSP [Firmware: DSP_SAMPLINGFREQ] */
export const SAMPLE_RATE = 48000;

/** Verstärkung eines Filters in dB bei Frequenz f */
export function filterDb(filter: Filter, f: number, fs = SAMPLE_RATE): number {
  if (filter.bypass || filter.gain === 0 || filter.q <= 0) return 0;
  const w = (2 * Math.PI * filter.freq) / fs;
  const A = 10 ** (filter.gain / 40);
  const alpha = Math.sin(w) / (2 * filter.q);
  const cosw = Math.cos(w);
  const [b0, b1, b2] = [1 + alpha * A, -2 * cosw, 1 - alpha * A];
  const [a0, a1, a2] = [1 + alpha / A, -2 * cosw, 1 - alpha / A];

  const o = (2 * Math.PI * f) / fs;
  const c1 = Math.cos(o);
  const s1 = Math.sin(o);
  const c2 = Math.cos(2 * o);
  const s2 = Math.sin(2 * o);
  // b0 + b1·e^(−jΩ) + b2·e^(−2jΩ), getrennt in Real- und Imaginärteil
  const numRe = b0 + b1 * c1 + b2 * c2;
  const numIm = -(b1 * s1 + b2 * s2);
  const denRe = a0 + a1 * c1 + a2 * c2;
  const denIm = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10((numRe ** 2 + numIm ** 2) / (denRe ** 2 + denIm ** 2));
}

/** Summe aller Filter in dB bei Frequenz f */
export function totalDb(filters: Filter[], f: number): number {
  return filters.reduce((sum, flt) => sum + filterDb(flt, f), 0);
}

/** Logarithmisch verteilte Frequenzen von fMin bis fMax */
export function logFrequencies(fMin: number, fMax: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => fMin * (fMax / fMin) ** (i / (count - 1)));
}
