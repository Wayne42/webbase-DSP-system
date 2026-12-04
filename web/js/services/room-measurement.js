// -------------------------------------
// Ablauf "Einmessen": wie laut kommt der DSP am Hörplatz an, insgesamt und in jedem Band?
// Der DSP erzeugt das Rauschen, das Mikrofon dieses Geräts misst. Kein DOM.
// -------------------------------------

import { CALIBRATION, HEARING_TEST, TEST_BANDS } from '../config.js';
import { checkMeasurement, measurementLevel } from '../logic/calibration.js';
import { dbToPower, meanPowerDb } from '../logic/levels.js';
import { formatFreq } from '../logic/numbers.js';
import { averageBands, combineChannels, combineRaw } from '../logic/rta.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// onProgress(Anteil 0...1, Text); isCancelled(): true bricht ab.
// calibrateLevels(optionen): Pegel-Abgleich der Diagnose
// onTable(Tabelle): nach jedem Messwert, siehe logic/calibration.js (ohne Pegel-Abgleich fehlen die dBFS-Werte der Bänder); watchMeter: Messwerte abonnieren -> Stopp-Funktion
// Liefert { offset, bandOffsets, ambientSpl, table, warnings } oder null bei Abbruch. Fehler als Exception mit Text.
export async function measureRoom({ api, mic, micOffset, measureOutputLevel, calibrateLevels, watchMeter, onProgress, onTable, isCancelled }) {
    const steps = 4 + TEST_BANDS.length;
    let step = 0;
    const progress = text => onProgress(step++ / steps, text);
    const play = async (signal, seconds) => {
        await api.startTestSignal({ ...signal, durationMs: CALIBRATION.settleMs + seconds * 1000 + 1500, hold: true });
        await sleep(CALIBRATION.settleMs);
    };

    // Bandpegel und Gesamtpegel des DSP während eines Tons mitschreiben
    let recording = null;
    const stopWatching = watchMeter(({ Left, Right, Rta, raw }) => {
        if (recording) recording.push({
            bands: combineChannels(Rta.postL, Rta.postR), raw: combineRaw(raw.Rta.postL, raw.Rta.postR), total: meanPowerDb([Left, Right].map(dbToPower))
        });
    });

    try {
        progress('Bitte kurz ganz still sein …');
        await api.startSilence(CALIBRATION.settleMs + CALIBRATION.ambientSeconds * 1000 + 2000);
        await sleep(CALIBRATION.settleMs);
        const ambient = await mic.measure(CALIBRATION.ambientSeconds);
        if (isCancelled()) return null;

        // Erst leise prüfen, wie laut die Anlage ist, dann den passenden Pegel wählen
        progress('Lautstärke wird geprüft …');
        await play({ type: 'noise', level: CALIBRATION.probeLevelDb }, CALIBRATION.probeSeconds);
        const probe = await mic.measure(CALIBRATION.probeSeconds);
        if (isCancelled()) return null;
        const noiseLevel = measurementLevel(CALIBRATION.probeLevelDb, probe.db + micOffset, CALIBRATION.noiseMaxDb);

        // Vorher klären, wie der DSP seine Bandpegel ablegt, sonst stimmt die Spalte "DSP" der Tabelle nicht
        progress('Pegel des DSP werden abgeglichen …');
        // Klappt das nicht, geht es mit den Rohwerten weiter: Der Hörtest braucht die Umrechnung nicht.
        let scaleError = null;
        try {
            if (!(await calibrateLevels({ topDb: noiseLevel, isCancelled }))) return null;
        } catch (err) {
            scaleError = err.message;
        }

        progress('Rauschen wird gemessen …');
        await play({ type: 'noise', level: noiseLevel }, CALIBRATION.noiseSeconds);
        const [total, dspDb] = await Promise.all([
            mic.measure(CALIBRATION.noiseSeconds), measureOutputLevel(CALIBRATION.noiseSeconds)
        ]);
        if (isCancelled()) return null;
        const offset = dspDb === null ? null : total.db + micOffset - dspDb;
        const error = checkMeasurement({ micDb: total.db, dspDb, offset });
        if (error) throw new Error(error);
        if (total.db - ambient.db < CALIBRATION.minDistanceDb || total.db + micOffset < CALIBRATION.minSpl) {
            throw new Error('Das Rauschen kommt zu leise an. Bitte den Verstärker lauter stellen oder für Ruhe im Raum sorgen.');
        }

        const table = { level: dspDb, mic: total.db, micOffset, bandLevels: [], bandMics: [], bandRaws: [] };
        onTable(table);

        // Jedes Band einzeln, mit dem Pegel, der insgesamt etwa targetSpl ergab
        const meterDiffs = []; // Bandpegel - Ausgangspegel: müssen bei einem schmalen Ton etwa gleich sein
        const bandOffsets = [];
        const noisyBands = [];
        let clipped = total.peak > 0.98;
        for (let i = 0; i < TEST_BANDS.length; i++) {
            const { freq } = TEST_BANDS[i];
            progress(`Ton ${i + 1} von ${TEST_BANDS.length} (${formatFreq(freq)}) …`);
            const level = Math.min(noiseLevel, HEARING_TEST.levelMaxDb);
            await play({ type: 'band', freq, level }, CALIBRATION.bandSeconds);
            recording = [];
            const result = await mic.measure(CALIBRATION.bandSeconds);
            const samples = recording;
            recording = null;
            if (isCancelled()) return null;
            if (samples.length === 0) throw new Error('Der ESP32 hat keine Messwerte geschickt. Bitte noch einmal versuchen.');
            table.bandLevels[i] = averageBands(samples.map(sample => sample.bands))[i];
            table.bandRaws[i] = samples.reduce((sum, sample) => sum + sample.raw[i], 0) / samples.length;
            table.bandMics[i] = result.bands[i];
            meterDiffs.push(table.bandLevels[i] - meanPowerDb(samples.map(sample => dbToPower(sample.total))));
            onTable(table);
            if (!(result.bands[i] - ambient.bands[i] >= CALIBRATION.minDistanceDb)) noisyBands.push(formatFreq(freq));
            clipped = clipped || result.peak > 0.98;
            bandOffsets.push(result.bands[i] + micOffset - level);
        }
        if (![...bandOffsets, ...(scaleError ? [] : table.bandLevels)].every(Number.isFinite)) throw new Error('Das Mikrofon hat nicht alle Töne erfasst. Bitte noch einmal messen.');
        onProgress(1, 'Fertig');

        const warnings = [];
        if (clipped) warnings.push('Das Mikrofon war übersteuert. Besser etwas weiter weg halten und wiederholen.');
        if (noisyBands.length) warnings.push(`Bei ${noisyBands.join(', ')} hat das Raumgeräusch gestört, dort ist die Messung ungenau.`);
        if (scaleError) warnings.push(`Die DSP-Pegel lassen sich nicht in dBFS umrechnen. „dB am Hörplatz“ fehlt und die Tabelle wird nicht gespeichert, der Hörtest funktioniert trotzdem. ${scaleError}`);
        else if (meterDiffs.some(diff => Math.abs(diff) > CALIBRATION.maxMeterDiffDb)) {
            warnings.push('Die Bandpegel der Diagnose passen nicht zum Ausgangspegel des DSP. Die dB-Werte in der Diagnose sind dann falsch.');
        }
        return { offset, bandOffsets, table: scaleError ? null : table, ambientSpl: ambient.bands.map(db => db + micOffset), warnings };
    } finally {
        stopWatching();
        await api.stopTestSignal().catch(() => {}); // Verbindung weg: der ESP32 schaltet selbst ab
    }
}
