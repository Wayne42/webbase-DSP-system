// -------------------------------------
// Vom Hörtest zu EQ, Kompressor und Expander
//
// PreGain (Mindest-Boost, gleich für alle Frequenzen): leise Stellen der Musik werden gerade hörbar.
// EQ (fester Wert pro Band, jedes Band für sich) gleicht aus, was der PreGain noch nicht geschafft hat:
//   Mindest-Boost = Hörschwelle + 5 dB - Pegel normaler Sprache (mit PreGain)  -> Sprache wird überhaupt hörbar
//   Zusatz-Boost  = Anteil * (Hörverlust - PreGain - 10 dB)                    -> schlecht gehörte Bereiche werden deutlicher
//   Boost         = beides zusammen, höchstens 15 dB
// Kompressor: bremst laute Stellen nur dort, wo ein Hörverlust ausgeglichen wird.
// Expander:   senkt leises Rauschen nur dort ab, wo der EQ es sonst mit anhebt.
// -------------------------------------

import { COMP_LIMITS, FITTING, TEST_BANDS } from '../config.js';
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

// offset: Kalibrierung (dB SPL = Ausgangspegel L+R in dBFS + offset).
// Liefert { compEnabled, expEnabled, bands: [{ expThreshold, threshold, ratio, loss, boost }] }
export function computeDynamics(hearing, eq, offset, preGain) {
    const bands = FITTING.compBands.map(({ bands: indexes, speechSpl }) => {
        const loss = average(indexes.map(i => hearing[i].loss));
        const boost = preGain + Math.max(...indexes.map(i => eq[i].boost)); // so viel wird Rauschen angehoben
        const ratio = FITTING.ratios.reduce((current, step) => (loss >= step.loss ? step.ratio : current), 1);
        // Pegel normaler Sprache im Kompressor: ein Kanal (3 dB unter L+R), nach dem PreGain, vor dem PostGain
        const speechDb = speechSpl - offset - 3 - FITTING.postGainDb + preGain;
        const threshold = Math.round(clamp(speechDb + FITTING.compAboveSpeechDb, COMP_LIMITS.thrMin, COMP_LIMITS.thrMax));
        // Der Expander darf nicht wieder absenken, was der PreGain gerade hörbar gemacht hat
        const quietDb = FITTING.quietInputDb + preGain;
        const expDb = Math.min(speechDb - FITTING.expBelowSpeechDb, quietDb - FITTING.expBelowQuietDb);
        const expThreshold = boost > 0
            ? Math.round(clamp(expDb, COMP_LIMITS.expMin, threshold))
            : COMP_LIMITS.expMin; // tiefste Schwelle = wirkt praktisch nicht
        return { expThreshold, threshold, ratio, loss, boost };
    });
    return {
        compEnabled: bands.some(band => band.ratio > 1),
        expEnabled: bands.some(band => band.boost > 0),
        bands
    };
}
