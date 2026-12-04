// -------------------------------------
// Rohwerte aus dem DSP -> dBFS. Der DSP speichert Pegel auf zwei verschiedene Arten:
//
// 1. AUSGANGSPEGEL (Blöcke Ch1_Meter / Ch2_Meter): roh = mittlere Leistung P
//      dBFS = 10 * log10(roh)
//      Beispiel: 0,00000447 -> -53,5 dBFS
//      Der kleinste Wert ist 1 / 2^24. Alles unter etwa -72 dBFS wird deshalb 0 und erscheint als "unter -72 dBFS".
//
// 2. BANDPEGEL (Diagnose-Blöcke, "Level Detector Designer", Speicherwert _RTA_Out): roh = log2(P) + 30
//      Die Zahl ist schon logarithmisch, aber zur Basis 2 (rechnet der DSP schneller) und um 30 verschoben.
//      umgestellt:  P = 2^(roh - 30)
//      in dB:       dBFS = 10 * log10(2^(roh - 30)) = 10 * log10(2) * (roh - 30) = 3,0103 * (roh - 30)
//      Beispiel: 12,228 -> 3,0103 * (-17,772) = -53,5 dBFS.  roh 30 ist 0 dBFS, 1,0 mehr ist doppelte Leistung (+3 dB).
//
// WOHER KOMMT FORMEL 2? Sie ist nirgends dokumentiert, sondern am Gerät gemessen (04.12.2026, Ton mit 1 kHz):
//      Ausgangspegel -53,5 dBFS  bei roh 12,228 (Formel: -53,5)
//      Ausgangspegel -58,8 dBFS  bei roh 10,481 (Formel: -58,8)
// Gegenprobe mit den Nachbarbändern: Jedes Band besteht aus 3 gleichen Bandpässen hintereinander. Das 500-Hz-Band dämpft 1 kHz
// laut Koeffizienten um 3 * 7,41 = 22,2 dB, gemessen: (14,551 - 7,168) * 3,0103 = 22,2 dB.
// Nach einer Änderung der Blöcke in SigmaStudio so nachprüfen: nur einen 1-kHz-Ton abspielen und in der Diagnose
// "1 kHz, nachher" in dBFS mit dem Ausgangspegel vergleichen.
// -------------------------------------

import { powerToDb } from './levels.js';

const DB_PER_STEP = 10 * Math.log10(2); // 3,0103 dB je 1,0 im Rohwert
const RAW_AT_0_DBFS = 30;

export const bandRawToDb = raw => DB_PER_STEP * (raw - RAW_AT_0_DBFS);
// Umkehrung, um Grenzen in dBFS in ein Diagramm mit Rohwerten zu zeichnen
export const dbToBandRaw = db => db / DB_PER_STEP + RAW_AT_0_DBFS;

// Messwerte aus decodeMeter() um die Pegel in dBFS ergänzen
export function addLevels(data) {
    const { raw } = data;
    const Rta = Object.fromEntries(Object.entries(raw.Rta).map(([block, values]) => [block, values.map(bandRawToDb)]));
    return { ...data, Left: powerToDb(raw.Left), Right: powerToDb(raw.Right), Rta };
}
