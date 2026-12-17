// Umrechnungen der Diagnose-Werte. Stand der ALTEN Firmware (am Gerät gemessen 04.12.2026, siehe CLAUDE.md
// und web/js/logic/dsp-levels.js) – kann sich mit der neuen API noch ändern, dann nur hier anpassen.
//
// Bandpegel (_RTA_Out):  roh = log2(Leistung) + 30   →   dBFS = 10·log10(2) · (roh − 30) = 3,0103 · (roh − 30)
//   Beispiel: roh 20 → 3,0103 · (−10) = −30,1 dBFS.  roh 30 → 0 dBFS (Vollaussteuerung).
// Testsignale: Pegel sind RMS in dBFS. Unabhängige Signale addieren sich als Leistung.
import type { SignalType, TestSignal } from './store';

const DB_PER_LOG2 = 10 * Math.log10(2); // 3,0103

export const rawToDbfs = (raw: number) => DB_PER_LOG2 * (raw - 30);
export const dbfsToRaw = (dbfs: number) => dbfs / DB_PER_LOG2 + 30;

/** Leistungen addieren: 10·log10(Σ 10^(L/10)). Beispiel: −20 und −20 dBFS → −17 dBFS. */
export function powerSum(levelsDb: number[]): number {
  const p = levelsDb.reduce((sum, l) => sum + 10 ** (l / 10), 0);
  return p > 0 ? 10 * Math.log10(p) : -Infinity;
}

// Spitze / RMS je Signalart (aus der alten Oberfläche, web/js/logic/signals.js):
//   Ton √2 (Sinusform), weißes Rauschen ≈ 1,8, rosa Rauschen und Rauschband vorsichtig 4 (12 dB)
export const SIGNAL_TYPES: Record<SignalType, { label: string; hasFreq: boolean; crest: number }> = {
  sine: { label: 'Ton', hasFreq: true, crest: Math.SQRT2 },
  band: { label: 'Rauschband', hasFreq: true, crest: 4 },
  pink: { label: 'Rosa Rauschen', hasFreq: false, crest: 4 },
  white: { label: 'Weißes Rauschen', hasFreq: false, crest: 1.8 },
};

/**
 * Alle laufenden Signale zusammen: Gesamtpegel (RMS, dBFS) und ob die Spitzen über 0 dBFS gehen können.
 * Töne: Spitzen können sich voll addieren. Rauschen: Spitzen addieren sich als Leistung.
 */
export function sumSignals(signals: TestSignal[]): { rmsDb: number; clipping: boolean } {
  const lin = (db: number) => 10 ** (db / 20);
  const tones = signals.filter((s) => s.type === 'sine');
  const noises = signals.filter((s) => s.type !== 'sine');
  const tonePeak = tones.reduce((sum, s) => sum + lin(s.level) * SIGNAL_TYPES.sine.crest, 0);
  const noisePeak = Math.sqrt(noises.reduce((sum, s) => sum + (lin(s.level) * SIGNAL_TYPES[s.type].crest) ** 2, 0));
  return { rmsDb: powerSum(signals.map((s) => s.level)), clipping: tonePeak + noisePeak > 1 };
}
