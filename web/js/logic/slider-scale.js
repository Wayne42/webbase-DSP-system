// -------------------------------------
// Slider mit logarithmischer oder linearer Einteilung: Position 0 ... SLIDER_STEPS <-> Wert
// Frequenz und Q logarithmisch, damit z. B. jede Oktave gleich viel Platz hat.
// -------------------------------------

import { clamp } from './numbers.js';

export const SLIDER_STEPS = 400;

// Auf glatte Werte runden: step fest (z. B. 0,5 dB) oder auf 2 Stellen (z. B. 1234 -> 1200, 1,37 -> 1,4)
function roundValue(value, { step }) {
    const unit = step || Math.pow(10, Math.floor(Math.log10(value)) - 1);
    return Number((Math.round(value / unit) * unit).toFixed(3));
}

// scale: { min, max, log: true } oder { min, max, step }
export function positionToValue(position, scale) {
    const part = position / SLIDER_STEPS;
    const { min, max, log } = scale;
    return clamp(roundValue(log ? min * Math.pow(max / min, part) : min + part * (max - min), scale), min, max);
}

export function valueToPosition(value, { min, max, log }) {
    const v = clamp(value, min, max);
    return Math.round(SLIDER_STEPS * (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min)));
}
