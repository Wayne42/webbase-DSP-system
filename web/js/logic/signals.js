// -------------------------------------
// Testsignale aus dem Browser: Pegel-Rechnung ohne Audio. Alle Pegel sind RMS in dBFS,
// damit sie zu den Werten der Diagnose passen.
// -------------------------------------

import { dbToLinear } from './levels.js';

// crest: so viel höher liegen die Spitzen über dem RMS-Wert (Faktor; bei Rauschen ungefähr)
export const SIGNAL_TYPES = {
    sine: { label: 'Ton', hasFreq: true, crest: Math.SQRT2 },
    band: { label: 'Rauschband', hasFreq: true, crest: 4 },
    pink: { label: 'Rosa Rauschen', hasFreq: false, crest: 4 },
    white: { label: 'Weißes Rauschen', hasFreq: false, crest: 1.8 }
};

// Wirkung (Leistung) eines Bandpasses mit 0 dB in der Mitte bei der Frequenz f (wie BiquadFilterNode)
function bandpassPower(f, freq, q, sampleRate) {
    const w0 = 2 * Math.PI * freq / sampleRate;
    const w = 2 * Math.PI * f / sampleRate;
    const alpha = Math.sin(w0) / (2 * q);
    const detune = Math.cos(w) - Math.cos(w0);
    const pass = alpha * Math.sin(w);
    return pass * pass / (detune * detune + pass * pass);
}

// RMS von weißem Rauschen (RMS 1) nach zwei gleichen Bandpässen hintereinander
export function bandNoiseRms(freq, q, sampleRate) {
    const steps = 4000;
    const nyquist = sampleRate / 2;
    let sum = 0;
    // logarithmisch abtasten, damit auch schmale tiefe Bänder genau werden
    const from = 5;
    const ratio = Math.pow(nyquist / from, 1 / steps);
    for (let i = 0, f = from; i < steps; i++, f *= ratio) {
        const center = f * Math.sqrt(ratio);
        sum += Math.pow(bandpassPower(center, freq, q, sampleRate), 2) * f * (ratio - 1);
    }
    return Math.sqrt(sum / nyquist);
}

// Alle laufenden Signale zusammen: { rmsDb, clipping }. clipping: Die Spitzen können über den Maximalwert gehen.
export function sumSignals(signals) {
    const power = signals.reduce((sum, { level }) => sum + Math.pow(dbToLinear(level), 2), 0);
    const tones = signals.filter(({ type }) => type === 'sine');
    const noises = signals.filter(({ type }) => type !== 'sine');
    // Spitzen von Tönen können sich voll addieren, Rauschen addiert sich als Leistung
    const tonePeak = tones.reduce((sum, { level }) => sum + dbToLinear(level) * SIGNAL_TYPES.sine.crest, 0);
    const noisePeak = Math.sqrt(noises.reduce((sum, { type, level }) => sum + Math.pow(dbToLinear(level) * SIGNAL_TYPES[type].crest, 2), 0));
    return { rmsDb: power > 0 ? 10 * Math.log10(power) : -Infinity, clipping: tonePeak + noisePeak > 1 };
}
