// -------------------------------------
// Ablauf "Hörtest": spielt die Töne, wertet die Klicks aus und findet je Band die Hörschwelle. Kein DOM.
// -------------------------------------

import { HEARING_TEST, TEST_BANDS } from '../config.js';
import { createThresholdSearch, randomPauseMs, testRange } from '../logic/hearing-test.js';

const DOUBLE_CLICK_MS = 600; // ein zweiter Klick so kurz danach gehört noch zum selben Ton

// order: Bänder (Indizes in TEST_BANDS); kommt eins doppelt vor, dient es als Kontrolle
export function createThresholdTest({ api, bandOffsets, order, onProgress }) {
    let cancelled = false;
    let wake = null;        // beendet die laufende Wartezeit vorzeitig
    let toneStart = null;   // Zeitpunkt des Tons, solange eine Antwort zählt
    let heard = false;
    let lastHeardAt = -Infinity;
    let falseClicks = 0;

    const wait = ms => new Promise(resolve => {
        const finish = () => { clearTimeout(timer); wake = null; resolve(); };
        const timer = setTimeout(finish, ms);
        wake = finish;
    });

    async function playTone(freq, level) {
        await wait(randomPauseMs());
        if (cancelled) return false;
        heard = false;
        await api.startTestSignal({ type: 'band', freq, level, durationMs: HEARING_TEST.toneMs, hold: true });
        if (cancelled) return false;
        toneStart = performance.now();
        await wait(HEARING_TEST.toneMs + HEARING_TEST.answerMs);
        toneStart = null;
        return heard;
    }

    return {
        // Klick auf "Ich höre etwas"
        press() {
            const now = performance.now();
            if (now - lastHeardAt < DOUBLE_CLICK_MS) return;
            if (toneStart === null || now - toneStart < HEARING_TEST.earlyMs) {
                falseClicks++;
                return;
            }
            heard = true;
            lastHeardAt = now;
            if (wake) wake();
        },

        cancel() {
            cancelled = true;
            if (wake) wake();
        },

        // Liefert { thresholds: [{ level, notHeard } je getestetem Band], repeatDiff, falseClicks } oder null bei Abbruch
        async run() {
            const thresholds = [];
            let repeatDiff = 0;
            try {
                await api.startSilence(10000); // Musik schon vor dem ersten Ton stumm
                for (const [n, band] of order.entries()) {
                    onProgress(n / order.length);
                    const search = createThresholdSearch(testRange(bandOffsets[band]));
                    while (!search.result()) {
                        const answer = await playTone(TEST_BANDS[band].freq, search.level());
                        if (cancelled) return null;
                        search.answer(answer);
                    }
                    const result = search.result();
                    if (thresholds[band]) {
                        // Kontrolle: der leisere Wert gilt, am Anfang muss man sich erst einhören
                        repeatDiff = result.level - thresholds[band].level;
                        if (repeatDiff < 0) thresholds[band] = result;
                    } else {
                        thresholds[band] = result;
                    }
                }
                onProgress(1);
                return { thresholds, repeatDiff, falseClicks };
            } finally {
                await api.stopTestSignal().catch(() => {});
            }
        }
    };
}
