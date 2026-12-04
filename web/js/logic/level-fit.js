// -------------------------------------
// Pegel-Abgleich der Diagnose: Aus Tönen mit bekanntem Pegel herausfinden, wie der DSP die Bandpegel ablegt.
// Der Level Detector Designer dokumentiert das Format nicht; deshalb wird es gemessen statt angenommen.
// -------------------------------------

import { LEVEL_FIT } from '../config.js';
import { powerToDb } from './levels.js';

// Speicherwerte je Band, Reihenfolge wie RtaScale::source in der Firmware (include/IO.h)
export const RAW_SOURCES = ['out', 'rms', 'held'];
export const RAW_SOURCE_NAMES = ['_RTA_Out', 'rmshi', 'held_db']; // Namen in dsp/ParamAddress.dat

// Umrechnung vom ESP32 ({ valid, source, log, scale, offset }) -> { source, logarithmic, scale, offset } oder null (nicht abgeglichen)
export function normalizeRtaScale(data) {
    return data && data.valid ? { source: data.source, logarithmic: !!data.log, scale: data.scale, offset: data.offset } : null;
}

// Speicherwert eines Bands -> dBFS; null ohne Abgleich (nichts raten), -Infinity bei Stille
export function rawToDb(raw, fit) {
    if (!fit) return null;
    if (fit.logarithmic) return raw * fit.scale + fit.offset;
    return raw > 0 ? fit.scale * Math.log10(raw) + fit.offset : -Infinity;
}
export const dbToRaw = (db, fit) => (fit.logarithmic ? (db - fit.offset) / fit.scale : 10 ** ((db - fit.offset) / fit.scale));

// Messwerte aus decodeMeter() um die Pegel in dBFS ergänzen. Der Ausgangspegel liegt im DSP als Leistung vor.
export function addLevels(data, fit) {
    const { raw } = data;
    const Rta = Object.fromEntries(Object.entries(raw.Rta).map(([block, values]) => [block, values.map(value => rawToDb(value, fit))]));
    return { ...data, Left: powerToDb(raw.Left), Right: powerToDb(raw.Right), Rta };
}

const average = values => values.reduce((a, b) => a + b, 0) / values.length;
const maxError = (points, toDb) => Math.max(...points.map(({ raw, db }) => Math.abs(toDb(raw) - db)));

// dB = raw * scale + offset (der Speicherwert ist schon logarithmisch)
function fitLogarithmic(points) {
    const meanRaw = average(points.map(p => p.raw));
    const meanDb = average(points.map(p => p.db));
    const variance = points.reduce((sum, p) => sum + (p.raw - meanRaw) ** 2, 0);
    if (variance < 1e-12) return null; // Wert ändert sich nicht mit dem Pegel
    const scale = points.reduce((sum, p) => sum + (p.raw - meanRaw) * (p.db - meanDb), 0) / variance;
    const offset = meanDb - scale * meanRaw;
    return { logarithmic: true, scale, offset, error: maxError(points, raw => raw * scale + offset) };
}

// dB = scale * log10(raw) + offset; scale 10 = Leistung, 20 = Amplitude
function fitLinear(points, scale) {
    const usable = points.filter(p => p.raw > 0); // zu leise Töne können auf 0 abgerundet sein
    if (usable.length < LEVEL_FIT.minPoints) return null;
    const offset = average(usable.map(p => p.db - scale * Math.log10(p.raw)));
    return { logarithmic: false, scale, offset, error: maxError(usable, raw => scale * Math.log10(raw) + offset) };
}

// samples: [{ db: bekannter Pegel in dBFS (RMS), out, rms, held: Speicherwerte }]
// Liefert { source, logarithmic, scale, offset, error } (beste Umrechnung) oder null, wenn keine passt
export function fitLevels(samples) {
    const candidates = RAW_SOURCES.flatMap((name, source) => {
        const points = samples.map(sample => ({ raw: sample[name], db: sample.db }));
        return [fitLogarithmic(points), fitLinear(points, 10), fitLinear(points, 20)]
            .filter(fit => fit && Number.isFinite(fit.error))
            .map(fit => ({ source, ...fit }));
    });
    const good = candidates.filter(fit => fit.error <= LEVEL_FIT.maxErrorDb);
    // Passen mehrere, gilt die Reihenfolge von RAW_SOURCES: _RTA_Out zeigt auch SigmaStudio an
    return good[0] || null;
}

// samples: [{ meter: Ausgangspegel, expected: bekannter Pegel }]. Folgt der Ausgangspegel des DSP den Tönen? (Sonst fehlt der Ton, oder schon dieser Wert stimmt nicht.)
export const metersFollow = samples =>
    samples.every(({ meter, expected }) => Math.abs(meter - expected) <= LEVEL_FIT.maxMeterErrorDb);
