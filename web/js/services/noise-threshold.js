// -------------------------------------
// Ablauf "Leiseste Lautstärke": rosa Rauschen aus dem DSP wird lauter, bis es gerade hörbar ist. Kein DOM.
// Aus diesem Pegel ergibt sich der PreGain (logic/fitting.js: computePreGain).
// -------------------------------------

import { NOISE_TEST } from '../config.js';
import { combineRuns, needsAnotherRun } from '../logic/noise-threshold.js';

// onRun(Nummer, gesamt): vor jedem Durchgang
export function createNoiseTest({ api, onRun }) {
    let cancelled = false;
    let wake = null;
    let playing = false;
    let pressed = false;

    const wait = ms => new Promise(resolve => {
        const finish = () => { clearTimeout(timer); wake = null; resolve(); };
        const timer = setTimeout(finish, ms);
        wake = finish;
    });

    // Ein Durchgang: Pegel, bei dem geklickt wurde, oder null (auch das lauteste Rauschen nicht gehört)
    async function runOnce(startDb) {
        await api.startSilence(NOISE_TEST.pauseMaxMs + 3000);
        await wait(NOISE_TEST.pauseMinMs + Math.random() * (NOISE_TEST.pauseMaxMs - NOISE_TEST.pauseMinMs));
        pressed = false;
        playing = true;
        try {
            for (let level = startDb; level <= NOISE_TEST.maxDb; level += NOISE_TEST.stepDb) {
                if (cancelled) return null;
                await api.startTestSignal({ type: 'noise', level, durationMs: NOISE_TEST.stepMs + 3000, hold: true });
                if (!pressed) await wait(NOISE_TEST.stepMs);
                if (pressed) return level;
            }
            return null;
        } finally {
            playing = false;
        }
    }

    return {
        // Klick auf "Ich höre es"; ein Klick in der Pause zählt nicht
        press() {
            if (!playing) return;
            pressed = true;
            if (wake) wake();
        },

        cancel() {
            cancelled = true;
            if (wake) wake();
        },

        // Liefert { level, notHeard } oder null bei Abbruch
        async run() {
            const levels = [];
            try {
                do {
                    onRun(levels.length + 1, Math.max(NOISE_TEST.runs, levels.length + 1));
                    // Ab dem zweiten Durchgang kürzer, aber jedes Mal etwas anders starten
                    const start = levels.length === 0 ? NOISE_TEST.startDb
                        : Math.max(NOISE_TEST.startDb, levels[0] - NOISE_TEST.restartBelowDb - Math.round(Math.random() * 8));
                    const level = await runOnce(start);
                    if (cancelled) return null;
                    if (level === null) return { level: NOISE_TEST.maxDb, notHeard: true };
                    levels.push(level);
                } while (needsAnotherRun(levels));
                return { level: combineRuns(levels), notHeard: false };
            } finally {
                await api.stopTestSignal().catch(() => {});
            }
        }
    };
}
