// -------------------------------------
// Vom Hörtest zu EQ, Kompressor und Expander
//
// PreGain (Mindest-Boost, gleich für alle Frequenzen): leise Stellen der Musik werden gerade hörbar.
// EQ (fester Wert pro Band, jedes Band für sich) gleicht aus, was der PreGain noch nicht geschafft hat:
//   Mindest-Boost = Hörschwelle + 5 dB - Pegel normaler Sprache (mit PreGain)  -> Sprache wird überhaupt hörbar
//   Zusatz-Boost  = Anteil * (Hörverlust - PreGain - 10 dB)                    -> schlecht gehörte Bereiche werden deutlicher
//   Boost         = beides zusammen, höchstens 15 dB
// Kompressor: Laute Stellen enden an der gemessenen Obergrenze "laut, aber noch angenehm".
// Expander:   senkt das gemessene Grundrauschen ab, wenn es sonst hörbar würde.
// Ohne diese beiden Messungen gelten Faustwerte aus dem Hörverlust.
// -------------------------------------

import { COMP_LIMITS, FITTING, TEST_BANDS } from '../config.js';
import { testRange } from './hearing-test.js';
import { dbToPower, powerToDb } from './levels.js';
import { clamp } from './numbers.js';

const average = values => values.reduce((a, b) => a + b, 0) / values.length;
const roundHalf = value => Math.round(value * 2) / 2;

// noiseLevel: Pegel (dBFS), bei dem das Rauschen gerade hörbar war. Eine Stelle mit quietInputDb am Eingang
// soll nach PreGain und PostGain genau dort ankommen.
export const computePreGain = noiseLevel =>
    roundHalf(clamp(noiseLevel - FITTING.quietInputDb - FITTING.postGainDb, 0, FITTING.maxPreGainDb));

// Hörschwellen in dB SPL und Hörverlust je Band.
// thresholds: [{ level, notHeard }] in dBFS; bandOffsets: dB SPL = dBFS + Versatz; ambientSpl: Raumgeräusch je Band
export function computeHearing({ thresholds, bandOffsets, ambientSpl }) {
    return TEST_BANDS.map((band, i) => {
        const thresholdSpl = thresholds[i].level + bandOffsets[i];
        // Das Raumgeräusch (in einer Oktave gemessen) verdeckt das schmale Rauschband ab etwa 5 dB darunter.
        // Liegt die Schwelle dort, hat der Raum sie bestimmt und nicht das Gehör.
        const masked = !thresholds[i].notHeard && thresholdSpl < ambientSpl[i] - 5 + 3;
        return {
            freq: band.freq,
            thresholdSpl,
            notHeard: thresholds[i].notHeard,
            masked,
            loss: masked ? 0 : Math.max(0, thresholdSpl - band.normalSpl)
        };
    });
}

// strength: 'weak' | 'medium' | 'strong' -> je Band { freq, min, extra, boost }
export function computeEq(hearing, strength, preGain) {
    return hearing.map(({ freq, thresholdSpl, loss }, i) => {
        const min = Math.max(0, thresholdSpl + FITTING.audibleMarginDb - TEST_BANDS[i].speechSpl - preGain);
        const extra = FITTING.strengths[strength] * Math.max(0, loss - preGain - FITTING.lossIgnoredDb);
        return { freq, min, extra, boost: roundHalf(clamp(min + extra, 0, FITTING.maxBoostDb)) };
    });
}

// Summe mehrerer Bandpegel in dB
export const sumBandsDb = levels => powerToDb(levels.reduce((sum, level) => sum + dbToPower(level), 0));

// Regler für die Obergrenze (dBFS): von der Hörschwelle bis zur lautesten erlaubten Stelle, Start gut hörbar, aber leise
export function loudRange(thresholdLevel, bandOffset) {
    const { max } = testRange(bandOffset);
    const min = Math.min(Math.round(thresholdLevel), max - 10);
    return { min, max, start: Math.min(min + 10, max) };
}

