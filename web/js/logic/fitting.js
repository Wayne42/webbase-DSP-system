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
//
// SO LIEST MAN DIE FORMELN: Alles ist in dB, also wird nur addiert und subtrahiert. Der Weg eines Tons:
//   Eingang -> +PreGain -> Kompressor/Expander -> +EQ -> +PostGain (-10) -> Ausgang -> +Versatz -> dB SPL am Hörplatz
// Für jede Formel gilt: Ziel am Hörplatz hinschreiben, Weg rückwärts gehen, nach dem gesuchten Wert umstellen.
//
// Alle Beispiele hier gehören zusammen: Versatz 95 dB, PostGain -10 dB, Rauschen gehört ab -56 dBFS, Band 1 kHz
// Die Zahlen selbst (5 dB, 15 dB, ...) stehen in config.js unter FITTING, mit Herkunft und Anleitung zum Ändern.
// -------------------------------------

import { COMP_LIMITS, FITTING, HEARING_TEST, TEST_BANDS } from '../config.js';
import { dbToPower, powerToDb } from './levels.js';
import { clamp } from './numbers.js';

const average = values => values.reduce((a, b) => a + b, 0) / values.length;
// Auf 0,5 dB runden: Feinere Schritte hört man nicht, und die Messung ist ohnehin ungenauer.
const roundHalf = value => Math.round(value * 2) / 2;

// noiseLevel: Pegel (dBFS), bei dem das Rauschen gerade hörbar war. Eine Stelle mit quietInputDb am Eingang
// soll nach PreGain und PostGain genau dort ankommen.
//   Ziel:      quietInputDb + PreGain + PostGain = noiseLevel
//   umgestellt:               PreGain = noiseLevel - quietInputDb - PostGain
//   Beispiel:                 PreGain = -56 - (-60) - (-10) = 14 dB
// Das Testrauschen kommt hinter PreGain, EQ und PostGain dazu. noiseLevel ist deshalb direkt ein Pegel am Ausgang.
// Nie unter 0 dB: Wer sehr gut hört, braucht keine Anhebung, aber auch keine Absenkung.
export const computePreGain = noiseLevel =>
    roundHalf(clamp(noiseLevel - FITTING.quietInputDb - FITTING.postGainDb, 0, FITTING.maxPreGainDb));

// Regler im Hörtest für ein Band (dBFS). bandOffset: dB SPL am Hörplatz = Pegel + bandOffset
// Die Obergrenze ist in dB SPL festgelegt, der DSP braucht dBFS. Umgestellt: Pegel = dB SPL - bandOffset
//   Beispiel Versatz 95: höchstens 85 - 95 = -10, aber die Firmware erlaubt nur -15 dBFS
// Der Regler beginnt unhörbar ganz links: Wer sich von unten nähert, weiß noch nicht, worauf er hört, und rät weniger mit.
export function hearingRange(bandOffset) {
    const max = Math.min(HEARING_TEST.levelMaxDb, Math.floor(HEARING_TEST.maxSpl - bandOffset));
    return { min: HEARING_TEST.levelMinDb, max, start: HEARING_TEST.levelMinDb };
}

