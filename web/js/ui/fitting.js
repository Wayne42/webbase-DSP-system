// -------------------------------------
// Darstellung: Ansicht "Kalibrierung & Hörtest", ein Schritt nach dem anderen
//   1 Zurücksetzen und Verstärker einstellen -> 2 leiseste Lautstärke (PreGain) -> 3 Einmessen -> 4 Hörtest (EQ)
//   -> 5 Obergrenze (Kompressor) -> 6 Grundrauschen (Expander) -> 7 Ergebnis
// Die Schritte 2 bis 6 speichern ihr Ergebnis einzeln und lassen sich jederzeit einzeln wiederholen.
// Hörtest: ui/fitting-hearing.js; Obergrenze und Grundrauschen: ui/fitting-dynamics.js; Abläufe: services/noise-threshold.js, services/room-measurement.js; Rechenregeln: logic/fitting.js
// -------------------------------------

import { CALIBRATION, FILTER_COUNT, FILTER_TYPE, FITTING, TEST_BANDS } from '../config.js';
import { $, setStatus } from './dom.js';
import { createMicrophone } from '../services/audio.js';
import { measureRoom } from '../services/room-measurement.js';
import { createNoiseTest } from '../services/noise-threshold.js';
import { isUnsure } from '../logic/hearing-test.js';
import { computeDynamics, computeEq, computeHearing, computePreGain } from '../logic/fitting.js';
import { designFilters } from '../logic/eq-design.js';
import { formatCompact, formatDbChange, formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createBoostChart } from './charts/boost-chart.js';
import { renderCalibrationTable } from './calibration-table.js';
import { explainFitting } from './fitting-explanation.js';
import { initDynamicsSteps } from './fitting-dynamics.js';
import { initHearingStep } from './fitting-hearing.js';
import { createLiveLevels } from './charts/live-levels.js';
import { combineRaw } from '../logic/rta.js';

const STEP_NUMBERS = { fitPrepare: 1, fitVolume: 1, fitNoise: 2, fitMeasure: 3, fitTest: 4, fitLoud: 5, fitHiss: 6, fitResult: 7 };
const MEASURE_STEPS = ['fitNoise', 'fitMeasure', 'fitTest', 'fitLoud', 'fitHiss']; // Reihenfolge
const RAMP_STEP_DB = 2; // PreGain in Schritten hochfahren, damit die Musik nicht plötzlich laut wird
const RAMP_STEP_MS = 150;
const BYPASS_ALL = { pre: true, eq: true, comp: true, exp: true, limiter: false };
const BYPASS_NONE = { pre: false, eq: false, comp: false, exp: false, limiter: false };

