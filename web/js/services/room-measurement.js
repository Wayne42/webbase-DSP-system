// -------------------------------------
// Ablauf "Einmessen": wie laut kommt der DSP am Hörplatz an, insgesamt und in jedem Band?
// Der DSP erzeugt das Rauschen, das Mikrofon dieses Geräts misst. Kein DOM.
// -------------------------------------

import { CALIBRATION, HEARING_TEST, TEST_BANDS } from '../config.js';
import { checkMeasurement, measurementLevel } from '../logic/calibration.js';
import { formatFreq } from '../logic/numbers.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// onProgress(Anteil 0...1, Text); isCancelled(): true bricht ab.
// Liefert { offset, bandOffsets, ambientSpl, warnings } oder null bei Abbruch. Fehler als Exception mit Text.
export async function measureRoom({ api, mic, micOffset, measureOutputLevel, onProgress, isCancelled }) {
    const steps = 3 + TEST_BANDS.length;
    let step = 0;
    const progress = text => onProgress(step++ / steps, text);
    const play = async (signal, seconds) => {
        await api.startTestSignal({ ...signal, durationMs: CALIBRATION.settleMs + seconds * 1000 + 1500, hold: true });
        await sleep(CALIBRATION.settleMs);
    };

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

        // Jedes Band einzeln, mit dem Pegel, der insgesamt etwa targetSpl ergab
        const bandOffsets = [];
        const noisyBands = [];
        let clipped = total.peak > 0.98;
        for (let i = 0; i < TEST_BANDS.length; i++) {
            const { freq } = TEST_BANDS[i];
            progress(`Ton ${i + 1} von ${TEST_BANDS.length} (${formatFreq(freq)}) …`);
            const level = Math.min(noiseLevel, HEARING_TEST.levelMaxDb);
            await play({ type: 'band', freq, level }, CALIBRATION.bandSeconds);
            const result = await mic.measure(CALIBRATION.bandSeconds);
            if (isCancelled()) return null;
            if (!(result.bands[i] - ambient.bands[i] >= CALIBRATION.minDistanceDb)) noisyBands.push(formatFreq(freq));
            clipped = clipped || result.peak > 0.98;
            bandOffsets.push(result.bands[i] + micOffset - level);
        }
        if (!bandOffsets.every(Number.isFinite)) throw new Error('Das Mikrofon hat nicht alle Töne erfasst. Bitte noch einmal messen.');
        onProgress(1, 'Fertig');

        const warnings = [];
        if (clipped) warnings.push('Das Mikrofon war übersteuert. Besser etwas weiter weg halten und wiederholen.');
        if (noisyBands.length) warnings.push(`Bei ${noisyBands.join(', ')} hat das Raumgeräusch gestört, dort ist die Messung ungenau.`);
        return { offset, bandOffsets, ambientSpl: ambient.bands.map(db => db + micOffset), warnings };
    } finally {
        await api.stopTestSignal().catch(() => {}); // Verbindung weg: der ESP32 schaltet selbst ab
    }
}
