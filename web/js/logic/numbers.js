// -------------------------------------
// Zahlen: Eingaben prüfen (Komma oder Punkt), begrenzen, deutsch formatieren
// -------------------------------------

// Zahl mit optionalem Komma oder Punkt als Dezimaltrenner, z. B. "-3", "0,5", "1.4"
export function isValidNumber(text) {
    return /^-?\d+(?:[.,]\d+)?$/.test(String(text).trim());
}

// Text -> Zahl (Komma erlaubt), null wenn ungültig
export function parseNumber(text) {
    return isValidNumber(text) ? parseFloat(String(text).trim().replace(',', '.')) : null;
}

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// 1 Nachkommastelle, Komma, echtes Minuszeichen: -3.25 -> "−3,3"
export function formatDe(value, digits = 1) {
    return value.toFixed(digits).replace('.', ',').replace('-', '−');
}

// Rohwert aus dem DSP (8.24 Festkomma): kleine Werte mit allen Stellen
export function formatRaw(value) {
    return formatDe(value, Math.abs(value) < 0.01 ? 8 : 5);
}

// Ohne überflüssige Nullen: 2 -> "2", 2.5 -> "2,5" (für Eingabefelder)
export function formatCompact(value) {
    return `${Number(value.toFixed(1))}`.replace('.', ',');
}

// Mit Vorzeichen: 3 -> "+3,0 dB", -2 -> "−2,0 dB", 0 -> "0,0 dB"
export function formatDbChange(value) {
    return `${value > 0.05 ? '+' : ''}${formatDe(value)} dB`;
}

// Frequenz: 1100 -> "1,1 kHz", 250 -> "250 Hz"
export function formatFreq(freq) {
    return freq >= 1000 ? `${String(Math.round(freq / 100) / 10).replace('.', ',')} kHz` : `${Math.round(freq)} Hz`;
}

// Kurz für Achsen: 1100 -> "1.1k", 250 -> "250"
export function formatFreqShort(freq) {
    return freq >= 1000 ? `${Math.round(freq / 100) / 10}k` : `${Math.round(freq)}`;
}
