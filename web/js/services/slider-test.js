// -------------------------------------
// Ablauf "selbst einstellen": Ein Ton aus dem DSP pulsiert, die Person stellt seine Lautstärke per Regler ein.
// Benutzt für das Rauschen und den Hörtest ("gerade noch hörbar") und für "laut, aber noch angenehm". Kein DOM.
// Der Ton pulsiert, weil man einen leisen Dauerton nach kurzer Zeit nicht mehr wahrnimmt.
// -------------------------------------

import { SLIDER_TEST } from '../config.js';
import { createWaiter, sleep } from './wait.js';

// tones: [{ signal: { type, freq }, min, max, start }] in der gewünschten Reihenfolge, Pegel in dBFS
// onTone({ index, level, min, max, touched, confirmed }): Anzeige auf diesen Ton umstellen; confirmed = Menge der fertigen Töne
export function createSliderTest({ api, tones, onTone }) {
    const values = tones.map(({ min, max, start }) => ({ min, max, level: start, touched: false, notHeard: false }));
    const confirmed = new Set();
    const { wait, wake } = createWaiter();
    let current = 0;
    let running = true;
    let cancelled = false;
    let changed = false; // Pegel oder Ton geändert, seit der letzte Puls gesendet wurde
    let played = 0;      // Pegel des letzten Pulses

    function update() {
        changed = true;
        wake();
    }
    function finish() {
        running = false;
        wake();
    }
    function show(index) {
        current = index;
        played = values[index].level;
        onTone({ index, ...values[index], confirmed });
        update();
    }

    return {
        setLevel(level) {
            const value = values[current];
            value.level = Math.min(value.max, Math.max(value.min, level));
            value.touched = true;
            update();
        },

        // Einstellung übernehmen und zum nächsten offenen Ton. notHeard: Regler am Anschlag, aber noch nicht am Ziel
        confirm(notHeard = false) {
            values[current].notHeard = notHeard;
            confirmed.add(current);
            const next = values.findIndex((_, index) => !confirmed.has(index));
            if (next < 0) finish();
            else show(next);
        },

        goTo: show, // zu einem anderen Ton springen, z. B. um ihn noch einmal zu ändern

        cancel() {
            cancelled = true;
            finish();
        },

        // Liefert [{ level, notHeard }] je Ton oder null bei Abbruch
        async run() {
            try {
                show(current);
                await api.startSilence(5000); // Musik schon vor dem ersten Ton stumm
                while (running) {
                    changed = false;
                    // Leiser geht sofort, lauter nur in kleinen Schritten: Ein Ruck am Regler soll niemanden erschrecken
                    const { level } = values[current];
                    played = Math.min(level, played + SLIDER_TEST.riseStepDb);
                    await api.startTestSignal({ ...tones[current].signal, level: played, durationMs: SLIDER_TEST.toneMs, hold: true });
                    if (played < level) await sleep(SLIDER_TEST.riseStepMs);
                    else if (running && !changed) await wait(SLIDER_TEST.toneMs + SLIDER_TEST.pauseMs);
                }
                return cancelled ? null : values.map(({ level, notHeard }) => ({ level, notHeard }));
            } finally {
                await api.stopTestSignal().catch(() => {});
            }
        }
    };
}
