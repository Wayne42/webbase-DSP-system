// -------------------------------------
// Darstellung: Ansicht "Kalibrierung & Hörtest", ein Schritt nach dem anderen. Hier steht nur der Rahmen:
// Reihenfolge, Leiste oben, Knöpfe, Abbruch. Jeder Schritt hat eine eigene Datei:
//   1 Start: zurücksetzen und Verstärker einstellen   (hier)
//   2 Rauschen: leiseste Lautstärke -> PreGain        fitting-noise.js
//   3 Messen: Einmessen mit dem Mikrofon              fitting-measure.js
//   4 Hörtest -> EQ                                   fitting-hearing.js
//   5 Laut -> Kompressor, 6 Stille -> Expander        fitting-dynamics.js
//   7 Ergebnis: berechnen, senden, erklären           fitting-result.js
// Die Schritte 2 bis 6 speichern ihr Ergebnis einzeln (state/fitting-data.js) und lassen sich jederzeit wiederholen.
// -------------------------------------

import { $, setStatus } from './dom.js';
import { createFittingSender } from '../services/fitting-sender.js';
import { createFittingData } from '../state/fitting-data.js';
import { initDynamicsSteps } from './fitting-dynamics.js';
import { initHearingStep } from './fitting-hearing.js';
import { initMeasureStep } from './fitting-measure.js';
import { initNoiseStep } from './fitting-noise.js';
import { initResultStep } from './fitting-result.js';

const STEP_NUMBERS = { fitPrepare: 1, fitVolume: 1, fitNoise: 2, fitMeasure: 3, fitTest: 4, fitLoud: 5, fitHiss: 6, fitResult: 7 };
const MEASURE_STEPS = { fitNoise: 'noise', fitMeasure: 'room', fitTest: 'hearing', fitLoud: 'loud', fitHiss: 'hiss' }; // -> Feld in fitting-data.js
const MEASURE_ORDER = Object.keys(MEASURE_STEPS);

