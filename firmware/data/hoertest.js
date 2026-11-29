// Hörtest (Ansicht "Hörtest" in index.html). In einer eigenen Funktion, damit sich
// Namen wie $ nicht mit app.js überschneiden (beide laufen auf derselben Seite).
(() => {
// -------------------------------------
// Schritt 1: Pre Gain über die Hörschwelle von weißem Rauschen bestimmen.
// Hörtest: 8 Frequenzen, Ton wird von leise bis laut lauter.
// Ergebnis (Hörschwelle pro Frequenz) wird in Bell-Filter 1-8 umgerechnet
// und kann wie in app.js per POST an den ADAU geschickt werden.
// -------------------------------------

// Frequenzen des Tests, Reihenfolge = Filter 1 ... 8 (muss zu NUM_FILTERS passen)
const TEST_FREQUENCIES = [250, 500, 1000, 2000, 4000, 6000, 8000, 16000];

const LEVEL_MIN_DB = -80;      // Startlautstärke des Tons in dBFS
const LEVEL_MAX_DB = 0;        // Endlautstärke des Tons in dBFS
const RAMP_DB_PER_SEC = 5;     // Anstieg -> 16 s von -80 bis 0 dBFS
const PAUSE_MIN_MS = 1000;     // Zufällige Pause vor jedem Ton, damit man nicht "mitzählt"
const PAUSE_MAX_MS = 2500;
const FILTER_Q = 1.4;          // ca. 1 Oktave Bandbreite
const FILTER_TYPE = 'bell';
const STORAGE_KEY = 'hearingTestThresholds';
const MAX_BOOST_KEY = 'dsp.hearingMaxBoost';

// Pre Gain aus Rauschen: Die Hörschwelle des Rauschens soll nach dem Pre Gain
// bei NOISE_TARGET_DB liegen -> Pre Gain = Hörschwelle - Ziel (begrenzt).
// Beispiel: gehört bei -40 dBFS, Ziel -60 dBFS -> Pre Gain +20 dB
const NOISE_TARGET_DB = -60;
const PRE_GAIN_MIN = -30;      // Grenzen wie in app.js
const PRE_GAIN_MAX = 30;
const NOISE_THRESHOLD_KEY = 'dsp.hearingNoiseThreshold';
const PRE_GAIN_KEY = 'dsp.preGain'; // gleicher Schlüssel wie im Equalizer (JSON-String)

// Hörschwelle pro Frequenz in dBFS (null = noch nicht gemessen)
const thresholds = loadThresholds();

const $ = id => document.getElementById(id);


// -------------------------------------
// Helper
// -------------------------------------

const dbToLinear = db => Math.pow(10, db / 20);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function formatFreq(freq) {
    return freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`;
}

function loadThresholds() {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (Array.isArray(stored) && stored.length === TEST_FREQUENCIES.length) {
            return stored;
        }
    } catch (err) { /* localStorage nicht verfügbar -> ohne Speichern weiter */ }
    return TEST_FREQUENCIES.map(() => null);
}

function saveThresholds() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(thresholds));
    } catch (err) { /* ignorieren */ }
}

// Gleiche Schlüssel wie app.js ("dsp.filterN"), damit gesendete Filter
// im Equalizer vorbefüllt sind
function saveFilterForEqualizer(n, patch) {
    try {
        const key = `dsp.filter${n}`;
        const current = JSON.parse(localStorage.getItem(key)) || {};
        localStorage.setItem(key, JSON.stringify({ ...current, ...patch }));
    } catch (err) { /* ignorieren */ }
}

function loadSetting(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value;
    } catch (err) {
        return fallback;
    }
}

function saveSetting(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (err) { /* ignorieren */ }
}

// Sendet einen Befehl an den ESP32 (WLAN oder Bluetooth, siehe transport.js), gibt die Antwort als Promise zurück
async function postForm(path, data) {
    try {
        return await DspTransport.post(path, data);
    } catch (err) {
        throw new Error(`${path}: ${err.message}`);
    }
}

// Verbindungsanzeige und Verbindungsaufbau übernimmt app.js (gleiche Seite)


// -------------------------------------
// Audio (Web Audio API)
// -------------------------------------

let audioCtx = null;
let tone = null; // { osc, gain }

function getAudioContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    return audioCtx;
}

// Startet einen Sinuston mit der Lautstärke levelDb
function startTone(freq, levelDb) {
    stopTone();
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = freq;
    // kurzer Fade-In gegen Knackser
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(dbToLinear(levelDb), ctx.currentTime + 0.02);

    osc.connect(gain).connect(ctx.destination);
    osc.start();
    tone = { osc, gain };
    return tone;
}

// Startet weißes Rauschen (Schleife über 2 s Zufallswerte) mit der Lautstärke levelDb.
// Nutzt dasselbe "tone"-Objekt, damit stopTone/setToneLevel auch hier funktionieren
let noiseBuffer = null;

function startNoise(levelDb) {
    stopTone();
    const ctx = getAudioContext();
    if (!noiseBuffer) {
        noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = noiseBuffer;
    src.loop = true;
    gain.gain.setValueAtTime(dbToLinear(levelDb), ctx.currentTime);

    src.connect(gain).connect(ctx.destination);
    src.start();
    tone = { osc: src, gain };
    return tone;
}

function setToneLevel(levelDb) {
    if (!tone) return;
    const now = audioCtx.currentTime;
    tone.gain.gain.cancelScheduledValues(now);
    tone.gain.gain.setTargetAtTime(dbToLinear(levelDb), now, 0.01);
}

function stopTone() {
    if (!tone) return;
    const { osc, gain } = tone;
    const now = audioCtx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.01); // kurzer Fade-Out gegen Knackser
    osc.stop(now + 0.1);
    tone = null;
}


// -------------------------------------
// Hörtest-Ablauf
// -------------------------------------

const test = {
    running: false,
    phase: 'idle',     // 'pause' = warten auf Ton, 'ramp' = Ton läuft
    index: 0,          // aktuelle Frequenz
    rampStart: 0,      // audioCtx.currentTime beim Start der Rampe
    pauseTimer: null,
    animFrame: null
};

// Aktuelle Lautstärke der Rampe in dBFS
function currentRampLevel() {
    const elapsed = audioCtx.currentTime - test.rampStart;
    return clamp(LEVEL_MIN_DB + elapsed * RAMP_DB_PER_SEC, LEVEL_MIN_DB, LEVEL_MAX_DB);
}

function showLevel(levelDb) {
    $('testLevel').textContent = levelDb === null ? '– dBFS' : `${levelDb.toFixed(1)} dBFS`;
    const percent = levelDb === null ? 0 :
        (levelDb - LEVEL_MIN_DB) / (LEVEL_MAX_DB - LEVEL_MIN_DB) * 100;
    $('testLevelFill').style.width = `${clamp(percent, 0, 100)}%`;
}

// Der "Hören"-Button ist während des ganzen Tests aktiv, damit man am Button
// nicht erkennen kann, wann der Ton startet
function setTestControls(running) {
    $('testStart').disabled = running;
    $('noiseStart').disabled = running;
    $('testCancel').disabled = !running;
    $('testHeard').disabled = !running;
}

function startTest() {
    getAudioContext(); // muss in einem Klick-Event erzeugt werden
    test.running = true;
    test.index = 0;
    setTestControls(true);
    $('outputTest').textContent = '';
    nextFrequency();
}

function nextFrequency(note = '') {
    if (test.index >= TEST_FREQUENCIES.length) {
        finishTest();
        return;
    }
    const freq = TEST_FREQUENCIES[test.index];
    $('testFreq').textContent = formatFreq(freq);
    $('testProgress').textContent = `${test.index + 1} / ${TEST_FREQUENCIES.length}`;
    $('outputTest').textContent = note + 'Warte auf den Ton …';
    schedulePause();
}

// Zufällige Pause, danach startet die Rampe der aktuellen Frequenz
function schedulePause() {
    clearTimeout(test.pauseTimer);
    test.phase = 'pause';
    showLevel(LEVEL_MIN_DB); // gleiche Anzeige wie beim Rampenstart -> verrät den Start nicht

    const pause = PAUSE_MIN_MS + Math.random() * (PAUSE_MAX_MS - PAUSE_MIN_MS);
    test.pauseTimer = setTimeout(() => startRamp(TEST_FREQUENCIES[test.index]), pause);
}

function startRamp(freq) {
    const { gain } = startTone(freq, LEVEL_MIN_DB);
    const ctx = audioCtx;
    const duration = (LEVEL_MAX_DB - LEVEL_MIN_DB) / RAMP_DB_PER_SEC;

    test.phase = 'ramp';
    test.rampStart = ctx.currentTime;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(dbToLinear(LEVEL_MIN_DB), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(dbToLinear(LEVEL_MAX_DB), ctx.currentTime + duration);

    const update = () => {
        const level = currentRampLevel();
        showLevel(level);
        if (level >= LEVEL_MAX_DB) {
            // Maximum erreicht, ohne dass der Ton gehört wurde
            recordThreshold(LEVEL_MAX_DB, false);
            return;
        }
        test.animFrame = requestAnimationFrame(update);
    };
    test.animFrame = requestAnimationFrame(update);
}

function onHeard() {
    if (!test.running) return;

    if (test.phase === 'pause') {
        // Geklickt, obwohl noch kein Ton läuft -> Fehlalarm, Pause neu starten
        $('outputTest').textContent = 'Zu früh – es lief noch kein Ton. Warte auf den Ton …';
        schedulePause();
        return;
    }
    if (test.phase === 'ramp') {
        recordThreshold(currentRampLevel(), true);
    }
}

function recordThreshold(levelDb, heard) {
    cancelAnimationFrame(test.animFrame);
    stopTone();
    test.phase = 'pause';

    const rounded = Math.round(levelDb);
    thresholds[test.index] = rounded;
    saveThresholds();
    updateBandRow(test.index);

    const note = heard ? '' :
        `${formatFreq(TEST_FREQUENCIES[test.index])} nicht gehört (max. ${LEVEL_MAX_DB} dBFS gespeichert). `;

    test.index++;
    nextFrequency(note);
}

function stopTest(message) {
    clearTimeout(test.pauseTimer);
    cancelAnimationFrame(test.animFrame);
    stopTone();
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


// -------------------------------------
// Schritt 1: Pre Gain über weißes Rauschen bestimmen
// Rauschen wird nach zufälliger Pause von LEVEL_MIN_DB bis LEVEL_MAX_DB lauter,
// der Pegel beim Klick ist die Hörschwelle
// -------------------------------------

const noise = {
    running: false,
    phase: 'idle',     // 'prepare' = Pre Gain/Bypass wird gesendet, 'pause', 'ramp'
    rampStart: 0,
    pauseTimer: null,
    animFrame: null
};

const preGainFromThreshold = thresholdDb =>
    clamp(Math.round((thresholdDb - NOISE_TARGET_DB) * 2) / 2, PRE_GAIN_MIN, PRE_GAIN_MAX);

function showPreGain(gainDb) {
    $('preGainSlider').value = gainDb;
    $('preGainValue').textContent = `${gainDb > 0 ? '+' : ''}${gainDb.toFixed(1)} dB`;
}

function setNoiseStatus(text, type = 'info') {
    $('outputNoise').textContent = text;
    $('outputNoise').dataset.type = type;
}

function setNoiseControls(running) {
    $('noiseStart').disabled = running;
    $('noiseCancel').disabled = !running;
    $('noiseHeard').disabled = !running;
    $('testStart').disabled = running;
    $('preGainSend').disabled = running;
}

// Pre Gain an den DSP senden und für den Equalizer speichern
async function sendPreGain(gainDb) {
    try {
        await postForm('/preGain', { preGain: gainDb.toFixed(1) });
        saveSetting(PRE_GAIN_KEY, JSON.stringify(gainDb.toFixed(1)));
        setNoiseStatus(`Pre Gain ${gainDb.toFixed(1)} dB gesendet`, 'ok');
        return true;
    } catch (err) {
        console.error(err);
        setNoiseStatus('Fehler: ' + err.message, 'error');
        return false;
    }
}

async function startNoiseTest() {
    getAudioContext(); // muss in einem Klick-Event erzeugt werden
    noise.running = true;
    noise.phase = 'prepare';
    setNoiseControls(true);
    setNoiseStatus('Bereite Messung vor …');

    // Messung ohne Einfluss von bisherigem Pre Gain und Filtern
    if (dsp.active) {
        dsp.active = false;
        setDspButton();
    }
    try {
        await bypassAllFilters();
        await postForm('/preGain', { preGain: '0' });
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
    const pause = PAUSE_MIN_MS + Math.random() * (PAUSE_MAX_MS - PAUSE_MIN_MS);
    noise.pauseTimer = setTimeout(startNoiseRamp, pause);
}

function startNoiseRamp() {
    const { gain } = startNoise(LEVEL_MIN_DB);
    const ctx = audioCtx;
    const duration = (LEVEL_MAX_DB - LEVEL_MIN_DB) / RAMP_DB_PER_SEC;

    noise.phase = 'ramp';
    noise.rampStart = ctx.currentTime;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(dbToLinear(LEVEL_MIN_DB), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(dbToLinear(LEVEL_MAX_DB), ctx.currentTime + duration);

    const update = () => {
        if (noiseRampLevel() >= LEVEL_MAX_DB) {
            finishNoiseTest(LEVEL_MAX_DB, false);
            return;
        }
        noise.animFrame = requestAnimationFrame(update);
    };
    noise.animFrame = requestAnimationFrame(update);
}

function noiseRampLevel() {
    const elapsed = audioCtx.currentTime - noise.rampStart;
    return clamp(LEVEL_MIN_DB + elapsed * RAMP_DB_PER_SEC, LEVEL_MIN_DB, LEVEL_MAX_DB);
}

function onNoiseHeard() {
    if (!noise.running) return;
    if (noise.phase === 'pause') {
        setNoiseStatus('Zu früh – es lief noch kein Rauschen. Warte auf das Rauschen …', 'error');
        scheduleNoisePause();
        return;
    }
    if (noise.phase === 'ramp') {
        finishNoiseTest(noiseRampLevel(), true);
    }
}

function stopNoiseTest(message, type = 'info') {
    clearTimeout(noise.pauseTimer);
    cancelAnimationFrame(noise.animFrame);
    stopTone();
    noise.running = false;
    noise.phase = 'idle';
    setNoiseControls(false);
    setNoiseStatus(message, type);
}

async function finishNoiseTest(levelDb, heard) {
    const threshold = Math.round(levelDb);
    stopNoiseTest('');

    $('noiseThreshold').textContent = `${threshold} dBFS`;
    saveSetting(NOISE_THRESHOLD_KEY, String(threshold));

    const gainDb = preGainFromThreshold(threshold);
    showPreGain(gainDb);
    $('preGainSend').disabled = true;
    const sent = await sendPreGain(gainDb);
    $('preGainSend').disabled = false;
    if (sent && !heard) {
        setNoiseStatus(`Rauschen nicht gehört (max. ${LEVEL_MAX_DB} dBFS angenommen) – ` +
            `Pre Gain ${gainDb.toFixed(1)} dB gesendet`, 'error');
    }
}

// Gespeicherte Werte anzeigen
function initNoiseStep() {
    const threshold = loadSetting(NOISE_THRESHOLD_KEY, null);
    if (threshold !== null) $('noiseThreshold').textContent = `${threshold} dBFS`;

    let preGain = 0;
    try {
        const stored = JSON.parse(loadSetting(PRE_GAIN_KEY, 'null'));
        if (stored !== null && !isNaN(parseFloat(String(stored).replace(',', '.')))) {
            preGain = clamp(parseFloat(String(stored).replace(',', '.')), PRE_GAIN_MIN, PRE_GAIN_MAX);
        }
    } catch (err) { /* ignorieren */ }
    showPreGain(preGain);
    $('noiseHeard').disabled = true;
    $('noiseCancel').disabled = true;
}


// -------------------------------------
// Ergebnisse / manuelles Patchen
// -------------------------------------

let playingBand = null; // Index der Frequenz, die gerade probegehört wird

// Gain pro Frequenz: Differenz zur besten (leisesten) Hörschwelle, begrenzt auf maxBoost
function computeGains() {
    const measured = thresholds.filter(t => t !== null);
    const reference = measured.length ? Math.min(...measured) : 0;
    const maxBoost = parseFloat($('maxBoost').value);
    return thresholds.map(t => t === null ? 0 : clamp(t - reference, 0, maxBoost));
}

function bandPart(index, role) {
    return document.querySelector(`#band${index} [data-role="${role}"]`);
}

function updateBandRow(index) {
    const t = thresholds[index];
    bandPart(index, 'slider').value = t === null ? LEVEL_MIN_DB : t;
    bandPart(index, 'threshold').textContent = t === null ? '–' : `${t} dBFS`;
    updateGainLabels();
}

function updateGainLabels() {
    computeGains().forEach((gain, i) => {
        bandPart(i, 'gain').textContent = `+${gain.toFixed(1)} dB`;
    });
}

function togglePlayBand(index) {
    const wasPlaying = playingBand === index;
    stopBandPlayback();
    if (wasPlaying || test.running || noise.running) return;

    const level = parseFloat(bandPart(index, 'slider').value);
    startTone(TEST_FREQUENCIES[index], level);
    playingBand = index;
    bandPart(index, 'play').classList.add('active');
    bandPart(index, 'play').textContent = '■';
}

function stopBandPlayback() {
    if (playingBand === null) return;
    stopTone();
    bandPart(playingBand, 'play').classList.remove('active');
    bandPart(playingBand, 'play').textContent = '▶';
    playingBand = null;
}

// Slider bewegt: Wert übernehmen und ggf. Probeton nachführen
function onSliderInput(index) {
    const level = parseFloat(bandPart(index, 'slider').value);
    thresholds[index] = level;
    bandPart(index, 'threshold').textContent = `${level} dBFS`;
    updateGainLabels();
    if (playingBand === index) setToneLevel(level);
}

// Slider losgelassen: speichern und bei aktivem DSP sofort senden
function onSliderChange() {
    saveThresholds();
    if (dsp.active) sendAllFilters();
}

function createBandRows() {
    const template = $('bandTemplate');
    const list = $('bandList');

    TEST_FREQUENCIES.forEach((freq, i) => {
        const row = template.content.firstElementChild.cloneNode(true);
        row.id = `band${i}`;
        row.querySelector('[data-role="freq"]').textContent = formatFreq(freq);
        list.appendChild(row);

        bandPart(i, 'slider').addEventListener('input', () => onSliderInput(i));
        bandPart(i, 'slider').addEventListener('change', onSliderChange);
        bandPart(i, 'play').addEventListener('click', () => togglePlayBand(i));
    });

    // Erst wenn alle Zeilen existieren, Werte und Gain-Labels füllen
    TEST_FREQUENCIES.forEach((freq, i) => updateBandRow(i));
}


// -------------------------------------
// Übertragung an den ADAU (wie app.js: /filterN und /bypassFilterN)
// -------------------------------------

const dsp = {
    active: false,
    sending: false,
    pending: false // während eines Sendevorgangs erneut angefordert
};

function setDspButton() {
    const button = $('dspToggle');
    button.classList.toggle('active', dsp.active);
    button.textContent = dsp.active ? 'An DSP senden: An' : 'An DSP senden: Aus';
}

// Sendet nacheinander (ESP-Webserver verarbeitet nur eine Anfrage gleichzeitig)
async function runSequential(job) {
    if (dsp.sending) {
        dsp.pending = true;
        return;
    }
    dsp.sending = true;
    $('outputDsp').dataset.type = 'info';
    try {
        await job();
    } catch (err) {
        console.error(err);
        $('outputDsp').textContent = 'Fehler: ' + err.message;
        $('outputDsp').dataset.type = 'error';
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
        const gains = computeGains();
        for (let i = 0; i < TEST_FREQUENCIES.length; i++) {
            const n = i + 1;
            $('outputDsp').textContent = `Sende Filter ${n} / ${TEST_FREQUENCIES.length} …`;
            await postForm(`/filter${n}`, {
                [`freq${n}`]: TEST_FREQUENCIES[i],
                [`gain${n}`]: gains[i].toFixed(1),
                [`q${n}`]: FILTER_Q,
                [`type${n}`]: FILTER_TYPE
            });
            await postForm(`/bypassFilter${n}`, { [`bypass${n}`]: 0 });
            saveFilterForEqualizer(n, {
                type: FILTER_TYPE,
                freq: String(TEST_FREQUENCIES[i]),
                gain: gains[i].toFixed(1),
                q: String(FILTER_Q),
                bypass: false
            });
        }
        $('outputDsp').textContent = 'Gesendet: ' + gains.map((g, i) =>
            `${formatFreq(TEST_FREQUENCIES[i])} +${g.toFixed(1)} dB`).join(', ');
    });
}

function bypassAllFilters() {
    return runSequential(async () => {
        for (let n = 1; n <= TEST_FREQUENCIES.length; n++) {
            $('outputDsp').textContent = `Bypass Filter ${n} / ${TEST_FREQUENCIES.length} …`;
            await postForm(`/bypassFilter${n}`, { [`bypass${n}`]: 1 });
            saveFilterForEqualizer(n, { bypass: true });
        }
        $('outputDsp').textContent = 'Alle Filter auf Bypass';
    });
}

function toggleDsp() {
    dsp.active = !dsp.active;
    setDspButton();
    dsp.active ? sendAllFilters() : bypassAllFilters();
}


// -------------------------------------
// Event Handlers
// -------------------------------------

$('noiseStart').addEventListener('click', () => {
    stopBandPlayback();
    startNoiseTest();
});
$('noiseCancel').addEventListener('click', () => stopNoiseTest('Messung abgebrochen'));
$('noiseHeard').addEventListener('click', onNoiseHeard);

$('preGainSlider').addEventListener('input', () => showPreGain(parseFloat($('preGainSlider').value)));
$('preGainSend').addEventListener('click', () => sendPreGain(parseFloat($('preGainSlider').value)));

$('testStart').addEventListener('click', () => {
    stopBandPlayback();
    startTest();
});
$('testCancel').addEventListener('click', () => stopTest('Test abgebrochen'));
$('testHeard').addEventListener('click', onHeard);

// Leertaste = "Ich höre den Ton" (nur während des Tests)
document.addEventListener('keydown', event => {
    if ($('viewHoertest').hidden) return; // nur in der Hörtest-Ansicht
    if (event.code === 'Space' && noise.running) {
        event.preventDefault();
        onNoiseHeard();
    } else if (event.code === 'Space' && test.running) {
        event.preventDefault();
        onHeard();
    }
});

$('maxBoost').addEventListener('input', () => {
    $('maxBoostValue').textContent = `${$('maxBoost').value} dB`;
    updateGainLabels();
});
$('maxBoost').addEventListener('change', () => {
    saveSetting(MAX_BOOST_KEY, $('maxBoost').value);
    if (dsp.active) sendAllFilters();
});

$('dspToggle').addEventListener('click', toggleDsp);

// Initialisierung
$('qValue').textContent = FILTER_Q;
$('maxBoost').value = loadSetting(MAX_BOOST_KEY, $('maxBoost').value);
$('maxBoostValue').textContent = `${$('maxBoost').value} dB`;
createBandRows();
setDspButton();
initNoiseStep();
})();
