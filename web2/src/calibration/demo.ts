// ===========================================================================================
// DEMO / PLATZHALTER – wird ersetzt, sobald die Mikrofon-Aufnahme eingebaut ist.
// Vorgetäuscht wird nur noch:
//   - Mikrofon-Messung (Zufallswerte statt echter Aufnahme; der Ton selbst kommt echt aus dem DSP)
//   - Mikrofon-Pegelanzeige
// Die EQ-Berechnung macht die gewählte Übersetzungs-Variante (translation/).
// ===========================================================================================
import type { MicLevel } from './store';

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