// Kompressor aus der Obergrenze: Laute Stellen sollen genau dort enden, wo es noch angenehm ist.
// Alle Werte in dB SPL am Hörplatz, mit PreGain und EQ. Liefert { ratio, aboveSpeechDb, loudSpl }
function compressorFromComfort(comfortSpl, speechSpl) {
    const loudSpl = speechSpl + FITTING.loudAboveSpeechDb;
    let startSpl = speechSpl + FITTING.compAboveSpeechDb;
    if (comfortSpl >= loudSpl - 1) return { ratio: 1, aboveSpeechDb: FITTING.compAboveSpeechDb, loudSpl };
    let ratio = comfortSpl > startSpl ? (loudSpl - startSpl) / (comfortSpl - startSpl) : Infinity;
    if (ratio > FITTING.maxRatio) {
        // Nicht stärker bremsen, sondern früher anfangen (aber nicht mitten in der Sprache)
        ratio = FITTING.maxRatio;
        startSpl = Math.max(speechSpl, (ratio * comfortSpl - loudSpl) / (ratio - 1));
    }
    return { ratio: Math.max(1, Math.round(ratio * 10) / 10), aboveSpeechDb: startSpl - speechSpl, loudSpl };
}

// room: { offset, bandOffsets }; loud: Obergrenze je Kompressor-Band [{ level, atMax }] oder null (nicht gemessen);
// hiss: Grundrauschen am Eingang { bands: [dBFS] } oder null.
// Liefert { compEnabled, expEnabled, bands: [{ expThreshold, threshold, ratio, loss, boost, comfort, hiss }] }
//   comfort: { loudSpl, comfortSpl, testedSpl, atMax } oder null; hiss: { level, audible, limited } oder null
export function computeDynamics(hearing, eq, room, preGain, { loud = null, hiss = null } = {}) {
    const bands = FITTING.compBands.map(({ bands: indexes, testBand, speechSpl }, b) => {
        const loss = average(indexes.map(i => hearing[i].loss));
        const boost = preGain + Math.max(...indexes.map(i => eq[i].boost)); // so viel wird Rauschen angehoben
        // Pegel normaler Sprache im Kompressor: ein Kanal (3 dB unter L+R), nach dem PreGain, vor dem PostGain
        const speechDb = speechSpl - room.offset - 3 - FITTING.postGainDb + preGain;

        let ratio = FITTING.ratios.reduce((current, step) => (loss >= step.loss ? step.ratio : current), 1);
        let aboveSpeechDb = FITTING.compAboveSpeechDb;
        let comfort = null;
        if (loud) {
            const { level, atMax } = loud[b];
            const testedSpl = level + room.bandOffsets[testBand];
            const comfortSpl = atMax ? Math.max(testedSpl, FITTING.assumedComfortSpl) : testedSpl;
            const result = compressorFromComfort(comfortSpl, TEST_BANDS[testBand].speechSpl + preGain + eq[testBand].boost);
            ({ ratio, aboveSpeechDb } = result);
            comfort = { loudSpl: result.loudSpl, comfortSpl, testedSpl, atMax };
        }
        const threshold = Math.round(clamp(speechDb + aboveSpeechDb, COMP_LIMITS.thrMin, COMP_LIMITS.thrMax));

        // Der Expander darf leise Silben nicht absenken und nicht, was der PreGain gerade hörbar gemacht hat
        const highestExpDb = Math.min(speechDb - FITTING.expBelowSpeechDb, FITTING.quietInputDb + preGain - FITTING.expBelowQuietDb);
        let expDb = boost > 0 ? highestExpDb : null; // null = nicht nötig
        let hissInfo = null;
        if (hiss) {
            const level = sumBandsDb(indexes.map(i => hiss.bands[i]));
            // Kommt das Rauschen nach PreGain, EQ und PostGain über die Hörschwelle? (L und R zusammen: +3 dB)
            const audible = indexes.some(i =>
                hiss.bands[i] + preGain + eq[i].boost + FITTING.postGainDb + 3 + room.offset > hearing[i].thresholdSpl - 3);
            const wanted = level + preGain + FITTING.expAboveHissDb;
            expDb = audible ? Math.min(wanted, highestExpDb) : null;
            hissInfo = { level, audible, limited: wanted > highestExpDb };
        }
        const expThreshold = expDb === null ? COMP_LIMITS.expMin : Math.round(clamp(expDb, COMP_LIMITS.expMin, threshold));
        return { expThreshold, threshold, ratio, loss, boost, comfort, hiss: hissInfo, expOn: expDb !== null };
    });
    return { compEnabled: bands.some(band => band.ratio > 1), expEnabled: bands.some(band => band.expOn), bands };
}