// Hörschwellen in dB SPL und Hörverlust je Band.
//   Hörschwelle (dB SPL) = eingestellter Pegel beim Hörtest (dBFS) + Versatz des Bands
//   Hörverlust           = Hörschwelle - Hörschwelle normal hörender Menschen (normalSpl, ISO 389-7), nie unter 0
//   Beispiel: -72 + 95 = 23 dB SPL, normal sind 2 -> Hörverlust 21 dB
// thresholds: [{ level, notHeard }] in dBFS; bandOffsets: dB SPL = dBFS + Versatz; ambientSpl: Raumgeräusch je Band
export function computeHearing({ thresholds, bandOffsets, ambientSpl }) {
    return TEST_BANDS.map((band, i) => {
        const thresholdSpl = thresholds[i].level + bandOffsets[i];
        // Das Raumgeräusch (in einer Oktave gemessen) verdeckt das schmale Rauschband ab etwa 5 dB darunter.
        // Liegt die Schwelle dort, hat der Raum sie bestimmt und nicht das Gehör.
        //   -5: Im Testband (1/4 Oktave) steckt nur etwa 1/4 der Leistung der Oktave: 10 * log10(1/4) = -6, vorsichtig -5
        //   +3: Spielraum für Messfehler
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

// EQ je Band, aus zwei Gründen:
//   min:   Normale Sprache soll mindestens audibleMarginDb über der Hörschwelle liegen.
//            Ziel:  speechSpl + PreGain + min = Hörschwelle + audibleMarginDb      -> nach min umstellen
//   extra: Wer schlechter hört, bekommt einen Anteil des Hörverlusts dazu. Nicht den ganzen: Bei Hörverlust werden leise
//          Töne unhörbar, laute aber fast normal laut empfunden. Voll ausgeglichen wäre Lautes unerträglich.
//          PreGain und lossIgnoredDb gehen ab, weil der PreGain schon hilft und kleine Abweichungen normal sind.
//   Beispiel 4 kHz, Hörschwelle 40, Hörverlust 45,5, PreGain 14, "mittel":
//     min = 40 + 5 - 44 - 14 = -13 -> 0;  extra = 0,3 * (45,5 - 14 - 10) = 6,45;  zusammen 6,5 dB
// PostGain fehlt absichtlich: Der Nutzer stellt den Verstärker mit schon eingestelltem PostGain auf normale Lautstärke.
// strength: 'weak' | 'medium' | 'strong' -> je Band { freq, min, extra, boost }
export function computeEq(hearing, strength, preGain) {
    return hearing.map(({ freq, thresholdSpl, loss }, i) => {
        const min = Math.max(0, thresholdSpl + FITTING.audibleMarginDb - TEST_BANDS[i].speechSpl - preGain);
        const extra = FITTING.strengths[strength] * Math.max(0, loss - preGain - FITTING.lossIgnoredDb);
        return { freq, min, extra, boost: roundHalf(clamp(min + extra, 0, FITTING.maxBoostDb)) };
    });
}

// Summe mehrerer Bandpegel in dB (Leistungen addieren, siehe levels.js). Beispiel: 57 und 60 dB -> 61,8 dB
export const sumBandsDb = levels => powerToDb(levels.reduce((sum, level) => sum + dbToPower(level), 0));

// Regler für die Obergrenze (dBFS): von der Hörschwelle bis zur lautesten erlaubten Stelle, Start gut hörbar, aber leise
export function loudRange(thresholdLevel, bandOffset) {
    const { max } = hearingRange(bandOffset);
    const min = Math.min(Math.round(thresholdLevel), max - 10);
    return { min, max, start: Math.min(min + 10, max) };
}

// Kompressor aus der Obergrenze: Laute Stellen sollen genau dort enden, wo es noch angenehm ist.
// Alle Werte in dB SPL am Hörplatz, mit PreGain und EQ. Liefert { ratio, aboveSpeechDb, loudSpl }
//   Sprache S = speechSpl, laute Stellen L = S + 20, Beginn des Kompressors B = S + 5, gemessene Obergrenze G = comfortSpl
//   Kennlinie (compressor.js): Ausgang = B + (Eingang - B) / Ratio
//   Ziel:       G = B + (L - B) / Ratio
//   umgestellt: Ratio = (L - B) / (G - B)
//   Beispiel:   S = 54 + 14 (PreGain) = 68, L = 88, B = 73, G = 79  ->  15 / 6 = 2,5 : 1
// Wäre die Ratio größer als maxRatio (klingt gepresst), bleibt sie dort, und dafür beginnt der Kompressor früher:
//   umgestellt nach B:  B = (Ratio * G - L) / (Ratio - 1),  aber nicht unter normaler Sprache
//   Beispiel:   G = 75 ergäbe 15 / 2 = 7,5 : 1  ->  Ratio 4, B = (4 * 75 - 88) / 3 = 70,7
function compressorFromComfort(comfortSpl, speechSpl) {
    const loudSpl = speechSpl + FITTING.loudAboveSpeechDb;
    let startSpl = speechSpl + FITTING.compAboveSpeechDb;
    // Laute Stellen sind (bis auf 1 dB) schon angenehm: kein Kompressor nötig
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
        // Der Kompressor rechnet in dBFS, Sprache kennen wir in dB SPL. Also den Weg rückwärts gehen:
        //   ohne Hörhilfe:  Eingang + PostGain + 3 (L und R zusammen) + Versatz = speechSpl
        //   umgestellt:     Eingang = speechSpl - Versatz - 3 - PostGain
        //   der Kompressor liegt hinter dem PreGain, also noch + PreGain
        //   Beispiel: 54 - 95 - 3 + 10 + 14 = -20 dBFS
        const speechDb = speechSpl - room.offset - 3 - FITTING.postGainDb + preGain;

        // Faustwert aus dem Hörverlust, gilt nur, wenn die Obergrenze nicht gemessen wurde
        let ratio = FITTING.ratios.reduce((current, step) => (loss >= step.loss ? step.ratio : current), 1);
        let aboveSpeechDb = FITTING.compAboveSpeechDb;
        let comfort = null;
        if (loud) {
            const { level, atMax } = loud[b];
            const testedSpl = level + room.bandOffsets[testBand];
            // Auch der lauteste Ton war angenehm: Die wahre Grenze liegt höher, wir kennen sie nur nicht
            const comfortSpl = atMax ? Math.max(testedSpl, FITTING.assumedComfortSpl) : testedSpl;
            const result = compressorFromComfort(comfortSpl, TEST_BANDS[testBand].speechSpl + preGain + eq[testBand].boost);
            ({ ratio, aboveSpeechDb } = result);
            comfort = { loudSpl: result.loudSpl, comfortSpl, testedSpl, atMax };
        }
        // Beispiel: -20 + 5 = -15 dBFS
        const threshold = Math.round(clamp(speechDb + aboveSpeechDb, COMP_LIMITS.thrMin, COMP_LIMITS.thrMax));

        // Der Expander darf leise Silben nicht absenken und nicht, was der PreGain gerade hörbar gemacht hat
        // Höchste erlaubte Schwelle = die tiefere von beiden Grenzen (dBFS hinter dem PreGain):
        //   leise Silben:  Sprache - 25           Beispiel: -20 - 25 = -45
        //   leise Musik:   -60 + PreGain - 10     Beispiel: -60 + 14 - 10 = -56   <- gilt
        const highestExpDb = Math.min(speechDb - FITTING.expBelowSpeechDb, FITTING.quietInputDb + preGain - FITTING.expBelowQuietDb);
        let expDb = boost > 0 ? highestExpDb : null; // null = nicht nötig
        let hissInfo = null;
        if (hiss) {
            const level = sumBandsDb(indexes.map(i => hiss.bands[i]));
            // Kommt das Rauschen nach PreGain, EQ und PostGain über die Hörschwelle? (L und R zusammen: +3 dB)
            //   am Hörplatz = Rauschen + PreGain + EQ + PostGain + 3 + Versatz, verglichen mit Hörschwelle - 3 (Sicherheit)
            //   Beispiel: -80 + 14 + 0 - 10 + 3 + 95 = 22 dB SPL, Hörschwelle 23 - 3 = 20 -> hörbar, Expander an
            const audible = indexes.some(i =>
                hiss.bands[i] + preGain + eq[i].boost + FITTING.postGainDb + 3 + room.offset > hearing[i].thresholdSpl - 3);
            // Schwelle knapp über dem Rauschen, gemessen vor dem PreGain, also + PreGain. Beispiel: -80 + 14 + 8 = -58 dBFS
            const wanted = level + preGain + FITTING.expAboveHissDb;
            expDb = audible ? Math.min(wanted, highestExpDb) : null;
            hissInfo = { level, audible, limited: wanted > highestExpDb };
        }
        const expThreshold = expDb === null ? COMP_LIMITS.expMin : Math.round(clamp(expDb, COMP_LIMITS.expMin, threshold));
        return { expThreshold, threshold, ratio, loss, boost, comfort, hiss: hissInfo, expOn: expDb !== null };
    });
    return { compEnabled: bands.some(band => band.ratio > 1), expEnabled: bands.some(band => band.expOn), bands };
}
