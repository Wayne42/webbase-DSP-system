// Liste der Übersetzungs-Varianten und die gewählte Variante (im Browser gespeichert).
// Neue Variante: in VARIANTS eintragen (siehe vorlage.ts). Die erste ist der Standard.
import type { CalibrationState } from '../calibration/store';
import { createStore, useStore } from '../services/store';
import { dspSettings } from '../settings/dsp-store';
import type { SimpleSettings } from '../settings/simple-store';
import { standard } from './standard';
import type { Translation } from './types';

export const VARIANTS: Translation[] = [standard];

const STORAGE_KEY = 'dsp2.translation';

const selectedId = createStore<string>(localStorage.getItem(STORAGE_KEY) ?? VARIANTS[0].id);
selectedId.subscribe(() => localStorage.setItem(STORAGE_KEY, selectedId.get()));

/** gewählte Variante (unbekannte id → erste) */
export function currentTranslation(): Translation {
  return VARIANTS.find((v) => v.id === selectedId.get()) ?? VARIANTS[0];
}

export function selectTranslation(id: string): void {
  selectedId.set(id);
}

export function useTranslation(): Translation {
  const id = useStore(selectedId);
  return VARIANTS.find((v) => v.id === id) ?? VARIANTS[0];
}

// ---------- Anwenden: Ergebnis in dspSettings → wird automatisch an den ESP32 gesendet ----------

export function applySimple(input: SimpleSettings): void {
  dspSettings.set(currentTranslation().simple(input, dspSettings.get()));
}

export function applyExpanderStep(threshold: number | undefined): void {
  dspSettings.set(currentTranslation().expanderStep(threshold, dspSettings.get()));
}

export function applyCalibration(state: CalibrationState): void {
  dspSettings.set(currentTranslation().calibration(state, dspSettings.get()));
}

export type { Translation };
