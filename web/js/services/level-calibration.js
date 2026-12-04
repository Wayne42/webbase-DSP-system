// -------------------------------------
// Ablauf "Pegel-Abgleich": Der DSP spielt einen Ton mit mehreren bekannten Pegeln, der ESP32 liest dazu die
// Speicherwerte der Diagnose, und logic/level-fit.js findet die Umrechnung in dBFS. Kein DOM, kein Mikrofon.
// -------------------------------------

import { LEVEL_FIT, TEST_BANDS } from '../config.js';
import { dbToPower, meanPowerDb } from '../logic/levels.js';
import { fitLevels, metersFollow, RAW_SOURCES } from '../logic/level-fit.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const average = values => values.reduce((a, b) => a + b, 0) / values.length;
const SINE_RMS_DB = -3; // ein Sinus mit 0 dBFS Spitze hat -3 dBFS RMS

// topDb: lautester Ton (Spitze in dBFS). Speichert die Umrechnung auf dem ESP32 und liefert sie zurück.
// Fehler als Exception; der Text enthält die Rohwerte, damit man die Ursache findet. null = abgebrochen
export async function calibrateLevels({ api, topDb = LEVEL_FIT.topDb, onProgress = () => {}, isCancelled = () => false }) {
    const samples = [];
    // Von leise nach laut, damit nichts erschreckt
    for (let i = LEVEL_FIT.steps - 1; i >= 0; i--) {
        if (isCancelled()) return null;
        onProgress((LEVEL_FIT.steps - 1 - i) / LEVEL_FIT.steps);
        const level = topDb - i * LEVEL_FIT.stepDb;
        await api.startTestSignal({
            type: 'sine', freq: TEST_BANDS[LEVEL_FIT.band].freq, level, durationMs: LEVEL_FIT.settleMs + 3000, hold: true
        });
        await sleep(LEVEL_FIT.settleMs);
        const reads = [];
        for (let n = 0; n < LEVEL_FIT.reads; n++) reads.push(await api.readRawLevels(LEVEL_FIT.band));
        const sample = {
            expected: level + SINE_RMS_DB,
            meter: meanPowerDb(reads.flatMap(read => [read.meterL, read.meterR]).map(dbToPower))
        };
        RAW_SOURCES.forEach(name => { sample[name] = average(reads.flatMap(read => read[name])); });
        samples.push(sample);
    }
    if (isCancelled()) return null;

    const details = samples.map(s => `${s.expected} dBFS: Ausgang ${s.meter.toFixed(1)}, ` +
        RAW_SOURCES.map(name => `${name} ${s[name].toFixed(6)}`).join(', ')).join(' | ');
    console.info('Pegel-Abgleich:', details);
    if (!metersFollow(samples)) {
        throw new Error(`Der Testton kommt nicht mit dem richtigen Pegel am Ausgang des DSP an. Passt die Firmware zum Programm im DSP? (${details})`);
    }
    // Bezug ist der bekannte Tonpegel; den festen Unterschied zur Ausgangsanzeige liefert der lauteste (genaueste) Ton
    const loudest = samples[samples.length - 1];
    const difference = loudest.meter - loudest.expected;
    const fit = fitLevels(samples.map(sample => ({ ...sample, db: sample.expected + difference })));
    if (!fit) throw new Error(`Die Bandpegel des DSP folgen dem Testton nicht, die Umrechnung ist nicht möglich. (${details})`);
    await api.setRtaScale(fit);
    return fit;
}
