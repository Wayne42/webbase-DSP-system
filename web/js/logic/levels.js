// -------------------------------------
// Pegel-Rechnung in dB
// -------------------------------------

export const dbToLinear = db => Math.pow(10, db / 20);
export const powerToDb = power => (power > 0 ? 10 * Math.log10(power) : -Infinity);
export const dbToPower = db => (Number.isFinite(db) ? Math.pow(10, db / 10) : 0);

// Mittlere Leistung einer Liste von Leistungen in dB
export const meanPowerDb = powers => powerToDb(powers.reduce((a, b) => a + b, 0) / Math.max(1, powers.length));

// Pegel von L und R zu einem Gesamtpegel zusammenfassen (Leistungen addieren)
export function sumLevelsDb(left, right) {
    const power = [left, right]
        .map(Number)
        .filter(Number.isFinite)
        .reduce((sum, db) => sum + dbToPower(db), 0);
    return powerToDb(power);
}

// dBFS -> dB SPL mit der Kalibrierung { valid, offset }; null wenn nicht kalibriert oder kein Wert
export function dbfsToSpl(db, calibration) {
    return calibration && calibration.valid && Number.isFinite(db) ? db + calibration.offset : null;
}

// Farbe der Pegel-LED: 'black' (kein Signal), null (leise, grau), 'green', 'yellow', 'red'
export function ledColor(level) {
    if (!Number.isFinite(level)) return 'black';
    if (level <= -70) return null;
    if (level >= -4) return 'red';
    if (level >= -10) return 'yellow';
    if (level >= -40) return 'green';
    return null;
}
