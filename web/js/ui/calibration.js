// -------------------------------------
// Darstellung + Ablauf: Kalibrierung dBFS <-> dB SPL (Ansicht "Kalibrierung")
//   1. Mikrofon misst den Schallpegel am Hörplatz:  SPL = Mikrofonpegel (dBFS) + Mikrofon-Korrektur
//   2. Gleichzeitig liefert der ESP32 den Ausgangspegel L+R (dBFS)  -> actions.measureOutputLevel
//   3. Versatz = SPL − Ausgangspegel -> auf dem ESP32 gespeichert (Befehl /calibration)
// Rechenregeln und Prüfungen: logic/calibration.js; Ton und Mikrofon: services/audio.js
// Die Mikrofon-Korrektur gehört zum Handy und wird nur im Browser gespeichert.
// -------------------------------------

import { CALIBRATION } from '../config.js';
import { $, setStatus } from './dom.js';
import * as audio from '../services/audio.js';
import { checkMeasurement, computeOffset, isPlausibleOffset, micOffsetFromReference } from '../logic/calibration.js';
import { formatDe, parseNumber } from '../logic/numbers.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';

export function initCalibration({ api, store, actions }) {
    const statusId = 'outputCal';
    const mic = audio.createMicrophone();

    let micOffset = Number(preferences.get(PREF_KEYS.micOffset, CALIBRATION.micOffsetDefaultDb)) || CALIBRATION.micOffsetDefaultDb;
    let noiseDb = null;      // gemessenes Umgebungsgeräusch (dBFS am Mikrofon)
    let noisePlaying = false;
    let lastResult = null;   // { micDb, dspDb }

    const splText = db => `${formatDe(db)} dBFS ≈ ${Math.round(db + micOffset)} dB SPL`;

    // --- Mikrofon ---
    mic.onLevel(db => { $('calMicLevel').textContent = Number.isFinite(db) ? splText(db) : '–'; });

    async function startMic() {
        try {
            await mic.start();
        } catch (err) {
            setStatus(statusId, err.message, 'error');
            return false;
        }
        $('calMicStart').textContent = 'Mikrofon läuft';
        $('calMicStart').disabled = true;
        return true;
    }

    // --- Rauschen abspielen ---
    function setNoisePlaying(on) {
        noisePlaying = on;
        $('calPlay').textContent = on ? 'Rauschen stoppen' : 'Rauschen abspielen';
    }
    function toggleNoise() {
        if (noisePlaying) audio.stop();
        else audio.playPinkNoise();
        setNoisePlaying(!noisePlaying);
    }
    // Beim Verlassen der Ansicht Rauschen beenden (der Hörtest nutzt denselben Player)
    store.subscribe(({ view }) => {
        if (view !== 'viewCalibration' && noisePlaying) {
            audio.stop();
            setNoisePlaying(false);
        }
    }, ['view']);

    // --- Ablauf ---
    async function measureNoise() {
        if (!(await startMic())) return;
        setStatus(statusId, `Ruhe messen … ${CALIBRATION.noiseSeconds} s still sein`, 'info');
        noiseDb = (await mic.measure(CALIBRATION.noiseSeconds)).db;
        $('calNoiseResult').textContent = `Umgebung: ${splText(noiseDb)}`;
        setStatus(statusId, '', 'info');
    }

    async function measure() {
        if (!actions.isConnected()) {
            setStatus(statusId, 'Erst per Bluetooth mit dem ESP32 verbinden.', 'error');
            return;
        }
        if (!(await startMic())) return;
        const button = $('calMeasure');
        button.disabled = true;
        $('calResult').hidden = true;
        setStatus(statusId, `Messe ${CALIBRATION.measureSeconds} s … Rauschen muss laufen`, 'info');
        try {
            const seconds = CALIBRATION.measureSeconds + 0.5;
            const [micResult, dspDb] = await Promise.all([mic.measure(seconds), actions.measureOutputLevel(seconds)]);
            const check = checkMeasurement({ micDb: micResult.db, dspDb, noiseDb, micPeak: micResult.peak });
            if (check.error) throw new Error(check.error);
            lastResult = { micDb: micResult.db, dspDb };
            showResult();
            setStatus(statusId, check.warnings.join(' '), check.warnings.length ? 'warn' : 'info');
        } catch (err) {
            setStatus(statusId, 'Fehler: ' + err.message, 'error');
        } finally {
            button.disabled = false;
        }
    }

    // Versatz aus der letzten Messung und dem optionalen Referenzwert
    const currentOffset = () => computeOffset({ ...lastResult, micOffset, referenceSpl: parseNumber($('calReference').value) });

    function showResult() {
        const { offset, spl, withReference } = currentOffset();
        $('calResultText').innerHTML =
            `Ausgang (L+R): <strong>${formatDe(lastResult.dspDb)} dBFS</strong> · ` +
            `am Hörplatz: <strong>${formatDe(spl)} dB SPL</strong> ${withReference ? '(Referenz)' : '(Mikrofon)'}<br>` +
            `→ Versatz <strong>${formatDe(offset)} dB</strong>: z. B. −20 dBFS ≙ ${Math.round(offset - 20)} dB SPL`;
        $('calResult').hidden = false;
    }

    async function send(offset, confirmed) {
        try {
            const text = await api.setCalibration(offset);
            store.set({ calibration: offset === null ? { valid: false, offset: 0 } : { valid: true, offset } });
            setStatus(statusId, '✓ ' + text, 'ok');
            if (confirmed) confirmed();
        } catch (err) {
            setStatus(statusId, 'Fehler: ' + err.message, 'error');
        }
    }

    function save() {
        if (!lastResult) return;
        const { offset, spl, withReference } = currentOffset();
        if (!isPlausibleOffset(offset)) {
            setStatus(statusId, `Versatz ${formatDe(offset)} dB ist unplausibel – bitte neu messen (Referenzwert prüfen).`, 'error');
            return;
        }
        // Mit Referenzwert: Mikrofon dieses Geräts gleich mitkorrigieren
        send(offset, withReference ? () => setMicOffset(micOffsetFromReference(spl, lastResult.micDb)) : null);
    }

    function remove() {
        if (confirm('Kalibrierung löschen? Danach werden keine dB-SPL-Werte mehr angezeigt.')) send(null);
    }

    function setMicOffset(value) {
        micOffset = value;
        preferences.set(PREF_KEYS.micOffset, value);
        $('calMicOffset').value = formatDe(value);
        if (lastResult) showResult();
    }

    // --- Anzeige der gespeicherten Kalibrierung (vom ESP32) ---
    function render({ calibration }) {
        const valid = !!(calibration && calibration.valid);
        const offset = Number(calibration && calibration.offset);
        $('calCurrent').textContent = valid
            ? `Kalibriert: 0 dBFS ≙ ${formatDe(offset)} dB SPL (−20 dBFS ≙ ${Math.round(offset - 20)} dB SPL).`
            : 'Noch nicht kalibriert.';
        $('calCurrent').classList.toggle('is-valid', valid);
        $('calDelete').hidden = !valid;
    }
    store.subscribe(render, ['calibration']);
    render(store.get());

    // --- Bedienelemente ---
    $('calMicStart').addEventListener('click', startMic);
    $('calNoise').addEventListener('click', measureNoise);
    $('calPlay').addEventListener('click', toggleNoise);
    $('calMeasure').addEventListener('click', measure);
    $('calSave').addEventListener('click', save);
    $('calDelete').addEventListener('click', remove);
    $('calReference').addEventListener('input', () => { if (lastResult) showResult(); });
    $('calMicOffset').value = formatDe(micOffset);
    $('calMicOffset').addEventListener('change', () => {
        const value = parseNumber($('calMicOffset').value);
        if (value !== null) setMicOffset(value);
        else $('calMicOffset').value = formatDe(micOffset);
    });
    $('calMicOffsetReset').addEventListener('click', () => setMicOffset(CALIBRATION.micOffsetDefaultDb));
}
