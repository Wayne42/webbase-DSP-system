// -------------------------------------
// EQ-Filter so berechnen, dass in jeder Bandmitte genau die gewünschte Anhebung ankommt.
// Die Filter überlappen sich; ohne Korrektur würden sich ihre Anhebungen aufaddieren.
// -------------------------------------

import { SAMPLE_RATE } from '../config.js';

// Wirkung eines Bell-Filters bei der Frequenz f in dB (gleiche Formel wie calculateFilterCoefficients() der Firmware)
export function bellDb({ freq, gain, q }, f) {
    const w0 = 2 * Math.PI * freq / SAMPLE_RATE;
    const A = Math.pow(10, gain / 40);
    const alpha = Math.sin(w0) / (2 * q);
    const w = 2 * Math.PI * f / SAMPLE_RATE;
    // |c0 + c1 z^-1 + c2 z^-2|² auf dem Einheitskreis
    const power = (c0, c1, c2) => c0 * c0 + c1 * c1 + c2 * c2 +
        2 * (c0 * c1 + c1 * c2) * Math.cos(w) + 2 * c0 * c2 * Math.cos(2 * w);
    const c1 = -2 * Math.cos(w0);
    return 10 * Math.log10(power(1 + alpha * A, c1, 1 - alpha * A) / power(1 + alpha / A, c1, 1 - alpha / A));
}

export const totalDb = (filters, f) => filters.reduce((sum, filter) => sum + bellDb(filter, f), 0);

// bands: [{ freq, q }], targets: gewünschte Anhebung je Band (dB) -> Filter [{ freq, q, gain }]
export function designFilters(bands, targets) {
    const filters = bands.map(({ freq, q }, i) => ({ freq, q, gain: targets[i] }));
    for (let round = 0; round < 200; round++) {
        const errors = filters.map((filter, i) => targets[i] - totalDb(filters, filter.freq));
        if (errors.every(e => Math.abs(e) < 0.01)) break;
        filters.forEach((filter, i) => { filter.gain += 0.4 * errors[i]; });
    }
    return filters.map(filter => ({ ...filter, gain: Math.round(filter.gain * 10) / 10 }));
}
