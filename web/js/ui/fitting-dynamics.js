// -------------------------------------
// Darstellung: Schritte "Laut" (Obergrenze -> Kompressor) und "Stille" (Grundrauschen -> Expander)
// der Ansicht "Kalibrierung & Hörtest", jeweils mit Live-Diagramm der Pegel aus dem DSP
// -------------------------------------

import { FITTING, HISS_TEST, RTA_BAND_COUNT } from '../config.js';
import { $ } from './dom.js';
import { createSliderTest } from '../services/slider-test.js';
import { dbToRaw } from '../logic/level-fit.js';
import { averageBands, combineChannels, combineRaw } from '../logic/rta.js';
import { loudRange, sumBandsDb } from '../logic/fitting.js';
import { createLiveLevels } from './charts/live-levels.js';
import { createSliderPanel } from './slider-panel.js';

const LOUD_BANDS = FITTING.compBands.map(band => band.testBand);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// getRoom(), getThresholds(): Messwerte der früheren Schritte; watchMeter(handler): Messwerte abonnieren -> Stopp-Funktion
// onLoud([{ level, atMax } je Kompressor-Band] | null), onHiss({ bands } | null): null = übersprungen
export function initDynamicsSteps({ api, store, onClick, runTest, watchMeter, getRoom, getThresholds, onLoud, onHiss }) {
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
    const panel = createSliderPanel({
        container: $('fitLoudPanel'), bands: LOUD_BANDS,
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
        const { bandOffsets } = getRoom();
        const thresholds = getThresholds();
        const test = createSliderTest({
            api, bands: LOUD_BANDS, getRange: band => loudRange(thresholds[band].level, bandOffsets[band]),
            onBand: state => panel.showBand(state, LOUD_BANDS.length)
        });
        panel.connect(test);
        loudChart.restart();
        // Nur der Ausgang: Am Eingang liegt während der Töne nichts Interessantes an
        stopWatching = watchMeter(({ raw: { Rta } }) => loudChart.update([], combineRaw(Rta.postL, Rta.postR)));
        let result;
        try {
            result = await runTest(test, setLoudRunning);
        } finally {
            panel.connect(null);
            stop();
        }
        if (result) await onLoud(LOUD_BANDS.map(band => ({ level: result.thresholds[band].level, atMax: result.thresholds[band].notHeard })));
    });
    onClick('fitLoudSkip', () => onLoud(null));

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
        if (!store.get().rtaScale) throw new Error('Die Pegel des DSP sind noch nicht abgeglichen. Bitte zuerst den Schritt „Messen“ wiederholen.');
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
        hiss = { bands, scaled: true };
        hissChart.setMarks(FITTING.compBands.reduce((marks, { bands: indexes }) => {
            const limit = sumBandsDb(indexes.map(i => bands[i])) + FITTING.expAboveHissDb;
            indexes.forEach(i => { marks[i] = limit > HISS_TEST.drawFromDb ? dbToRaw(limit, store.get().rtaScale) : null; });
            return marks;
        }, Array(RTA_BAND_COUNT).fill(null)));
        hissText.textContent = 'Gemessen. Die gestrichelten Linien liegen knapp über dem Rauschen: Was darunter liegt, darf leiser werden.';
        $('fitHissStart').textContent = 'Noch einmal messen';
        $('fitHissNext').hidden = false;
    });
    onClick('fitHissNext', () => onHiss(hiss));
    onClick('fitHissSkip', () => onHiss(null));

    return {
        showLoud,
        showHiss,
        stop // beim Verlassen des Schritts: keine Messwerte mehr abfragen
    };
}
