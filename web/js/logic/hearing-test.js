// -------------------------------------
// Hörtest: Suche der Hörschwelle in festen Stufen (wie in der Audiometrie üblich)
//   gehört -> 10 dB leiser, nicht gehört -> 5 dB lauter.
//   Hörschwelle = leisester Pegel, der beim Lauterwerden zweimal gehört wurde.
// -------------------------------------

import { HEARING_TEST } from '../config.js';
import { clamp } from './numbers.js';

const MAX_TONES = 30; // Notbremse bei sehr widersprüchlichen Antworten

// Pegelbereich für ein Band (dBFS). bandOffset: dB SPL am Hörplatz = Pegel + bandOffset
export function testRange(bandOffset) {
    const max = Math.min(HEARING_TEST.levelMaxDb, Math.floor(HEARING_TEST.maxSpl - bandOffset));
    const start = clamp(Math.round(HEARING_TEST.startSpl - bandOffset), HEARING_TEST.levelMinDb, max);
    return { min: HEARING_TEST.levelMinDb, max, start };
}

// level(): nächster Pegel; answer(gehört); result(): null, solange der Test läuft,
// sonst { level, notHeard } (notHeard = auch der lauteste Ton wurde nicht gehört)
export function createThresholdSearch({ min, max, start }) {
    let level = start;
    let searching = false; // false: noch lauter werden, bis der erste Ton gehört wird
    let cameFromBelow = false;
    let missedAtMax = 0;
    let tones = 0;
    let result = null;
    const heardRising = new Map(); // Pegel -> wie oft beim Lauterwerden gehört
    let lowestHeard = null;

    return {
        level: () => level,
        result: () => result,
        answer(heard) {
            if (result) return;
            tones++;
            if (heard) {
                lowestHeard = lowestHeard === null ? level : Math.min(lowestHeard, level);
                if (searching && (cameFromBelow || level === min)) {
                    const count = (heardRising.get(level) || 0) + 1;
                    heardRising.set(level, count);
                    if (count >= 2) { result = { level, notHeard: false }; return; }
                }
                searching = true;
                cameFromBelow = false;
                level = Math.max(min, level - HEARING_TEST.stepDownDb);
            } else {
                if (level === max && ++missedAtMax >= 2) { result = { level: max, notHeard: true }; return; }
                cameFromBelow = true;
                level = Math.min(max, level + (searching ? HEARING_TEST.stepUpDb : HEARING_TEST.stepDownDb));
            }
            if (tones >= MAX_TONES) {
                result = lowestHeard === null ? { level: max, notHeard: true } : { level: lowestHeard, notHeard: false };
            }
        }
    };
}

export const randomPauseMs = () => HEARING_TEST.pauseMinMs + Math.random() * (HEARING_TEST.pauseMaxMs - HEARING_TEST.pauseMinMs);

// Wie verlässlich war der Test? repeatDiff: Unterschied zwischen erster und zweiter Messung bei 1 kHz (dB)
export const isUnsure = ({ repeatDiff, falseClicks }) =>
    Math.abs(repeatDiff) > HEARING_TEST.maxRepeatDiffDb || falseClicks > HEARING_TEST.maxFalseClicks;