export function initFitting({ api, store, actions }) {
    const mic = createMicrophone(TEST_BANDS.map(band => band.freq));
    const micOffset = Number(preferences.get(PREF_KEYS.micOffset, CALIBRATION.micOffsetDefaultDb)) || CALIBRATION.micOffsetDefaultDb;

    let room = preferences.get(PREF_KEYS.fittingRoom, null);             // { offset, bandOffsets, ambientSpl }
    let hearingResult = preferences.get(PREF_KEYS.fittingHearing, null); // { thresholds, repeatDiff, falseClicks }
    let noise = preferences.get(PREF_KEYS.fittingNoise, null) || (hearingResult && hearingResult.noise) || null; // { level, notHeard }
    let loud = preferences.get(PREF_KEYS.fittingLoud, null);             // { bands: [{ level, atMax }] } oder { skipped: true }
    let hiss = preferences.get(PREF_KEYS.fittingHiss, null);             // { bands: [dBFS], scaled: true } oder { skipped: true }
    if (hiss && hiss.bands && !hiss.scaled) hiss = null;                 // vor dem Pegel-Abgleich gemessen, Werte falsch
    // Schritte, die noch fehlen; beim Neubeginn alle
    const saved = { fitNoise: noise, fitMeasure: room, fitTest: hearingResult, fitLoud: loud, fitHiss: hiss };
    const openSteps = new Set(MEASURE_STEPS.filter(step => !saved[step]));
    let strength = preferences.get(PREF_KEYS.fittingStrength, 'medium');
    if (!FITTING.strengths[strength]) strength = 'medium';
    let currentStep = 'fitPrepare';
    let fitting = null;              // { hearing, eq, dynamics, preGain, noise }
    let test = null;                 // laufender Test mit press() und cancel() (leiseste Lautstärke oder Hörtest)
    let cancelMeasure = null;        // gesetzt, solange eingemessen wird
    let sending = Promise.resolve(); // Befehlsfolgen nacheinander schicken, nie ineinander

    const getBackup = () => preferences.get(PREF_KEYS.fittingBackup, null);
    const status = (text, type) => setStatus('fitStatus', text, type);
    const fail = err => {
        console.warn(err);
        status(err.message, 'error');
    };

    // --- Schritte ---
    function showStep(id) {
        dynamicsSteps.stop(); // keine Messwerte mehr abfragen, der neue Schritt schaltet sie bei Bedarf selbst ein
        stopResultLive();
        currentStep = id;
        Object.keys(STEP_NUMBERS).forEach(step => { $(step).hidden = step !== id; });
        renderProgress();
        $('fitDiscard').hidden = !getBackup() || !['fitPrepare', 'fitResult'].includes(id);
        if (id === 'fitPrepare') renderPrepare();
        status('');
    }

    // Darf man diesen Schritt jetzt öffnen? Der Hörtest braucht die Messung, das Ergebnis braucht alles.
    function isReachable(id) {
        if (id === 'fitPrepare') return true;
        if (!actions.isConnected()) return false;
        if (id === 'fitResult') return openSteps.size === 0;
        const index = MEASURE_STEPS.indexOf(id);
        return MEASURE_STEPS.slice(0, index).every(step => !openSteps.has(step)) && (openSteps.size < MEASURE_STEPS.length || currentStep !== 'fitPrepare');
    }

    // Leiste oben: zeigt, was erledigt ist, und öffnet einzelne Schritte zum Wiederholen
    const progressButtons = [...document.querySelectorAll('#fitProgress [data-step]')];
    function renderProgress() {
        const busy = !!test || !!cancelMeasure;
        progressButtons.forEach(button => {
            const { step } = button.dataset;
            const active = STEP_NUMBERS[step] === STEP_NUMBERS[currentStep];
            button.classList.toggle('active', active);
            button.classList.toggle('done', MEASURE_STEPS.includes(step) ? !openSteps.has(step) : step === 'fitPrepare' && openSteps.size < MEASURE_STEPS.length);
            button.disabled = busy || !isReachable(step);
            if (active) button.setAttribute('aria-current', 'step');
            else button.removeAttribute('aria-current');
        });
    }

    const openers = { fitPrepare: () => showStep('fitPrepare'), fitNoise: showNoise, fitMeasure: showMeasure, fitTest: showTest, fitLoud: showLoud, fitHiss: showHiss, fitResult: showResult };
    document.querySelectorAll('#viewFitting [data-step]').forEach(button => button.addEventListener('click', () => openers[button.dataset.step]()));

    // Schritt fertig: weiter zum nächsten, der noch fehlt; fehlt keiner, alles einstellen und das Ergebnis zeigen
    function completeStep(step) {
        openSteps.delete(step);
        const next = MEASURE_STEPS.find(id => openSteps.has(id));
        if (next) {
            openers[next]();
            return null;
        }
        showResult();
        return applyFitting();
    }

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

    // Mehrere Befehle am Stück senden; eine neue Folge wartet, bis die vorige fertig ist
    function enqueue(job) {
        sending = sending.catch(() => {}).then(job);
        return sending;
    }

    async function setBypass(bypass) {
        await api.setDiagBypass(bypass);
        store.set({ diagBypass: bypass });
    }

    // --- 1 Vorbereiten ---
    function renderPrepare() {
        const { connection } = store.get();
        const connected = connection.state === 'ok';
        $('fitConnect').hidden = connected;
        $('fitConnect').disabled = connection.state === 'pending' || !connection.clickable;
        $('fitConnect').textContent = connection.state === 'pending' ? 'Verbinde …' : 'Mit dem DSP verbinden';
        $('fitStartArea').hidden = !connected;
        $('fitStart').textContent = openSteps.size === MEASURE_STEPS.length ? 'Los geht’s' : 'Ganz neu beginnen';
        $('fitContinue').hidden = !connected || openSteps.size === 0 || openSteps.size === MEASURE_STEPS.length;
        $('fitSingleSteps').hidden = !connected || openSteps.size > 0;
        renderProgress();
    }
    $('fitConnect').addEventListener('click', () => actions.connect());

    // Bisherige Einstellungen merken, bis sie behalten oder verworfen werden
    function saveBackup() {
        const { settings } = store.get();
        if (!settings) throw new Error('Die Einstellungen sind noch nicht geladen. Bitte gleich noch einmal versuchen.');
        if (getBackup()) return;
        preferences.set(PREF_KEYS.fittingBackup, {
            preGain: settings.preGain, postGain: settings.postGain, filters: settings.filters,
            compressor: settings.compressor, limiter: settings.limiter
        });
    }

    // Ganz neu beginnen: alles zurücksetzen, damit der Verstärker ohne alte Einstellungen eingestellt wird.
    // Beim Wiederholen einzelner Schritte ist das nicht nötig, die Testtöne umgehen PreGain, EQ und Kompressor.
    async function prepareDsp() {
        saveBackup();
        await enqueue(async () => {
            await actions.resetAll();
            await api.setGain('post', FITTING.postGainDb); // Platz nach oben für PreGain und EQ
        });
    }
    onClick('fitStart', async () => {
        await prepareDsp();
        MEASURE_STEPS.forEach(step => openSteps.add(step));
        showStep('fitVolume');
    });
    $('fitContinue').addEventListener('click', () => openers[MEASURE_STEPS.find(step => openSteps.has(step))]());
    $('fitVolumeOk').addEventListener('click', () => showNoise());

    // Großen Knopf zeigen und den Test laufen lassen; liefert das Ergebnis oder null bei Abbruch
    async function runTest(newTest, setRunning) {
        test = newTest;
        setRunning(true);
        renderProgress();
        try {
            return await newTest.run();
        } finally {
            test = null;
            setRunning(false);
            renderProgress();
        }
    }

    // --- 2 Leiseste Lautstärke (PreGain) ---
    function setNoiseRunning(running) {
        $('fitNoiseIntro').hidden = running;
        $('fitNoiseStart').hidden = running;
        $('fitNoiseRun').hidden = !running;
        $('fitNoiseHeard').hidden = !running;
        $('fitNoiseCancel').hidden = !running;
    }
    function showNoise() {
        showStep('fitNoise');
        setNoiseRunning(false);
        $('fitNoiseDone').hidden = true;
        $('fitNoiseNext').hidden = true;
        $('fitNoiseStart').textContent = 'Rauschen starten';
    }
    onClick('fitNoiseStart', async () => {
        $('fitNoiseDone').hidden = true;
        $('fitNoiseNext').hidden = true;
        const result = await runTest(createNoiseTest({
            api, onRun: (n, total) => { $('fitNoiseRun').textContent = `Durchgang ${n} von ${total}`; }
        }), setNoiseRunning);
        if (!result) return;
        if (result.notHeard) throw new Error('Du hast das Rauschen nicht gehört. Bitte den Verstärker weiter aufdrehen und noch einmal starten.');
        noise = result;
        preferences.set(PREF_KEYS.fittingNoise, noise);
        const preGain = computePreGain(noise.level);
        $('fitNoiseIntro').hidden = true;
        $('fitNoiseDone').textContent = preGain > 0
            ? `Dein Mindest-Boost: +${formatCompact(preGain)} dB. Er wird am Ende als PreGain eingestellt.`
            : 'Du hörst auch leise Stellen gut genug. Es ist kein Mindest-Boost nötig.';
        $('fitNoiseDone').hidden = false;
        $('fitNoiseNext').hidden = false;
        $('fitNoiseStart').textContent = 'Noch einmal';
    });
    onClick('fitNoiseNext', () => completeStep('fitNoise'));

    // --- 3 Einmessen ---
    function setMeasureProgress(part, text) {
        $('fitMeasureBar').style.width = `${Math.round(part * 100)}%`;
        $('fitMeasureText').textContent = text;
    }
    function showMeasure() {
        showStep('fitMeasure');
        $('fitMeasureNext').hidden = true;
        const { table } = store.get().calibration;
        $('fitMeasureStart').textContent = 'Einmessen';
        renderCalibrationTable($('fitMeasureTable'), table); // letzte Messung, falls es eine gibt
        setMeasureProgress(0, table ? 'Unten steht die letzte Messung. Neu messen dauert etwa 45 Sekunden.' : 'Dauert etwa 45 Sekunden.');
    }
    onClick('fitMeasureStart', async () => {
        $('fitMeasureNext').hidden = true;
        let cancelled = false;
        cancelMeasure = () => { cancelled = true; };
        renderProgress();
        try {
            await mic.start();
            const result = await measureRoom({
                api, mic, micOffset, measureOutputLevel: actions.measureOutputLevel, watchMeter: actions.watchMeter,
                calibrateLevels: actions.calibrateLevels,
                onTable: table => renderCalibrationTable($('fitMeasureTable'), table),
                onProgress: setMeasureProgress, isCancelled: () => cancelled
            });
            if (!result || cancelled) return;
            const { warnings, table, ...values } = result;
            const calibration = { valid: true, offset: Math.round(values.offset * 10) / 10, table };
            await api.setCalibration(calibration);
            store.set({ calibration });
            room = values;
            preferences.set(PREF_KEYS.fittingRoom, room);
            setMeasureProgress(1, table ? 'Fertig. Die Tabelle ist auf dem ESP32 gespeichert und steht auch in der Diagnose.' : 'Fertig. Die Tabelle wird nicht gespeichert, weil die Umrechnung in dBFS fehlt.');
            status(warnings.join(' '), 'warn');
            $('fitMeasureNext').textContent = warnings.length ? 'Trotzdem weiter' : 'Weiter';
            $('fitMeasureStart').textContent = 'Noch einmal messen';
            $('fitMeasureNext').hidden = false;
        } catch (err) {
            if (cancelled) return;
            setMeasureProgress(0, 'Das hat nicht geklappt.');
            throw err;
        } finally {
            cancelMeasure = null;
            mic.stop();
            renderProgress();
        }
    });
    onClick('fitMeasureNext', () => completeStep('fitMeasure'));

    // --- 4 Hörtest ---
    const setPressed = (buttons, isActive) => buttons.forEach(button => {
        button.classList.toggle('active', isActive(button));
        button.setAttribute('aria-pressed', String(isActive(button)));
    });
    const hearingStep = initHearingStep({
        api, onClick, runTest, setPressed,
        getRoom: () => room,
        getThresholds: () => (openSteps.has('fitTest') ? null : hearingResult.thresholds),
        // Nur die getesteten Frequenzen ersetzen, der Rest bleibt
        onResult: ({ thresholds, repeatDiff, falseClicks }) => {
            const single = TEST_BANDS.some((_, i) => !thresholds[i]);
            hearingResult = {
                thresholds: TEST_BANDS.map((_, i) => thresholds[i] || hearingResult.thresholds[i]),
                repeatDiff: single ? hearingResult.repeatDiff : repeatDiff,
                falseClicks: single ? hearingResult.falseClicks : falseClicks
            };
            preferences.set(PREF_KEYS.fittingHearing, hearingResult);
            return completeStep('fitTest');
        }
    });
    function showTest() {
        showStep('fitTest');
        hearingStep.show();
    }
    const heardButtons = [$('fitNoiseHeard'), $('fitHeard')];
    const cancelButtons = [$('fitNoiseCancel'), $('fitTestCancel'), $('fitLoudCancel')];
    function press() {
        if (!test || !test.press) return;
        test.press();
        heardButtons.forEach(button => button.classList.add('is-pressed')); // gleiche Rückmeldung, egal ob gerade ein Ton lief
        setTimeout(() => heardButtons.forEach(button => button.classList.remove('is-pressed')), 150);
    }
    heardButtons.forEach(button => button.addEventListener('pointerdown', press));
    cancelButtons.forEach(button => button.addEventListener('click', () => { if (test) test.cancel(); }));
    document.addEventListener('keydown', event => {
        if (!test || !test.press || cancelButtons.includes(event.target) || (event.code !== 'Space' && event.code !== 'Enter')) return;
        event.preventDefault();
        if (!event.repeat) press();
    });

    // --- 5 Obergrenze (Kompressor) und 6 Grundrauschen (Expander) ---
    const dynamicsSteps = initDynamicsSteps({
        api, store, onClick, runTest, watchMeter: actions.watchMeter,
        getRoom: () => room,
        getThresholds: () => hearingResult.thresholds,
        onLoud: bands => {
            loud = bands ? { bands } : { skipped: true };
            preferences.set(PREF_KEYS.fittingLoud, loud);
            return completeStep('fitLoud');
        },
        onHiss: result => {
            hiss = result || { skipped: true };
            preferences.set(PREF_KEYS.fittingHiss, hiss);
            return completeStep('fitHiss');
        }
    });
    function showLoud() {
        showStep('fitLoud');
        dynamicsSteps.showLoud();
    }
    function showHiss() {
        showStep('fitHiss');
        dynamicsSteps.showHiss();
    }

    // --- 7 Ergebnis ---
    // Live-Diagramm vorher/nachher; abschaltbar, weil die laufende Abfrage ein leises Störgeräusch verursachen kann
    const resultLevels = createLiveLevels({ raw: true, container: $('fitLiveChart'), tooltip: $('fitTooltip'), card: $('fitCard') });
    store.subscribe(({ rtaFreqs }) => { if (rtaFreqs && rtaFreqs.preL) resultLevels.setFrequencies(rtaFreqs.preL); }, ['rtaFreqs']);
    let stopLive = null;
    function stopResultLive() {
        if (stopLive) stopLive();
        stopLive = null;
    }
    function showResultLive() {
        const on = preferences.get(PREF_KEYS.fittingLive, true) !== false;
        $('fitLiveArea').hidden = !on;
        $('fitLiveToggle').textContent = on ? 'Live-Diagramm ausblenden' : 'Live-Diagramm einblenden';
        stopResultLive();
        if (!on) return;
        resultLevels.restart();
        stopLive = actions.watchMeter(({ raw: { Rta } }) =>
            resultLevels.update(combineRaw(Rta.preL, Rta.preR), combineRaw(Rta.postL, Rta.postR)));
    }
    $('fitLiveToggle').addEventListener('click', () => {
        preferences.set(PREF_KEYS.fittingLive, preferences.get(PREF_KEYS.fittingLive, true) === false);
        showResultLive();
    });

    const chart = createBoostChart({
        container: $('fitChart'), tooltip: $('fitTooltip'), card: $('fitCard'),
        tooltipText: i => {
            const { thresholdSpl, loss, masked, notHeard } = fitting.hearing[i];
            return `<strong>${formatFreq(TEST_BANDS[i].freq)}: ${formatDbChange(fitting.eq[i].boost)}</strong>` +
                `Hörschwelle: ${notHeard ? 'über ' : ''}${Math.round(thresholdSpl)} dB<br>` +
                (masked ? 'vom Raumgeräusch verdeckt' : `Hörverlust: ${Math.round(loss)} dB`);
        }
    });
    const strengthButtons = [...document.querySelectorAll('[data-strength]')];
    const compareButtons = [...document.querySelectorAll('[data-compare]')];

    // Textbaustein aus einem <template> füllen: values = { data-role: Text }
    function fromTemplate(id, values) {
        const element = $(id).content.firstElementChild.cloneNode(true);
        Object.entries(values).forEach(([role, text]) => {
            const part = element.querySelector(`[data-role="${role}"]`);
            if (part) part.textContent = text;
        });
        return element;
    }

    function renderResult() {
        const hearing = computeHearing({ ...room, thresholds: hearingResult.thresholds });
        const preGain = computePreGain(noise.level);
        const eq = computeEq(hearing, strength, preGain);
        const dynamics = computeDynamics(hearing, eq, room, preGain, { loud: loud.bands || null, hiss: hiss.bands ? hiss : null });
        fitting = { hearing, eq, dynamics, preGain, noise };

        setPressed(strengthButtons, button => button.dataset.strength === strength);
        chart.update(eq.map(band => band.boost));
        $('fitUnsure').hidden = !isUnsure(hearingResult);
        $('fitExplanation').replaceChildren(...explainFitting(fitting).map(({ title, purpose, rows }) => {
            const block = fromTemplate('fitExplanationTemplate', { title, purpose });
            block.querySelector('[data-role="rows"]').append(...rows.map(row => {
                const item = fromTemplate('fitRowTemplate', row);
                item.classList.toggle('is-neutral', row.neutral);
                return item;
            }));
            return block;
        }));
    }
    function showCompare() {
        const { pre, eq, comp, exp } = store.get().diagBypass;
        const without = pre && eq && comp && exp;
        setPressed(compareButtons, button => (button.dataset.compare === 'without') === without);
    }
    function showResult() {
        showStep('fitResult');
        renderResult();
        showCompare();
        showResultLive();
    }

    let sentPreGain = null; // zuletzt gesendeter PreGain, null = unbekannt
    async function rampPreGain(target) {
        let gain = sentPreGain === null ? Number(store.get().settings.preGain) || 0 : sentPreGain;
        while (target - gain > RAMP_STEP_DB) {
            gain += RAMP_STEP_DB;
            await api.setGain('pre', gain);
            await new Promise(resolve => setTimeout(resolve, RAMP_STEP_MS));
        }
        await api.setGain('pre', target);
        sentPreGain = target;
    }

    function applyFitting() {
        const { eq, dynamics, preGain } = fitting;
        return enqueue(async () => {
            saveBackup();
            status('Wird eingestellt …', 'info');
            const filters = designFilters(TEST_BANDS, eq.map(band => band.boost));
            for (const [i, { freq, gain, q }] of filters.entries()) {
                await api.setFilter(i + 1, { freq, gain, q, type: FILTER_TYPE });
            }
            for (let n = filters.length + 1; n <= FILTER_COUNT; n++) await api.setFilterBypass(n, true);
            await api.setCompressor(dynamics);
            await api.setGain('post', FITTING.postGainDb);
            await setBypass(BYPASS_NONE);
            await rampPreGain(preGain);
            // Nur für die Anzeige in der Diagnose; eine ältere Firmware kennt den Befehl noch nicht
            await api.setHearing(fitting.hearing.map(band => band.thresholdSpl)).catch(err => console.warn(err));
            await actions.loadSettings(); // Anzeige im Equalizer und Stand für die nächste Sicherung
            $('fitDiscard').hidden = !getBackup() || !['fitPrepare', 'fitResult'].includes(currentStep);
            status('✓ Eingestellt und auf dem ESP32 gespeichert', 'ok');
        });
    }

    strengthButtons.forEach(button => button.addEventListener('click', () => {
        strength = button.dataset.strength;
        preferences.set(PREF_KEYS.fittingStrength, strength);
        renderResult();
        applyFitting().catch(fail);
    }));
    compareButtons.forEach(button => button.addEventListener('click', () => {
        enqueue(() => setBypass(button.dataset.compare === 'without' ? BYPASS_ALL : BYPASS_NONE)).catch(fail);
    }));
    store.subscribe(showCompare, ['diagBypass']);
    store.subscribe(() => { sentPreGain = null; }, ['settings']); // frisch geladen: der Wert steht in settings

    onClick('fitApply', () => applyFitting());
    onClick('fitKeep', async () => {
        await enqueue(() => setBypass(BYPASS_NONE));
        preferences.set(PREF_KEYS.fittingBackup, null);
        showStep('fitPrepare');
        status('✓ Fertig. Die Einstellungen bleiben auch nach dem Ausschalten erhalten.', 'ok');
    });
    onClick('fitDiscard', async () => {
        const backup = getBackup();
        if (!backup) return;
        const { settings } = store.get();
        const current = (sentPreGain === null ? Number(settings && settings.preGain) || 0 : sentPreGain) + FITTING.postGainDb;
        const louder = Math.round((backup.preGain || 0) + backup.postGain - current);
        const warning = louder > 0 ? ` Die Musik wird dann etwa ${louder} dB lauter, bitte vorher den Verstärker leiser stellen.` : '';
        if (!confirm(`Die Einstellungen von vor dem Hörtest wiederherstellen?${warning}`)) return;
        await enqueue(async () => {
            for (const [i, { configured, freq, gain, q, bypass }] of backup.filters.slice(0, FILTER_COUNT).entries()) {
                if (configured) await api.setFilter(i + 1, { freq, gain, q, type: FILTER_TYPE });
                if (!configured || bypass === 1) await api.setFilterBypass(i + 1, true);
            }
            await api.setCompressor(backup.compressor);
            if (backup.limiter) await api.setLimiter(backup.limiter);
            await api.setGain('pre', backup.preGain || 0);
            await api.setGain('post', backup.postGain);
            await setBypass(BYPASS_NONE);
            await actions.loadSettings();
        });
        preferences.set(PREF_KEYS.fittingBackup, null);
        showStep('fitPrepare');
        status('✓ Die vorherigen Einstellungen sind wieder aktiv.', 'ok');
    });

    // --- Abbruch: Ansicht verlassen oder Verbindung weg ---
    function cancelRunning() {
        if (test) test.cancel();
        if (cancelMeasure) cancelMeasure();
    }
    // Debug: laufenden Test abbrechen und alles, was der ADAU für die Kalibrierung benutzt, in den Ruhezustand bringen
    onClick('fitResetSignals', async () => {
        cancelRunning();
        const text = await enqueue(() => api.resetTestSignal());
        if (MEASURE_STEPS.includes(currentStep)) openers[currentStep](); // Anzeige des abgebrochenen Schritts zurücksetzen
        status('✓ ' + text, 'ok');
    });
    store.subscribe(({ connection }) => {
        if (connection.state === 'ok' || currentStep === 'fitPrepare') {
            renderPrepare();
            return;
        }
        cancelRunning();
        showStep('fitPrepare');
        status('Die Verbindung zum DSP wurde getrennt. Bitte neu verbinden.', 'error');
    }, ['connection']);
    store.subscribe(({ view }) => {
        if (view === 'viewFitting' || currentStep === 'fitPrepare') return;
        cancelRunning();
        showStep('fitPrepare');
        enqueue(() => setBypass(BYPASS_NONE)).catch(fail); // "Ohne Anpassung" nicht versehentlich anlassen
    }, ['view']);

    showStep('fitPrepare');
}
