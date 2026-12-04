// -------------------------------------
// Darstellung: Schritte "Laut" (Obergrenze -> Kompressor) und "Stille" (Grundrauschen -> Expander)
// der Ansicht "Kalibrierung & Hörtest", jeweils mit Live-Diagramm der Pegel aus dem DSP
// -------------------------------------

import { FITTING, HISS_TEST, RTA_BAND_COUNT, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { sleep } from '../services/wait.js';
import { dbToBandRaw } from '../logic/dsp-levels.js';
import { averageBands, combineChannels, combineRaw } from '../logic/rta.js';
import { loudRange, sumBandsDb } from '../logic/fitting.js';
import { formatFreq } from '../logic/numbers.js';
import { createLiveLevels } from './charts/live-levels.js';
import { createSliderPanel } from './slider-panel.js';

const LOUD_BANDS = FITTING.compBands.map(band => band.testBand);

// Gemeinsame Argumente aller Schritte: siehe ui/fitting.js
export function initDynamicsSteps({ api, store, actions, data, onClick, runTest, complete }) {
    const { watchMeter } = actions;
    const finish = (step, name, value) => {
        data.save(name, value || { skipped: true });
        return complete(step);
    };

    const createChart = id => createLiveLevels({ raw: true, container: $(id), tooltip: $('fitTooltip'), card: $('fitCard') });
    const loudChart = createChart('fitLoudChart');
    const hissChart = createChart('fitHissChart');
    store.subscribe(({ rtaFreqs }) => {
        if (rtaFreqs && rtaFreqs.preL) [loudChart, hissChart].forEach(chart => chart.setFrequencies(rtaFreqs.preL));
    }, ['rtaFreqs']);

    let stopWatching = null;
    let collected = null; // während der Rausch-Messung: Eingangspegel je Band
    function stop() {
        if (stopWatching) stopWatching();
        stopWatching = null;
        collected = null;
    }

    // --- Laut, aber noch angenehm ---
    const createTest = createSliderPanel({
        api, container: $('fitLoudPanel'),
        texts: {
            hint: 'Schieb den Regler langsam nach rechts, bis der Ton <strong>laut, aber noch angenehm</strong> ist. Nicht weiter.',
            ok: 'Laut, aber angenehm',
            atMax: 'Auch ganz rechts ist es noch angenehm'
        }
    });
    function setLoudRunning(running) {
        $('fitLoudIntro').hidden = running;
        $('fitLoudRun').hidden = !running;
        $('fitLoudCancel').hidden = !running;
    }
    function showLoud() {
        setLoudRunning(false);
        loudChart.clear();
    }
    onClick('fitLoudStart', async () => {
        const test = createTest(LOUD_BANDS.map(band => {
            const { freq } = TEST_BANDS[band];
            const range = loudRange(data.hearing.thresholds[band].level, data.room.bandOffsets[band]);
            return { label: formatFreq(freq), signal: { type: 'band', freq }, ...range };
        }));
        loudChart.restart();
        // Nur der Ausgang: Am Eingang liegt während der Töne nichts Interessantes an
        stopWatching = watchMeter(({ raw: { Rta } }) => loudChart.update([], combineRaw(Rta.postL, Rta.postR)));
        let result;
        try {
            result = await runTest(test, setLoudRunning);
        } finally {
            stop();
        }
        if (!result) return;
        const bands = result.map(({ level, notHeard }) => ({ level, atMax: notHeard }));
        await finish('fitLoud', 'loud', { bands });
    });
    onClick('fitLoudSkip', () => finish('fitLoud', 'loud', null));

    // --- Grundrauschen ---
    const hissText = $('fitHissText');
    let hiss = null;
    function showHiss() {
        $('fitHissNext').hidden = true;
        $('fitHissStart').textContent = 'Rauschen messen';
        hissText.textContent = 'Das Diagramm zeigt live, was am Eingang ankommt.';
        hissChart.setMarks(null);
        hissChart.restart();
        stop();
        stopWatching = watchMeter(({ Rta, raw }) => {
            if (collected) collected.push(combineChannels(Rta.preL, Rta.preR));
            hissChart.update(combineRaw(raw.Rta.preL, raw.Rta.preR), []);
        });
    }
    onClick('fitHissStart', async () => {
        $('fitHissNext').hidden = true;
        hissChart.setMarks(null);
        hissText.textContent = `Messung läuft, ${HISS_TEST.seconds} Sekunden …`;
        const samples = [];
        collected = samples;
        await sleep(HISS_TEST.seconds * 1000);
        if (collected !== samples) return; // Schritt inzwischen verlassen
        collected = null;
        if (samples.length < HISS_TEST.minSamples) {
            hissText.textContent = '';
            throw new Error('Der ESP32 hat zu wenige Messwerte geschickt. Bitte noch einmal versuchen.');
        }
        const bands = averageBands(samples);
        if (sumBandsDb(bands) > HISS_TEST.maxDb) {
            hissText.textContent = '';
            throw new Error('Am Eingang ist noch Musik oder ein anderes Signal. Bitte pausieren und noch einmal messen.');
        }
        hiss = { bands };
        hissChart.setMarks(FITTING.compBands.reduce((marks, { bands: indexes }) => {
            const limit = sumBandsDb(indexes.map(i => bands[i])) + FITTING.expAboveHissDb;
            indexes.forEach(i => { marks[i] = limit > HISS_TEST.drawFromDb ? dbToBandRaw(limit) : null; });
            return marks;
        }, Array(RTA_BAND_COUNT).fill(null)));
        hissText.textContent = 'Gemessen. Die gestrichelten Linien liegen knapp über dem Rauschen: Was darunter liegt, darf leiser werden.';
        $('fitHissStart').textContent = 'Noch einmal messen';
        $('fitHissNext').hidden = false;
    });
    onClick('fitHissNext', () => finish('fitHiss', 'hiss', hiss));
    onClick('fitHissSkip', () => finish('fitHiss', 'hiss', null));

    return {
        showLoud,
        showHiss,
        stop // beim Verlassen des Schritts: keine Messwerte mehr abfragen
    };
}
