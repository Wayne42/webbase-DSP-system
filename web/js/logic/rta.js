// -------------------------------------
// Diagnose (Pegel pro Band vorher/nachher): Auswertung ohne Darstellung
// -------------------------------------

import { RTA_BAND_COUNT, RTA_RANGE, RTA_SILENCE_DB, RTA_SMOOTHING } from '../config.js';
import { dbToPower, meanPowerDb } from './levels.js';

const audible = value => value !== null && value > RTA_SILENCE_DB;

// Glättung: neu = alt + (Messwert - alt) * Anteil  (gleitender Mittelwert, damit die Linie nicht zappelt)
//   Trägheit ungefähr = 0,25 s / -ln(1 - Anteil): Anteil 0,3 -> 0,7 s, Anteil 0,05 -> 5 s. Geglättet wird in dB.
// diff = nachher - vorher: In dB ist die Differenz zweier Pegel die Verstärkung dazwischen.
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

// Mittel aus linkem und rechtem Kanal je Band (dBFS), über die Leistung gemittelt (Grund: levels.js, meanPowerDb).
// Mittel, nicht Summe: Das Ergebnis liegt 3 dB unter dem Gesamtpegel L+R.
export const combineChannels = (left, right) => left.map((value, i) => meanPowerDb([dbToPower(value), dbToPower(right[i])]));

// Das Gleiche für Rohwerte: einfacher Mittelwert, ohne Umrechnung
export const combineRaw = (left, right) => left.map((value, i) => (value + right[i]) / 2);

// Rohwerte -> Zeilen wie computeRows(), aber unverändert: nicht geglättet, keine Stille-Grenze, keine Änderung in dB
export const rawRows = (pre, post) => Array.from({ length: RTA_BAND_COUNT }, (_, i) => ({ pre: pre[i] ?? null, post: post[i] ?? null, diff: null }));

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

// Passender Bereich für Rohwerte: Das Format ist unbekannt, deshalb richtet er sich nur nach den Werten
export function fitRawRange(rows, marks = null) {
    const values = [...rows.flatMap(row => [row.pre, row.post]), ...(marks || [])].filter(value => value !== null);
    if (values.length === 0) return null;
    const min = Math.min(...values), max = Math.max(...values);
    const span = Math.max(max - min, Math.abs(max) * 0.05, 1e-6);
    const magnitude = 10 ** Math.floor(Math.log10(span / 4));
    const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(value => value >= span / 4);
    return { min: Math.floor(min / step) * step, max: (Math.floor(max / step) + 1) * step, step };
}

// Achsenbereich, der nicht bei jeder Messung springt: sofort größer, aber erst enger, wenn es eine Weile passt
// raw: Rohwerte statt dB
export function createAutoRange(raw = false) {
    let range = null; // erst mit den ersten Werten festlegen
    let tooWide = 0; // Messungen in Folge, für die ein engerer Bereich reichen würde
    return (rows, marks = null) => {
        const wanted = raw ? fitRawRange(rows, marks) : fitRange(rows, marks);
        if (!wanted) return range || (raw ? RTA_RANGE.initialRaw : RTA_RANGE.initial);
        if (!range) range = wanted;
        const fits = wanted.min >= range.min && wanted.max <= range.max;
        const muchSmaller = (range.max - range.min) - (wanted.max - wanted.min) >= (raw ? (range.max - range.min) / 2 : RTA_RANGE.shrinkDb);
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
