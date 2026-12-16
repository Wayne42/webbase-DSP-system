// ===========================================================================================
// DEMO / PLATZHALTER – wird ersetzt, sobald die ESP32-Befehle feststehen.
// Hier wird alles vorgetäuscht, was später echt passiert, damit sich der Ablauf durchklicken lässt:
//   - Mikrofon-Messung (Zufallswerte statt echter Aufnahme)
//   - Mikrofon-Pegelanzeige
//   - EQ-Kurve (einfache Platzhalter-Rechnung, NICHT die echte Formel)
// Alle anderen Dateien der Kalibrierung sind nur Oberfläche und bleiben.
// ===========================================================================================
import { CALIBRATION } from '../config';
import type { CalibrationState, MicLevel } from './store';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Täuscht eine Messung vor: Ton mit playDbfs abspielen, aufnehmen, Mikrofonpegel liefern (dBFS).
 * Demo-Annahme: das Mikrofon misst 25 dB leiser als abgespielt, Höhen etwas leiser.
 */
export async function demoMeasureMic(freq: number, _level: MicLevel, playDbfs: number, signal: AbortSignal): Promise<number> {
  await sleep(700);
  if (signal.aborted) throw new DOMException('abgebrochen', 'AbortError');
  const tilt = freq >= 4000 ? -4 : freq <= 250 ? -2 : 0; // Handy-Mikrofon: Höhen etwas leiser
  return Math.round((playDbfs - 25 + tilt + (Math.random() * 4 - 2)) * 10) / 10;
}

/** Täuscht den momentanen Mikrofonpegel vor (0 … 1) */
export function demoMicLevel(active: boolean): number {
  return active ? 0.45 + Math.random() * 0.35 : Math.random() * 0.08;
}

/**
 * PLATZHALTER-EQ: Anhebung dort, wo der leiseste angenehme Wert über dem Durchschnitt aller
 * Frequenzen liegt (= dort hört man schlechter), höchstens 15 dB. Die echte Berechnung kommt später.
 */
export function demoEqCurve(state: CalibrationState): { freq: number; gainDb: number }[] {
  const mins = CALIBRATION.frequencies
    .map((f) => state.levels[f]?.min)
    .filter((v): v is number => v !== undefined);
  const average = mins.length ? mins.reduce((a, b) => a + b, 0) / mins.length : 0;
  return [...CALIBRATION.frequencies]
    .sort((a, b) => a - b)
    .map((freq) => {
      const r = state.levels[freq];
      const min = r?.inaudible ? CALIBRATION.levelMaxDb : r?.min;
      const gain = min === undefined ? 0 : Math.max(0, Math.min(15, min - average));
      return { freq, gainDb: Math.round(gain * 10) / 10 };
    });
}
