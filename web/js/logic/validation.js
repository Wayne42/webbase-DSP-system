// -------------------------------------
// Eingaben prüfen. Jede Funktion liefert { value } oder { error } (Text für die Statuszeile).
// -------------------------------------

import { FILTER_LIMITS, GAIN_LIMIT_DB, LIMITER_LIMITS } from '../config.js';
import { parseNumber } from './numbers.js';

export function validateGain(text) {
    const value = parseNumber(text);
    if (value === null) return { error: 'Keine gültige Zahl (z. B. 0,5 oder -3)' };
    if (value < -GAIN_LIMIT_DB || value > GAIN_LIMIT_DB) {
        return { error: `Nur Werte von -${GAIN_LIMIT_DB} bis ${GAIN_LIMIT_DB} dB` };
    }
    return { value };
}

// { freq, gain, q } als Texte -> { value: { freq, gain, q } } oder { error }
export function validateFilter({ freq, gain, q }) {
    const values = { freq: parseNumber(freq), gain: parseNumber(gain), q: parseNumber(q) };
    if (Object.values(values).some(v => v === null)) return { error: 'Bitte Frequenz, Gain und Q als Zahl eingeben' };
    if (values.freq < FILTER_LIMITS.freqMin || values.freq > FILTER_LIMITS.freqMax) {
        return { error: `Frequenz: ${FILTER_LIMITS.freqMin} bis ${FILTER_LIMITS.freqMax} Hz` };
    }
    if (values.gain < FILTER_LIMITS.gainMin || values.gain > FILTER_LIMITS.gainMax) {
        return { error: `Gain: ${FILTER_LIMITS.gainMin} bis ${FILTER_LIMITS.gainMax} dB` };
    }
    if (values.q <= 0) return { error: 'Q muss größer als 0 sein' };
    return { value: values };
}

export function validateLimiterThreshold(text) {
    const value = parseNumber(text);
    if (value === null) return { error: 'Keine gültige Zahl (z. B. -6 oder -4,5)' };
    if (value < LIMITER_LIMITS.min || value > LIMITER_LIMITS.max) {
        return { error: `Nur Werte von ${LIMITER_LIMITS.min} bis ${LIMITER_LIMITS.max} dBFS` };
    }
    return { value };
}
