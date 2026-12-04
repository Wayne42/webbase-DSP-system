// -------------------------------------
// Darstellung: Ansicht "Kalibrierung & Hörtest", ein Schritt nach dem anderen
//   1 Zurücksetzen und Verstärker einstellen -> 2 leiseste Lautstärke (PreGain) -> 3 Einmessen -> 4 Hörtest -> 5 Ergebnis
// Abläufe: services/noise-threshold.js, services/room-measurement.js, services/threshold-test.js; Rechenregeln: logic/fitting.js
// -------------------------------------

import { CALIBRATION, FILTER_COUNT, FILTER_TYPE, FITTING, TEST_BANDS } from '../config.js';
import { $, setStatus } from './dom.js';
import { createMicrophone } from '../services/audio.js';
import { measureRoom } from '../services/room-measurement.js';
import { createNoiseTest } from '../services/noise-threshold.js';
import { createThresholdTest } from '../services/threshold-test.js';
import { isUnsure } from '../logic/hearing-test.js';
import { computeDynamics, computeEq, computeHearing, computePreGain } from '../logic/fitting.js';
import { designFilters } from '../logic/eq-design.js';
import { formatCompact, formatDbChange, formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { createBoostChart } from './charts/boost-chart.js';
import { explainFitting } from './fitting-explanation.js';

const STEP_NUMBERS = { fitPrepare: 1, fitVolume: 1, fitNoise: 2, fitMeasure: 3, fitTest: 4, fitResult: 5 };
const RAMP_STEP_DB = 2; // PreGain in Schritten hochfahren, damit die Musik nicht plötzlich laut wird
const RAMP_STEP_MS = 150;
const BYPASS_ALL = { pre: true, eq: true, comp: true, exp: true, limiter: false };
const BYPASS_NONE = { pre: false, eq: false, comp: false, exp: false, limiter: false };

export function initFitting({ api, store, actions }) {
    const mic = createMicrophone(TEST_BANDS.map(band => band.freq));
    const micOffset = Number(preferences.get(PREF_KEYS.micOffset, CALIBRATION.micOffsetDefaultDb)) || CALIBRATION.micOffsetDefaultDb;

    let room = preferences.get(PREF_KEYS.fittingRoom, null);             // { offset, bandOffsets, ambientSpl }
    let hearingResult = preferences.get(PREF_KEYS.fittingHearing, null); // { room, noise, thresholds, repeatDiff, falseClicks }
    if (hearingResult && !hearingResult.noise) hearingResult = null;     // aus einer älteren Version, ohne PreGain
    let strength = preferences.get(PREF_KEYS.fittingStrength, 'medium');
    if (!FITTING.strengths[strength]) strength = 'medium';
    let currentStep = 'fitPrepare';
    let noise = null;                // leiseste Lautstärke: { level, notHeard }
    let skipMeasure = false;         // letzte Messung des Raums weiterverwenden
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
        currentStep = id;
        Object.keys(STEP_NUMBERS).forEach(step => { $(step).hidden = step !== id; });
        [...$('fitProgress').children].forEach((item, i) => {
            item.classList.toggle('active', i + 1 === STEP_NUMBERS[id]);
            item.classList.toggle('done', i + 1 < STEP_NUMBERS[id]);
        });
        $('fitDiscard').hidden = !getBackup() || !['fitPrepare', 'fitResult'].includes(id);
        if (id === 'fitPrepare') renderPrepare();
        status('');
    }

    // Knopf während der Aktion sperren, Fehler unter der Karte zeigen
    function onClick(id, action) {
        $(id).addEventListener('click', async () => {
            $(id).disabled = true;
            status('');
            try {
                if (!actions.isConnected()) throw new Error('Bitte zuerst mit dem DSP verbinden.');
                await action();
            } catch (err) {
                fail(err);
            } finally {
                $(id).disabled = false;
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
        $('fitStart').hidden = !connected;
        $('fitReuseRoom').hidden = !connected || !room;
        $('fitShowResult').hidden = !connected || !hearingResult;
    }
    $('fitConnect').addEventListener('click', () => actions.connect());

    // Bisherige Einstellungen merken (bis sie behalten oder verworfen werden), dann alles zurücksetzen
    async function prepareDsp() {
        const { settings } = store.get();
        if (!settings) throw new Error('Die Einstellungen sind noch nicht geladen. Bitte gleich noch einmal versuchen.');
        if (!getBackup()) {
            preferences.set(PREF_KEYS.fittingBackup, {
                preGain: settings.preGain, postGain: settings.postGain, filters: settings.filters,
                compressor: settings.compressor, limiter: settings.limiter
            });
        }
        await enqueue(async () => {
            await actions.resetAll();
            await api.setGain('post', FITTING.postGainDb); // Platz nach oben für PreGain und EQ
        });
    }
    onClick('fitStart', async () => { await prepareDsp(); skipMeasure = false; showStep('fitVolume'); });
    onClick('fitReuseRoom', async () => { await prepareDsp(); skipMeasure = true; showNoise(); });
    onClick('fitShowResult', async () => showResult());
    $('fitVolumeOk').addEventListener('click', () => showNoise());

    // Großen Knopf zeigen und den Test laufen lassen; liefert das Ergebnis oder null bei Abbruch
    async function runTest(newTest, setRunning) {
        test = newTest;
        setRunning(true);
        try {
            return await newTest.run();
        } finally {
            test = null;
            setRunning(false);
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
        const preGain = computePreGain(noise.level);
        $('fitNoiseIntro').hidden = true;
        $('fitNoiseDone').textContent = preGain > 0
            ? `Dein Mindest-Boost: +${formatCompact(preGain)} dB. Er wird am Ende als PreGain eingestellt.`
            : 'Du hörst auch leise Stellen gut genug. Es ist kein Mindest-Boost nötig.';
        $('fitNoiseDone').hidden = false;
        $('fitNoiseNext').hidden = false;
        $('fitNoiseStart').textContent = 'Noch einmal';
    });
    $('fitNoiseNext').addEventListener('click', () => (skipMeasure ? showTest() : showMeasure()));

    // --- 3 Einmessen ---
    function setMeasureProgress(part, text) {
        $('fitMeasureBar').style.width = `${Math.round(part * 100)}%`;
        $('fitMeasureText').textContent = text;
    }
    function showMeasure() {
        showStep('fitMeasure');
        $('fitMeasureNext').hidden = true;
        $('fitMeasureStart').textContent = 'Einmessen';
        setMeasureProgress(0, 'Dauert etwa 35 Sekunden.');
    }
    onClick('fitMeasureStart', async () => {
        $('fitMeasureNext').hidden = true;
        let cancelled = false;
        cancelMeasure = () => { cancelled = true; };
        try {
            await mic.start();
            const result = await measureRoom({
                api, mic, micOffset, measureOutputLevel: actions.measureOutputLevel,
                onProgress: setMeasureProgress, isCancelled: () => cancelled
            });
            if (!result || cancelled) return;
            const { warnings, ...values } = result;
            const offset = Math.round(values.offset * 10) / 10;
            await api.setCalibration(offset);
            store.set({ calibration: { valid: true, offset } });
            room = values;
            preferences.set(PREF_KEYS.fittingRoom, room);
            if (warnings.length === 0) {
                showTest();
                return;
            }
            status(warnings.join(' '), 'warn');
            $('fitMeasureStart').textContent = 'Noch einmal messen';
            $('fitMeasureNext').hidden = false;
        } catch (err) {
            if (cancelled) return;
            setMeasureProgress(0, 'Das hat nicht geklappt.');
            throw err;
        } finally {
            cancelMeasure = null;
            mic.stop();
        }
    });
    $('fitMeasureNext').addEventListener('click', () => showTest());

    // --- 4 Hörtest ---
    function setTestRunning(running) {
        $('fitTestIntro').hidden = running;
        $('fitTestStart').hidden = running;
        $('fitHeard').hidden = !running;
        $('fitTestCancel').hidden = !running;
        $('fitTestBar').style.width = '0%';
    }
    function showTest() {
        showStep('fitTest');
        setTestRunning(false);
    }
    onClick('fitTestStart', async () => {
        const measuredRoom = room;
        const result = await runTest(createThresholdTest({
            api, bandOffsets: measuredRoom.bandOffsets,
            onProgress: part => { $('fitTestBar').style.width = `${Math.round(part * 100)}%`; }
        }), setTestRunning);
        if (!result) return;
        hearingResult = { room: measuredRoom, noise, ...result };
        preferences.set(PREF_KEYS.fittingHearing, hearingResult);
        showResult();
        await applyFitting();
    });
    const heardButtons = [$('fitNoiseHeard'), $('fitHeard')];
    const cancelButtons = [$('fitNoiseCancel'), $('fitTestCancel')];
    function press() {
        if (!test) return;
        test.press();
        heardButtons.forEach(button => button.classList.add('is-pressed')); // gleiche Rückmeldung, egal ob gerade ein Ton lief
        setTimeout(() => heardButtons.forEach(button => button.classList.remove('is-pressed')), 150);
    }
    heardButtons.forEach(button => button.addEventListener('pointerdown', press));
    cancelButtons.forEach(button => button.addEventListener('click', () => { if (test) test.cancel(); }));
    document.addEventListener('keydown', event => {
        if (!test || cancelButtons.includes(event.target) || (event.code !== 'Space' && event.code !== 'Enter')) return;
        event.preventDefault();
        if (!event.repeat) press();
    });

    // --- 5 Ergebnis ---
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
    const setPressed = (buttons, isActive) => buttons.forEach(button => {
        button.classList.toggle('active', isActive(button));
        button.setAttribute('aria-pressed', String(isActive(button)));
    });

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
        const hearing = computeHearing({ ...hearingResult.room, thresholds: hearingResult.thresholds });
        const preGain = computePreGain(hearingResult.noise.level);
        const eq = computeEq(hearing, strength, preGain);
        const dynamics = computeDynamics(hearing, eq, hearingResult.room.offset, preGain);
        fitting = { hearing, eq, dynamics, preGain, noise: hearingResult.noise };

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
    $('fitRestart').addEventListener('click', () => showStep('fitPrepare'));

    // --- Abbruch: Ansicht verlassen oder Verbindung weg ---
    function cancelRunning() {
        if (test) test.cancel();
        if (cancelMeasure) cancelMeasure();
    }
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
