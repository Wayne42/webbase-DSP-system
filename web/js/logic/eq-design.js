// -------------------------------------
// EQ-Filter so berechnen, dass in jeder Bandmitte genau die gewünschte Anhebung ankommt.
// Die Filter überlappen sich; ohne Korrektur würden sich ihre Anhebungen aufaddieren.
//   Beispiel: Alle 7 Bänder sollen +10 dB bekommen. Mit 10 dB je Filter kämen 12,6 bis 16,8 dB heraus.
//   Nach der Korrektur stehen die Filter auf 5,1 bis 8,4 dB, und in jeder Bandmitte sind es genau 10 dB.
// Deshalb zeigen die Filter-Regler nach dem Hörtest andere Zahlen als die Balken im Ergebnis. Das ist richtig so.
// -------------------------------------

import { SAMPLE_RATE } from '../config.js';

// Wirkung eines Bell-Filters bei der Frequenz f in dB (gleiche Formel wie calculateFilterCoefficients() der Firmware)
//   Quelle: Audio EQ Cookbook (R. Bristow-Johnson), Filter "peakingEQ"
//   w0 = 2π * freq / Abtastrate           Mittenfrequenz als Winkel
//   A  = 10^(gain / 40)                   Wurzel aus der Verstärkung. In der Mitte bleibt vom Bruch unten nur
//                                         (alpha*A) / (alpha/A) = A² = 10^(gain / 20) übrig, also genau gain
//   alpha = sin(w0) / (2 * q)             Breite: großes q = schmaler Filter
//   H(z) = [(1 + alpha*A) - 2cos(w0) z^-1 + (1 - alpha*A) z^-2] / [(1 + alpha/A) - 2cos(w0) z^-1 + (1 - alpha/A) z^-2]
//   Gesucht ist die Verstärkung bei f, also |H|² für z = e^(jw). Sie ist Zähler-Leistung durch Nenner-Leistung,
//   in dB 10 * log10(...). Beispiel für die Überlappung:
//   +6 dB bei 1 kHz mit q 1,4 wirkt bei 2 kHz noch mit +1,1 dB.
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

// Alle Filter liegen hintereinander: Die Verstärkungen multiplizieren sich, in dB addieren sie sich.
export const totalDb = (filters, f) => filters.reduce((sum, filter) => sum + bellDb(filter, f), 0);

// Schrittweise Annäherung: mit den Wunschwerten anfangen, an jeder Bandmitte nachrechnen, was wirklich herauskommt,
// und jeden Filter um einen Teil des Fehlers (Wunsch - Ergebnis) nachstellen, bis alle auf 0,01 dB stimmen.
//   0,4: nur 40 % des Fehlers je Runde. Jeder Filter verändert auch seine Nachbarn, mit 100 % würde es überschwingen.
//   200: Sicherheitsgrenze, normalerweise sind es viel weniger Runden.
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
