// -------------------------------------
// Nutzen der Hörhilfe aus den aktuellen Pegeln: Wie viel ist hörbar, und wie viel leiser kann man stellen?
// Näherung nach dem Speech Intelligibility Index (ANSI S3.5): Jedes Band zählt nach seiner Bedeutung für Sprache.
// Hörbar ist ein Band ganz, wenn sein mittlerer Pegel 15 dB über der Hörschwelle liegt (dann sind auch leise Silben da),
// und gar nicht, wenn er 15 dB darunter liegt (dann verschwinden auch die Spitzen).
// -------------------------------------

import { BENEFIT } from '../config.js';
import { clamp } from './numbers.js';

// Anteil 0 ... 1 des Gehörten. levels: dB SPL je Band (null = kein Signal); thresholds: Hörschwelle je Band in dB SPL
export function audibility(levels, thresholds, changeDb = 0) {
    const total = BENEFIT.importance.reduce((a, b) => a + b, 0);
    return levels.reduce((sum, level, i) => {
        if (level === null) return sum;
        return sum + BENEFIT.importance[i] * clamp((level + changeDb - thresholds[i] + 15) / 30, 0, 1);
    }, 0) / total;
}

// rows: [{ pre, post }] in dB SPL. Liefert null ohne auswertbares Signal, sonst
//   without, with   Anteil des Gehörten ohne und mit Hörhilfe (0 ... 1)
//   savedDb         so viel leiser kann die Quelle stehen: So viel lauter müsste man sie ohne Hörhilfe drehen, um
//                   genauso viel zu hören (negativ = ohne Hörhilfe hört man mehr)
//   limited         auch BENEFIT.maxChangeDb lauter würde ohne Hörhilfe nicht reichen
export function computeBenefit(rows, thresholds) {
    const pre = rows.map(row => row.pre);
    const post = rows.map(row => row.post);
    if (pre.every(level => level === null) || post.every(level => level === null)) return null;
    const without = audibility(pre, thresholds);
    const withAid = audibility(post, thresholds);
    if (without < 0.005 && withAid < 0.005) return null; // so leise, dass man weder noch etwas hört

    let low = -BENEFIT.maxChangeDb;
    let high = BENEFIT.maxChangeDb;
    const target = Math.min(withAid, 0.999);
    const limited = audibility(pre, thresholds, high) < target;
    for (let i = 0; i < 30; i++) {
        const middle = (low + high) / 2;
        if (audibility(pre, thresholds, middle) < target) low = middle;
        else high = middle;
    }
    return { without, with: withAid, savedDb: limited ? BENEFIT.maxChangeDb : high, limited };
}
