// -------------------------------------
// Darstellung: Schritt "Messen" (Einmessen mit dem Mikrofon)
// Ablauf: services/room-measurement.js, Rechnung: logic/calibration.js
// -------------------------------------

import { CALIBRATION, TEST_BANDS } from '../config.js';
import { $ } from './dom.js';
import { formatCompact } from '../logic/numbers.js';
import { createMicrophone } from '../services/audio.js';
import { measureRoom } from '../services/room-measurement.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';
import { renderCalibrationTable } from './calibration-table.js';

export function initMeasureStep({ api, store, actions, data, onClick, runTest, status, complete }) {
    const mic = createMicrophone(TEST_BANDS.map(band => band.freq));
    const micOffset = Number(preferences.get(PREF_KEYS.micOffset, CALIBRATION.micOffsetDefaultDb)) || CALIBRATION.micOffsetDefaultDb;

    function showProgress(part, text) {
        $('fitMeasureBar').style.width = `${Math.round(part * 100)}%`;
        $('fitMeasureText').textContent = text;
    }

    function createMeasurement() {
        let cancelled = false;
        return {
            cancel() { cancelled = true; },
            // Liefert das Ergebnis von measureRoom() oder null bei Abbruch
            async run() {
                try {
                    await mic.start();
                    const { label, sampleRate, problems } = mic.info();
                    $('fitMeasureMic').textContent = `Mikrofon: ${label || 'Standard'}, ${formatCompact(sampleRate / 1000)} kHz, ` +
                        (problems.length ? problems.join(', ') : 'Bearbeitung im Browser aus');
                    const result = await measureRoom({
                        api, mic, micOffset, measureOutputLevel: actions.measureOutputLevel, watchMeter: actions.watchMeter,
                        onTable: table => renderCalibrationTable($('fitMeasureTable'), table),
                        onProgress: showProgress, isCancelled: () => cancelled
                    });
                    return cancelled ? null : result;
                } catch (err) {
                    if (cancelled) return null;
                    showProgress(0, 'Das hat nicht geklappt.');
                    throw err;
                } finally {
                    mic.stop();
                }
            }
        };
    }

    onClick('fitMeasureStart', async () => {
        $('fitMeasureNext').hidden = true;
        const result = await runTest(createMeasurement());
        if (!result) return;
        const { warnings, table, ...room } = result;
        const calibration = { valid: true, offset: Math.round(room.offset * 10) / 10, table };
        await api.setCalibration(calibration);
        store.set({ calibration });
        data.save('room', room);
        showProgress(1, 'Fertig. Die Tabelle ist auf dem ESP32 gespeichert und steht auch in der Diagnose.');
        status(warnings.join(' '), 'warn');
        $('fitMeasureNext').textContent = warnings.length ? 'Trotzdem weiter' : 'Weiter';
        $('fitMeasureStart').textContent = 'Noch einmal messen';
        $('fitMeasureNext').hidden = false;
    });
    onClick('fitMeasureNext', () => complete('fitMeasure'));

    return {
        show() {
            const { table } = store.get().calibration;
            $('fitMeasureNext').hidden = true;
            $('fitMeasureMic').textContent = '';
            $('fitMeasureStart').textContent = 'Einmessen';
            renderCalibrationTable($('fitMeasureTable'), table); // letzte Messung, falls es eine gibt
            showProgress(0, table ? 'Unten steht die letzte Messung. Neu messen dauert etwa 35 Sekunden.' : 'Dauert etwa 35 Sekunden.');
        }
    };
}
