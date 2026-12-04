// -------------------------------------
// Leiseste Lautstärke: mehrere Durchgänge zu einem Wert zusammenfassen
// -------------------------------------

import { NOISE_TEST } from '../config.js';

// Zwei Durchgänge; weichen sie stark voneinander ab, noch einer
export const needsAnotherRun = levels => levels.length < NOISE_TEST.runs ||
    (levels.length === NOISE_TEST.runs && Math.max(...levels) - Math.min(...levels) > NOISE_TEST.maxDiffDb);

// Mittel der beiden Durchgänge, die am besten zusammenpassen
export function combineRuns(levels) {
    const sorted = [...levels].sort((a, b) => a - b);
    let best = [sorted[0], sorted[sorted.length - 1]];
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] - sorted[i - 1] < best[1] - best[0]) best = [sorted[i - 1], sorted[i]];
    }
    return (best[0] + best[1]) / 2;
}