export function initFitting({ api, store, actions }) {
    const data = createFittingData();
    const sender = createFittingSender({ api, store, actions });
    const openSteps = new Set(MEASURE_ORDER.filter(step => !data[MEASURE_STEPS[step]])); // fehlen noch; beim Neubeginn alle
    let currentStep = 'fitPrepare';
    let running = null; // laufender Test: { run(), cancel() }

    const status = (text, type) => setStatus('fitStatus', text, type);
    const fail = err => {
        console.warn(err);
        status(err.message, 'error');
    };

    // --- Hilfen für alle Schritte ---

    // Knopf (id oder Element) während der Aktion sperren, Fehler unter der Karte zeigen
    function onClick(idOrElement, action) {
        const button = typeof idOrElement === 'string' ? $(idOrElement) : idOrElement;
        button.addEventListener('click', async () => {
            button.disabled = true;
            status('');
            try {
                if (!actions.isConnected()) throw new Error('Bitte zuerst mit dem DSP verbinden.');
                await action();
            } catch (err) {
                fail(err);
            } finally {
                button.disabled = false;
            }
        });
    }

    // Test laufen lassen; liefert das Ergebnis oder null bei Abbruch. setRunning(true/false): Anzeige umschalten
    async function runTest(test, setRunning = () => {}) {
        running = test;
        setRunning(true);
        renderProgress();
        try {
            return await test.run();
        } finally {
            running = null;
            setRunning(false);
            renderProgress();
        }
    }
    const cancelRunning = () => { if (running) running.cancel(); };

    // Schritt fertig: weiter zum nächsten, der noch fehlt; fehlt keiner, alles einstellen und das Ergebnis zeigen
    async function complete(step) {
        openSteps.delete(step);
        const next = MEASURE_ORDER.find(id => openSteps.has(id));
        open(next || 'fitResult');
        if (!next) {
            await result.apply();
            renderDiscard();
        }
    }

    const context = {
        api, store, actions, data, sender, onClick, runTest, status, fail, complete,
        isDone: step => !openSteps.has(step)
    };
    const dynamics = initDynamicsSteps(context);
    const result = initResultStep(context);
    const steps = {
        fitPrepare: { show: renderPrepare }, fitVolume: { show() {} },
        fitNoise: initNoiseStep(context), fitMeasure: initMeasureStep(context), fitTest: initHearingStep(context),
        fitLoud: { show: dynamics.showLoud }, fitHiss: { show: dynamics.showHiss }, fitResult: result
    };

    // --- Schritte wechseln ---
    function open(id) {
        dynamics.stop(); // keine Messwerte mehr abfragen, der neue Schritt schaltet sie bei Bedarf selbst ein
        result.stop();
        currentStep = id;
        Object.keys(steps).forEach(step => { $(step).hidden = step !== id; });
        renderProgress();
        renderDiscard();
        status('');
        steps[id].show();
    }

    // Darf man diesen Schritt jetzt öffnen? Der Hörtest braucht die Messung, das Ergebnis braucht alles.
    function isReachable(id) {
        if (id === 'fitPrepare') return true;
        if (!actions.isConnected()) return false;
        if (id === 'fitResult') return openSteps.size === 0;
        const before = MEASURE_ORDER.slice(0, MEASURE_ORDER.indexOf(id));
        return before.every(step => !openSteps.has(step)) && (openSteps.size < MEASURE_ORDER.length || currentStep !== 'fitPrepare');
    }

    // Leiste oben: zeigt, was erledigt ist, und öffnet einzelne Schritte zum Wiederholen
    const progressButtons = [...document.querySelectorAll('#fitProgress [data-step]')];
    function renderProgress() {
        progressButtons.forEach(button => {
            const { step } = button.dataset;
            const active = STEP_NUMBERS[step] === STEP_NUMBERS[currentStep];
            button.classList.toggle('active', active);
            button.classList.toggle('done', step in MEASURE_STEPS ? !openSteps.has(step) : step === 'fitPrepare' && openSteps.size < MEASURE_ORDER.length);
            button.disabled = !!running || !isReachable(step);
            if (active) button.setAttribute('aria-current', 'step');
            else button.removeAttribute('aria-current');
        });
    }
    document.querySelectorAll('#viewFitting [data-step]').forEach(button => button.addEventListener('click', () => open(button.dataset.step)));

    function renderDiscard() {
        $('fitDiscard').hidden = !sender.hasBackup() || !['fitPrepare', 'fitResult'].includes(currentStep);
    }

    // --- 1 Start ---
    function renderPrepare() {
        const { connection } = store.get();
        const connected = connection.state === 'ok';
        const nothingDone = openSteps.size === MEASURE_ORDER.length;
        $('fitConnect').hidden = connected;
        $('fitConnect').disabled = connection.state === 'pending' || !connection.clickable;
        $('fitConnect').textContent = connection.state === 'pending' ? 'Verbinde …' : 'Mit dem DSP verbinden';
        $('fitStartArea').hidden = !connected;
        $('fitStart').textContent = nothingDone ? 'Los geht’s' : 'Ganz neu beginnen';
        $('fitContinue').hidden = !connected || openSteps.size === 0 || nothingDone;
        $('fitSingleSteps').hidden = !connected || openSteps.size > 0;
        renderProgress();
    }
    $('fitConnect').addEventListener('click', () => actions.connect());
    onClick('fitStart', async () => {
        await sender.start();
        MEASURE_ORDER.forEach(step => openSteps.add(step));
        open('fitVolume');
    });
    $('fitContinue').addEventListener('click', () => open(MEASURE_ORDER.find(step => openSteps.has(step))));
    $('fitVolumeOk').addEventListener('click', () => open('fitNoise'));

    [$('fitNoiseCancel'), $('fitTestCancel'), $('fitLoudCancel')].forEach(button => button.addEventListener('click', cancelRunning));

    // --- Abschluss: behalten oder die vorherigen Einstellungen zurückholen ---
    onClick('fitKeep', async () => {
        await sender.setBypassed(false);
        sender.clearBackup();
        open('fitPrepare');
        status('✓ Fertig. Die Einstellungen bleiben auch nach dem Ausschalten erhalten.', 'ok');
    });
    onClick('fitDiscard', async () => {
        const louder = sender.louderAfterRestoreDb();
        const warning = louder > 0 ? ` Die Musik wird dann etwa ${louder} dB lauter, bitte vorher den Verstärker leiser stellen.` : '';
        if (!confirm(`Die Einstellungen von vor dem Hörtest wiederherstellen?${warning}`)) return;
        await sender.restore();
        open('fitPrepare');
        status('✓ Die vorherigen Einstellungen sind wieder aktiv.', 'ok');
    });

    // Debug: laufenden Test abbrechen und alles, was der ADAU für die Kalibrierung benutzt, in den Ruhezustand bringen
    onClick('fitResetSignals', async () => {
        cancelRunning();
        const text = await sender.resetTestSignal();
        if (currentStep in MEASURE_STEPS) open(currentStep); // Anzeige des abgebrochenen Schritts zurücksetzen
        status('✓ ' + text, 'ok');
    });

    // --- Abbruch: Verbindung weg oder Ansicht verlassen ---
    store.subscribe(({ connection }) => {
        if (connection.state === 'ok' || currentStep === 'fitPrepare') {
            renderPrepare();
            return;
        }
        cancelRunning();
        open('fitPrepare');
        status('Die Verbindung zum DSP wurde getrennt. Bitte neu verbinden.', 'error');
    }, ['connection']);
    store.subscribe(({ view }) => {
        if (view === 'viewFitting' || currentStep === 'fitPrepare') return;
        cancelRunning();
        open('fitPrepare');
        sender.setBypassed(false).catch(fail); // "Ohne Anpassung" nicht versehentlich anlassen
    }, ['view']);

    open('fitPrepare');
}
