// -------------------------------------
// Ablauf "Hörtest, selbst einstellen": Der Ton eines Bands pulsiert, die Person stellt seine Lautstärke
// so ein, dass sie ihn gerade noch hört. Kein DOM.
// -------------------------------------

import { SLIDER_TEST, TEST_BANDS } from '../config.js';
import { testRange } from '../logic/hearing-test.js';

// bands: Indizes in TEST_BANDS in der gewünschten Reihenfolge
// onBand({ band, number, level, min, max, touched, confirmed }): Anzeige auf dieses Band umstellen;
//   confirmed = Menge der Bänder, die schon eingestellt sind
export function createSliderTest({ api, bandOffsets, bands, onBand }) {
    const values = new Map(bands.map(band => {
        const { min, max } = testRange(bandOffsets[band]);
        return [band, { min, max, level: min, touched: false, notHeard: false }]; // unhörbar anfangen
    }));
    const confirmed = new Set();
    let current = bands[0];
    let running = true;
    let cancelled = false;
    let changed = false;  // Pegel oder Band geändert, seit der letzte Ton gesendet wurde
    let wake = null;

    const wait = ms => new Promise(resolve => {
        const finish = () => { clearTimeout(timer); wake = null; resolve(); };
        const timer = setTimeout(finish, ms);
        wake = finish;
    });

    function update() {
        changed = true;
        if (wake) wake();
    }
    function finish() {
        running = false;
        if (wake) wake();
    }

    function show(band) {
        current = band;
        onBand({ band, number: bands.indexOf(band) + 1, ...values.get(band), confirmed: new Set(confirmed) });
        update();
    }

    return {
        setLevel(level) {
            const value = values.get(current);
            value.level = Math.min(value.max, Math.max(value.min, level));
            value.touched = true;
            update();
        },

        // Einstellung übernehmen und zum nächsten offenen Band. notHeard: auch der lauteste Ton war nicht zu hören
        confirm(notHeard = false) {
            values.get(current).notHeard = notHeard;
            confirmed.add(current);
            const next = bands.find(band => !confirmed.has(band));
            if (next === undefined) finish();
            else show(next);
        },

        // Zu einem anderen Band springen, z. B. um es noch einmal zu ändern
        goTo(band) {
            if (values.has(band)) show(band);
        },

        cancel() {
            cancelled = true;
            finish();
        },

        // Liefert { thresholds: [{ level, notHeard } je eingestelltem Band], repeatDiff, falseClicks } oder null bei Abbruch
        async run() {
            try {
                show(current);
                await api.startSilence(5000);
                while (running) {
                    changed = false;
                    await api.startTestSignal({
                        type: 'band', freq: TEST_BANDS[current].freq, level: values.get(current).level,
                        durationMs: SLIDER_TEST.toneMs, hold: true
                    });
                    // Beim Verstellen sofort mit dem neuen Pegel weiter, sonst Pause bis zum nächsten Puls
                    if (running && !changed) await wait(SLIDER_TEST.toneMs + SLIDER_TEST.pauseMs);
                }
                if (cancelled) return null;
                const thresholds = [];
                values.forEach(({ level, notHeard }, band) => { thresholds[band] = { level, notHeard }; });
                return { thresholds, repeatDiff: 0, falseClicks: 0 };
            } finally {
                await api.stopTestSignal().catch(() => {});
            }
        }
    };
}
