// -------------------------------------
// Diagnose (Pegel pro Band vorher/nachher): Auswertung ohne Darstellung
// -------------------------------------

import { RTA_BAND_COUNT, RTA_RANGE, RTA_SILENCE_DB, RTA_SMOOTHING } from '../config.js';
import { dbToPower, meanPowerDb } from './levels.js';

const audible = value => value !== null && value > RTA_SILENCE_DB;

// Messwerte eines Kanals -> Zeilen { pre, post, diff } pro Band, über die Zeit geglättet.
// previous: Zeilen der letzten Messung oder null; muted: Ausgang stumm. Stille = null.
export function computeRows(pre, post, previous = null, muted = false, smoothing = RTA_SMOOTHING) {
    const smooth = (value, last) => {
        if (!Number.isFinite(value) || !audible(value)) return null;
        return last === null || last === undefined ? value : last + (value - last) * smoothing;
    };
    return Array.from({ length: RTA_BAND_COUNT }, (_, i) => {
        const last = previous ? previous[i] : {};
        const p = smooth(pre[i], last.pre);
        const q = muted ? null : smooth(post[i], last.post);
        return { pre: p, post: q, diff: p === null || q === null ? null : q - p };
    });
}

// Mittel aus linkem und rechtem Kanal je Band (dBFS)
export const combineChannels = (left, right) => left.map((value, i) => meanPowerDb([dbToPower(value), dbToPower(right[i])]));

// Mittlere Leistung je Band über mehrere Messungen [[dBFS je Band], ...]
export const averageBands = samples => samples[0].map((_, i) => meanPowerDb(samples.map(sample => dbToPower(sample[i]))));

// Passender Bereich für die y-Achse: so eng wie möglich um die Werte, auf glatte Schritte gerundet
export function fitRange(rows, marks = null) {
    const levels = rows.flatMap(row => [row.pre, row.post]);
    const values = [...levels, ...(marks || [])].filter(value => value !== null);
    if (values.length === 0) return null;
    let min = Math.min(...values) - RTA_RANGE.marginDb;
    let max = Math.max(...values) + RTA_RANGE.marginDb;
    const missing = RTA_RANGE.minSpanDb - (max - min);
    if (missing > 0) {
        min -= missing / 2;
        max += missing / 2;
    }
    const step = max - min > 40 ? 10 : 5;
    return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step, step };
}

// Achsenbereich, der nicht bei jeder Messung springt: sofort größer, aber erst enger, wenn es eine Weile passt
export function createAutoRange() {
    let range = null; // erst mit den ersten Werten festlegen
    let tooWide = 0; // Messungen in Folge, für die ein engerer Bereich reichen würde
    return (rows, marks = null) => {
        const wanted = fitRange(rows, marks);
        if (!wanted) return range || RTA_RANGE.initial;
        if (!range) range = wanted;
        const fits = wanted.min >= range.min && wanted.max <= range.max;
        const muchSmaller = (range.max - range.min) - (wanted.max - wanted.min) >= RTA_RANGE.shrinkDb;
        tooWide = fits && muchSmaller ? tooWide + 1 : 0;
        if (!fits || tooWide >= RTA_RANGE.shrinkAfter) {
            range = wanted;
            tooWide = 0;
        }
        return range;
    };
}

// Bandfrequenzen vom ESP32 ({ preL, preR, postL, postR } in Hz) prüfen.
// Liefert { readable, freqs, mismatch }: mismatch = die 4 Diagnose-Blöcke sind unterschiedlich eingestellt.
export function checkFrequencies(rtaFreqs) {
    const blocks = rtaFreqs ? ['preL', 'preR', 'postL', 'postR'].map(key => rtaFreqs[key] || []) : [];
    const readable = blocks.length === 4 && blocks.every(b => b.length === RTA_BAND_COUNT && b.every(f => f > 0));
    if (!readable) return { readable: false, freqs: null, mismatch: false };
    const freqs = blocks[0].slice();
    const mismatch = blocks.some(b => b.some((f, i) => Math.abs(f - freqs[i]) > Math.max(5, freqs[i] * 0.02)));
    return { readable: true, freqs, mismatch };
}
