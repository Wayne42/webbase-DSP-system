// -------------------------------------
// Darstellung + Ablauf: Hörtest (Ansicht "Hörtest")
//   1. Pre Gain über die Hörschwelle von weißem Rauschen bestimmen
//   2. Test: 8 Frequenzen, Ton wird von leise bis laut lauter, Klick = gehört
//   3. Ergebnisse anpassen (Slider, Probehören)
//   4. Als Bell-Filter 1 ... 8 an den DSP senden
// Rechenregeln: logic/hearing-test.js; Ton: services/audio.js
// -------------------------------------

import { FILTER_TYPE, HEARING_TEST } from '../config.js';
import { $, setStatus } from './dom.js';
import * as audio from '../services/audio.js';
import { computeFilterGains, preGainFromThreshold, rampDuration, rampLevel, randomPauseMs } from '../logic/hearing-test.js';
import { formatFreq } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';

const FREQS = HEARING_TEST.frequencies;

export function initHearingTest({ api, store }) {
    // Hörschwelle pro Frequenz in dBFS (null = noch nicht gemessen)
    const stored = preferences.get(PREF_KEYS.hearingThresholds, null);
    const thresholds = Array.isArray(stored) && stored.length === FREQS.length ? stored : FREQS.map(() => null);
    const saveThresholds = () => preferences.set(PREF_KEYS.hearingThresholds, thresholds);

    // Befehl an den ESP32; Fehlermeldung mit Pfad, damit man sieht, was nicht ging
    async function post(label, action) {
        try {
            return await action();
        } catch (err) {
            throw new Error(`${label}: ${err.message}`);
        }
    }

    // =====================================
    // Schritt 1: Pre Gain über weißes Rauschen
    // =====================================
    const noise = { running: false, phase: 'idle', rampStart: 0, pauseTimer: null, animFrame: null };

    function showPreGain(gainDb) {
        $('preGainSlider').value = gainDb;
        $('preGainValue').textContent = `${gainDb > 0 ? '+' : ''}${gainDb.toFixed(1)} dB`;
    }
    const setNoiseStatus = (text, type = 'info') => setStatus('outputNoise', text, type);

    function setNoiseControls(running) {
        $('noiseStart').disabled = running;
        $('noiseCancel').disabled = !running;
        $('noiseHeard').disabled = !running;
        $('testStart').disabled = running;
        $('preGainSend').disabled = running;
    }

    async function sendPreGain(gainDb) {
        try {
            await post('/preGain', () => api.setGain('pre', Number(gainDb.toFixed(1))));
            setNoiseStatus(`Pre Gain ${gainDb.toFixed(1)} dB gesendet`, 'ok');
            return true;
        } catch (err) {
            console.error(err);
            setNoiseStatus('Fehler: ' + err.message, 'error');
            return false;
        }
    }

    async function startNoiseTest() {
        audio.getAudioContext(); // muss in einem Klick erzeugt werden
        noise.running = true;
        noise.phase = 'prepare';
        setNoiseControls(true);
        setNoiseStatus('Bereite Messung vor …');

        // Messung ohne Einfluss von bisherigem Pre Gain und Filtern
        if (dsp.active) {
            dsp.active = false;
            showDspButton();
        }
        try {
            await bypassAllFilters();
            await post('/preGain', () => api.setGain('pre', 0));
        } catch (err) {
            console.error(err);
            stopNoiseTest('Fehler beim Vorbereiten: ' + err.message, 'error');
            return;
        }
        if (!noise.running) return; // inzwischen abgebrochen
        setNoiseStatus('Warte auf das Rauschen …');
        scheduleNoisePause();
    }

    function scheduleNoisePause() {
        clearTimeout(noise.pauseTimer);
        noise.phase = 'pause';
        noise.pauseTimer = setTimeout(startNoiseRamp, randomPauseMs());
    }

    function startNoiseRamp() {
        audio.playWhiteNoise(HEARING_TEST.levelMinDb);
        audio.rampLevel(HEARING_TEST.levelMinDb, HEARING_TEST.levelMaxDb, rampDuration());
        noise.phase = 'ramp';
        noise.rampStart = audio.audioTime();
        const update = () => {
            if (currentNoiseLevel() >= HEARING_TEST.levelMaxDb) {
                finishNoiseTest(HEARING_TEST.levelMaxDb, false);
                return;
            }
            noise.animFrame = requestAnimationFrame(update);
        };
        noise.animFrame = requestAnimationFrame(update);
    }

    const currentNoiseLevel = () => rampLevel(audio.audioTime() - noise.rampStart);

    function onNoiseHeard() {
        if (!noise.running) return;
        if (noise.phase === 'pause') {
            setNoiseStatus('Zu früh – es lief noch kein Rauschen. Warte auf das Rauschen …', 'error');
            scheduleNoisePause();
            return;
        }
        if (noise.phase === 'ramp') finishNoiseTest(currentNoiseLevel(), true);
    }

    function stopNoiseTest(message, type = 'info') {
        clearTimeout(noise.pauseTimer);
        cancelAnimationFrame(noise.animFrame);
        audio.stop();
        noise.running = false;
        noise.phase = 'idle';
        setNoiseControls(false);
        setNoiseStatus(message, type);
    }

    async function finishNoiseTest(levelDb, heard) {
        const threshold = Math.round(levelDb);
        stopNoiseTest('');
        $('noiseThreshold').textContent = `${threshold} dBFS`;
        preferences.set(PREF_KEYS.hearingNoiseThreshold, threshold);

        const gainDb = preGainFromThreshold(threshold);
        showPreGain(gainDb);
        $('preGainSend').disabled = true;
        const sent = await sendPreGain(gainDb);
        $('preGainSend').disabled = false;
        if (sent && !heard) {
            setNoiseStatus(`Rauschen nicht gehört (max. ${HEARING_TEST.levelMaxDb} dBFS angenommen) – ` +
                `Pre Gain ${gainDb.toFixed(1)} dB gesendet`, 'error');
        }
    }

    // =====================================
    // Schritt 2: Test der 8 Frequenzen
    // =====================================
    const test = { running: false, phase: 'idle', index: 0, rampStart: 0, pauseTimer: null, animFrame: null };

    function showLevel(levelDb) {
        $('testLevel').textContent = levelDb === null ? '– dBFS' : `${levelDb.toFixed(1)} dBFS`;
        const percent = levelDb === null ? 0
            : (levelDb - HEARING_TEST.levelMinDb) / (HEARING_TEST.levelMaxDb - HEARING_TEST.levelMinDb) * 100;
        $('testLevelFill').style.width = `${Math.min(100, Math.max(0, percent))}%`;
    }

    // Der "Hören"-Knopf ist während des ganzen Tests aktiv, damit man nicht sieht, wann der Ton startet
    function setTestControls(running) {
        $('testStart').disabled = running;
        $('noiseStart').disabled = running;
        $('testCancel').disabled = !running;
        $('testHeard').disabled = !running;
    }

    function startTest() {
        audio.getAudioContext(); // muss in einem Klick erzeugt werden
        test.running = true;
        test.index = 0;
        setTestControls(true);
        $('outputTest').textContent = '';
        nextFrequency();
    }

    function nextFrequency(note = '') {
        if (test.index >= FREQS.length) {
            finishTest();
            return;
        }
        $('testFreq').textContent = formatFreq(FREQS[test.index]);
        $('testProgress').textContent = `${test.index + 1} / ${FREQS.length}`;
        $('outputTest').textContent = note + 'Warte auf den Ton …';
        scheduleTestPause();
    }

    function scheduleTestPause() {
        clearTimeout(test.pauseTimer);
        test.phase = 'pause';
        showLevel(HEARING_TEST.levelMinDb); // gleiche Anzeige wie beim Rampenstart -> verrät den Start nicht
        test.pauseTimer = setTimeout(() => startTestRamp(FREQS[test.index]), randomPauseMs());
    }

    const currentTestLevel = () => rampLevel(audio.audioTime() - test.rampStart);

    function startTestRamp(freq) {
        audio.playTone(freq, HEARING_TEST.levelMinDb);
        audio.rampLevel(HEARING_TEST.levelMinDb, HEARING_TEST.levelMaxDb, rampDuration());
        test.phase = 'ramp';
        test.rampStart = audio.audioTime();
        const update = () => {
            const level = currentTestLevel();
            showLevel(level);
            if (level >= HEARING_TEST.levelMaxDb) {
                recordThreshold(HEARING_TEST.levelMaxDb, false); // Maximum erreicht, nicht gehört
                return;
            }
            test.animFrame = requestAnimationFrame(update);
        };
        test.animFrame = requestAnimationFrame(update);
    }

    function onHeard() {
        if (!test.running) return;
        if (test.phase === 'pause') {
            $('outputTest').textContent = 'Zu früh – es lief noch kein Ton. Warte auf den Ton …';
            scheduleTestPause();
            return;
        }
        if (test.phase === 'ramp') recordThreshold(currentTestLevel(), true);
    }

    function recordThreshold(levelDb, heard) {
        cancelAnimationFrame(test.animFrame);
        audio.stop();
        test.phase = 'pause';
        thresholds[test.index] = Math.round(levelDb);
        saveThresholds();
        showBandRow(test.index);
        const note = heard ? '' : `${formatFreq(FREQS[test.index])} nicht gehört (max. ${HEARING_TEST.levelMaxDb} dBFS gespeichert). `;
        test.index++;
        nextFrequency(note);
    }

    function stopTest(message) {
        clearTimeout(test.pauseTimer);
        cancelAnimationFrame(test.animFrame);
        audio.stop();
        test.running = false;
        test.phase = 'idle';
        setTestControls(false);
        showLevel(null);
        $('outputTest').textContent = message;
    }

    function finishTest() {
        stopTest('Test abgeschlossen. Ergebnisse können jetzt angepasst und an den DSP gesendet werden.');
        $('testFreq').textContent = '–';
        if (dsp.active) sendAllFilters();
    }

    // =====================================
    // Schritt 3: Ergebnisse anpassen und probehören
    // =====================================
    let playingBand = null;
    const bandPart = (index, role) => document.querySelector(`#band${index} [data-role="${role}"]`);
    const currentGains = () => computeFilterGains(thresholds, parseFloat($('maxBoost').value));

    function showBandRow(index) {
        const t = thresholds[index];
        bandPart(index, 'slider').value = t === null ? HEARING_TEST.levelMinDb : t;
        bandPart(index, 'threshold').textContent = t === null ? '–' : `${t} dBFS`;
        showGainLabels();
    }

    function showGainLabels() {
        currentGains().forEach((gain, i) => { bandPart(i, 'gain').textContent = `+${gain.toFixed(1)} dB`; });
    }

    function togglePlayBand(index) {
        const wasPlaying = playingBand === index;
        stopBandPlayback();
        if (wasPlaying || test.running || noise.running) return;
        audio.playTone(FREQS[index], parseFloat(bandPart(index, 'slider').value));
        playingBand = index;
        bandPart(index, 'play').classList.add('active');
        bandPart(index, 'play').textContent = '■';
    }

    function stopBandPlayback() {
        if (playingBand === null) return;
        audio.stop();
        bandPart(playingBand, 'play').classList.remove('active');
        bandPart(playingBand, 'play').textContent = '▶';
        playingBand = null;
    }

    function createBandRows() {
        const template = $('bandTemplate');
        const list = $('bandList');
        FREQS.forEach((freq, i) => {
            const row = template.content.firstElementChild.cloneNode(true);
            row.id = `band${i}`;
            row.querySelector('[data-role="freq"]').textContent = formatFreq(freq);
            list.appendChild(row);

            // Slider bewegt: Wert übernehmen und ggf. Probeton nachführen
            bandPart(i, 'slider').addEventListener('input', () => {
                const level = parseFloat(bandPart(i, 'slider').value);
                thresholds[i] = level;
                bandPart(i, 'threshold').textContent = `${level} dBFS`;
                showGainLabels();
                if (playingBand === i) audio.setLevel(level);
            });
            // Slider losgelassen: speichern und bei aktivem DSP sofort senden
            bandPart(i, 'slider').addEventListener('change', () => {
                saveThresholds();
                if (dsp.active) sendAllFilters();
            });
            bandPart(i, 'play').addEventListener('click', () => togglePlayBand(i));
        });
        FREQS.forEach((_, i) => showBandRow(i)); // erst wenn alle Zeilen existieren
    }

    // =====================================
    // Schritt 4: an den DSP senden (Bell-Filter 1 ... 8) bzw. alle Filter auf Bypass
    // =====================================
    const dsp = { active: false, sending: false, pending: false };
    const setDspStatus = (text, type = 'info') => setStatus('outputDsp', text, type);

    function showDspButton() {
        $('dspToggle').classList.toggle('active', dsp.active);
        $('dspToggle').textContent = dsp.active ? 'An DSP senden: An' : 'An DSP senden: Aus';
    }

    // Nacheinander senden; wird während des Sendens erneut angefordert, danach noch einmal
    async function runSequential(job) {
        if (dsp.sending) {
            dsp.pending = true;
            return;
        }
        dsp.sending = true;
        try {
            await job();
        } catch (err) {
            console.error(err);
            setDspStatus('Fehler: ' + err.message, 'error');
        } finally {
            dsp.sending = false;
        }
        if (dsp.pending) {
            dsp.pending = false;
            dsp.active ? sendAllFilters() : bypassAllFilters();
        }
    }

    function sendAllFilters() {
        return runSequential(async () => {
            const gains = currentGains();
            for (let i = 0; i < FREQS.length; i++) {
                const n = i + 1;
                setDspStatus(`Sende Filter ${n} / ${FREQS.length} …`);
                await post(`/filter${n}`, () => api.setFilter(n, {
                    freq: FREQS[i], gain: Number(gains[i].toFixed(1)), q: HEARING_TEST.filterQ, type: FILTER_TYPE
                }));
                await post(`/bypassFilter${n}`, () => api.setFilterBypass(n, false));
            }
            setDspStatus('Gesendet: ' + gains.map((g, i) => `${formatFreq(FREQS[i])} +${g.toFixed(1)} dB`).join(', '));
        });
    }

    function bypassAllFilters() {
        return runSequential(async () => {
            for (let n = 1; n <= FREQS.length; n++) {
                setDspStatus(`Bypass Filter ${n} / ${FREQS.length} …`);
                await post(`/bypassFilter${n}`, () => api.setFilterBypass(n, true));
            }
            setDspStatus('Alle Filter auf Bypass');
        });
    }

    // =====================================
    // Bedienelemente
    // =====================================
    $('noiseStart').addEventListener('click', () => { stopBandPlayback(); startNoiseTest(); });
    $('noiseCancel').addEventListener('click', () => stopNoiseTest('Messung abgebrochen'));
    $('noiseHeard').addEventListener('click', onNoiseHeard);
    $('preGainSlider').addEventListener('input', () => showPreGain(parseFloat($('preGainSlider').value)));
    $('preGainSend').addEventListener('click', () => sendPreGain(parseFloat($('preGainSlider').value)));

    $('testStart').addEventListener('click', () => { stopBandPlayback(); startTest(); });
    $('testCancel').addEventListener('click', () => stopTest('Test abgebrochen'));
    $('testHeard').addEventListener('click', onHeard);

    // Leertaste = "Ich höre …" (nur in der Hörtest-Ansicht und während einer Messung)
    document.addEventListener('keydown', event => {
        if (store.get().view !== 'viewHoertest' || event.code !== 'Space') return;
        if (noise.running) {
            event.preventDefault();
            onNoiseHeard();
        } else if (test.running) {
            event.preventDefault();
            onHeard();
        }
    });

    $('maxBoost').addEventListener('input', () => {
        $('maxBoostValue').textContent = `${$('maxBoost').value} dB`;
        showGainLabels();
    });
    $('maxBoost').addEventListener('change', () => {
        preferences.set(PREF_KEYS.hearingMaxBoost, Number($('maxBoost').value));
        if (dsp.active) sendAllFilters();
    });
    $('dspToggle').addEventListener('click', () => {
        dsp.active = !dsp.active;
        showDspButton();
        dsp.active ? sendAllFilters() : bypassAllFilters();
    });

    // Pre Gain wie auf dem ESP32 gespeichert anzeigen (außer während einer Messung)
    store.subscribe(({ settings }) => {
        if (settings && !noise.running) showPreGain(Number(settings.preGain) || 0);
    }, ['settings']);

    // --- Startzustand ---
    $('qValue').textContent = HEARING_TEST.filterQ;
    $('maxBoost').value = preferences.get(PREF_KEYS.hearingMaxBoost, $('maxBoost').value);
    $('maxBoostValue').textContent = `${$('maxBoost').value} dB`;
    const noiseThreshold = preferences.get(PREF_KEYS.hearingNoiseThreshold, null);
    if (noiseThreshold !== null) $('noiseThreshold').textContent = `${noiseThreshold} dBFS`;
    showPreGain(0);
    $('noiseHeard').disabled = true;
    $('noiseCancel').disabled = true;
    createBandRows();
    showDspButton();
}
