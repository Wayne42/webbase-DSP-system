// -------------------------------------
// Diagnose (Pegel pro Band vorher/nachher): Auswertung ohne Darstellung
// -------------------------------------

import { RTA_BAND_COUNT, RTA_SILENCE_DB } from '../config.js';

// Messwerte eines Kanals -> Zeilen { pre, post, diff } pro Band.
// gainOffset: Pre+Post Gain zum Herausrechnen (0 = nicht herausrechnen); muted: Ausgang stumm.
// diff = null, wenn nicht aussagekräftig (zu leise, stumm, kein Wert).
export function computeRows(pre, post, { gainOffset = 0, muted = false } = {}) {
    const rows = [];
    let silentBands = 0;
    for (let i = 0; i < RTA_BAND_COUNT; i++) {
        const p = Number.isFinite(pre[i]) ? pre[i] : null;
        const q = Number.isFinite(post[i]) ? post[i] : null;
        const tooQuiet = p === null || p < RTA_SILENCE_DB;
        if (tooQuiet) silentBands++;
        const diff = (tooQuiet || q === null || muted) ? null : q - p - gainOffset;
        rows.push({ pre: p, post: q, diff });
    }
    return { rows, allSilent: silentBands === RTA_BAND_COUNT };
}

// Kennzahlen: größte Anhebung/Absenkung (mit Bandindex) und Mittel über die gültigen Bänder
export function computeStats(rows) {
    const valid = rows.map((row, index) => ({ diff: row.diff, index })).filter(r => r.diff !== null);
    if (valid.length === 0) return null;
    const max = valid.reduce((a, b) => (b.diff > a.diff ? b : a));
    const min = valid.reduce((a, b) => (b.diff < a.diff ? b : a));
    return {
        boost: max.diff > 0.05 ? max : null,
        cut: min.diff < -0.05 ? min : null,
        mean: valid.reduce((sum, r) => sum + r.diff, 0) / valid.length,
        validCount: valid.length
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

// Weiche Annäherung eines angezeigten Werts an den Zielwert (für die Animation).
// Erscheint ein Wert neu, springt er direkt an die Stelle.
export function approach(current, target, factor) {
    if (target === null) return null;
    if (current === null) return target;
    const next = current + (target - current) * factor;
    return Math.abs(target - next) < 0.05 ? target : next;
}
