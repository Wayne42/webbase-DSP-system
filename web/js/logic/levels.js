// -------------------------------------
// Pegel-Rechnung in dB: HIER ANFANGEN, wenn du die Rechnungen nachvollziehen willst.
//
// WAS IST dB?
//   dB ist ein Verhältnis auf einer logarithmischen Skala. Es gibt zwei gleichwertige Formeln:
//     aus der Amplitude a (Ausschlag des Signals):  dB = 20 * log10(a)
//     aus der Leistung  P (Mittelwert von a²):      dB = 10 * log10(P)
//   Beide ergeben dasselbe, denn P = a² und log10(a²) = 2 * log10(a). Daher einmal 20 und einmal 10.
//   Merkwerte:  +6 dB = doppelte Amplitude,  +3 dB = doppelte Leistung,  +10 dB klingt etwa doppelt so laut
//   Verstärkungen hintereinander (PreGain, EQ, ...) werden in dB einfach ADDIERT.
//
// WELCHE dB GIBT ES HIER?
//   dBFS      Pegel im DSP. 0 dBFS = Zahlenwert 1,0. Musik ist leiser, die Werte sind also negativ.
//             Gemeint ist der RMS-Wert (Wurzel aus der mittleren Leistung), außer es steht "Spitze" dabei.
//             Ein Sinus mit Spitze 1,0 hat RMS 1/√2, also -3 dBFS.
//   dB SPL    Schalldruck am Hörplatz. 0 dB SPL ist etwa die Hörschwelle bei 1 kHz, Sprache liegt bei etwa 60.
//   dB        ohne Zusatz: eine Änderung oder Verstärkung, z. B. "EQ +6 dB".
//   Rohwert   Zahl aus dem Speicher des DSP, noch gar kein dB (siehe dsp-levels.js).
//
// DER WEG EINES WERTS (Datei = dort steht die Herleitung)
//   Rohwert im DSP --dsp-levels.js--> dBFS --calibration.js--> dB SPL --benefit.js--> "so viel hörst du"
//   Hörtest: hearing-test.js (Schwelle in dBFS) --fitting.js--> PreGain, EQ, Kompressor, Expander
//   EQ-Wünsche --eq-design.js--> Filter --firmware/src/DSPSignals.cpp--> Koeffizienten im DSP
//   Kompressor --compressor.js (Anzeige) und firmware/src/IO.cpp, Compressor::gainDb (DSP)
//   Alle Zahlen zum Einstellen stehen in js/config.js, mit Angabe, woher sie kommen.
// -------------------------------------

// dB -> Amplitude. Umkehrung von dB = 20 * log10(a). Beispiel: -6 dB -> 0,5; -20 dB -> 0,1
export const dbToLinear = db => Math.pow(10, db / 20);

// Leistung -> dB. Beispiel: 0,01 -> -20 dB. Leistung 0 ist Stille, der Logarithmus davon ist -unendlich.
export const powerToDb = power => (power > 0 ? 10 * Math.log10(power) : -Infinity);

// dB -> Leistung. Umkehrung von dB = 10 * log10(P). Kein Wert oder Stille zählt als Leistung 0.
export const dbToPower = db => (Number.isFinite(db) ? Math.pow(10, db / 10) : 0);

// Mittlere Leistung einer Liste von Leistungen, Ergebnis in dB
// Warum nicht einfach die dB-Werte mitteln? Physikalisch mitteln sich Leistungen, nicht ihre Logarithmen.
// Beispiel: -20 und -30 dB -> Leistungen 0,01 und 0,001 -> Mittel 0,0055 -> -22,6 dB (und nicht -25 dB).
export const meanPowerDb = powers => powerToDb(powers.reduce((a, b) => a + b, 0) / Math.max(1, powers.length));

// Pegel von L und R zu einem Gesamtpegel zusammenfassen:  L+R = 10 * log10(10^(L/10) + 10^(R/10))
// Warum Leistungen addieren? Zwei Lautsprecher im Raum treffen mit zufälliger Phase am Ohr ein, dabei addieren sich
// im Mittel die Leistungen. Zwei gleich laute Kanäle sind also 3 dB lauter als einer, nicht doppelt so viele dB.
// Beispiel: -20 und -20 -> -17 dB;  -20 und -30 -> -19,6 dB (der leisere ändert kaum etwas).
export function sumLevelsDb(left, right) {
    const power = [left, right]
        .map(Number)
        .filter(Number.isFinite)
        .reduce((sum, db) => sum + dbToPower(db), 0);
    return powerToDb(power);
}

// dBFS (L+R) -> dB SPL:  SPL = dBFS + offset. Warum eine Addition genügt, steht in calibration.js.
// null, wenn nicht kalibriert oder kein Wert
export function dbfsToSpl(db, calibration) {
    return calibration && calibration.valid && Number.isFinite(db) ? db + calibration.offset : null;
}

// Farbe der Pegel-LED: 'black' (kein Signal), null (leise, grau), 'green', 'yellow', 'red'
// Die Grenzen sind nur Anzeige und frei wählbar. Rot ab -4 dBFS, weil der Limiter ab -3 dBFS eingreift.
export function ledColor(level) {
    if (!Number.isFinite(level)) return 'black';
    if (level <= -70) return null;
    if (level >= -4) return 'red';
    if (level >= -10) return 'yellow';
    if (level >= -40) return 'green';
    return null;
}
