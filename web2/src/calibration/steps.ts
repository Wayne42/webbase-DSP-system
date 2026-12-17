// Ablauf der Kalibrierung: alle Bildschirme als flache Liste, gruppiert für die Fortschrittsleiste.
// Reihenfolge ändern / Schritt ergänzen = nur hier.
import { CALIBRATION } from '../config';

export type GroupId = 'prep' | 'quiet' | 'noise' | 'tones' | 'mic' | 'result';

/** Beschriftung der Fortschrittsleiste: kurz halten (6 Gruppen nebeneinander auf dem Handy) */
export const GROUPS: { id: GroupId; label: string }[] = [
  { id: 'prep', label: 'Start' },
  { id: 'quiet', label: 'Stille' },
  { id: 'noise', label: 'Rauschen' },
  { id: 'tones', label: 'Töne' },
  { id: 'mic', label: 'Mikrofon' },
  { id: 'result', label: 'Ergebnis' },
];

/** leiseste ("min") oder lauteste ("max") angenehme Lautstärke */
export type Bound = 'min' | 'max';

export type Step =
  | { id: string; group: 'prep'; kind: 'intro' }
  | { id: string; group: 'prep'; kind: 'setup' }
  /** Grundrauschen des Lautsprechers per Expander ausblenden; alle folgenden Tests bauen darauf auf */
  | { id: string; group: 'quiet'; kind: 'expander' }
  /** Regler-Schritt; freq null = Rauschen */
  | { id: string; group: 'noise' | 'tones'; kind: 'level'; freq: number | null; bound: Bound }
  | { id: string; group: 'mic'; kind: 'mic' }
  | { id: string; group: 'result'; kind: 'result' };

/** Schlüssel, unter dem die Grenzen gespeichert werden: "noise" oder die Frequenz */
export const levelKey = (freq: number | null) => (freq === null ? 'noise' : String(freq));

/** lautester Reglerwert: Rauschen (freq null) bzw. Ton */
export const levelMax = (freq: number | null) => (freq === null ? CALIBRATION.levelMaxDb.noise : CALIBRATION.levelMaxDb.tone);

function buildSteps(): Step[] {
  const steps: Step[] = [
    { id: 'intro', group: 'prep', kind: 'intro' },
    { id: 'setup', group: 'prep', kind: 'setup' },
    { id: 'expander', group: 'quiet', kind: 'expander' },
    { id: 'noise-min', group: 'noise', kind: 'level', freq: null, bound: 'min' },
    { id: 'noise-max', group: 'noise', kind: 'level', freq: null, bound: 'max' },
  ];
  for (const freq of CALIBRATION.frequencies) {
    steps.push({ id: `tone-${freq}-min`, group: 'tones', kind: 'level', freq, bound: 'min' });
    steps.push({ id: `tone-${freq}-max`, group: 'tones', kind: 'level', freq, bound: 'max' });
  }
  steps.push({ id: 'mic', group: 'mic', kind: 'mic' });
  steps.push({ id: 'result', group: 'result', kind: 'result' });
  return steps;
}

export const STEPS: Step[] = buildSteps();

export const stepIndex = (id: string) => STEPS.findIndex((s) => s.id === id);

/** erster Bildschirm einer Gruppe */
export const groupStart = (group: GroupId) => STEPS.findIndex((s) => s.group === group);

export function formatFreq(freq: number): string {
  return freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`;
}
