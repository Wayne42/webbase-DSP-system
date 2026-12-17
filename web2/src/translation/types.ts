// Schnittstelle einer ÜBERSETZUNGS-VARIANTE: macht aus Nutzer-Eingaben DSP-Einstellungen.
//
// Eine Variante bekommt die Eingaben und die aktuellen DSP-Einstellungen und gibt die NEUEN
// DSP-Einstellungen zurück (ganzes Objekt; was sie nicht ändern will, übernimmt sie aus "current").
// Gesendet wird automatisch nur, was sich geändert hat (services/dsp-sync.ts) – eine Variante
// spricht NIE selbst mit dem ESP32 und hat keine Oberfläche. Reine Rechnung, gut testbar.
//
// Neue Variante: translation/vorlage.ts kopieren, umbenennen, in translation/index.ts eintragen.
import type { CalibrationState } from '../calibration/store';
import type { DspSettings } from '../settings/dsp-store';
import type { SimpleSettings } from '../settings/simple-store';

export interface Translation {
  /** eindeutig, wird im Browser gespeichert (nicht ändern, sobald benutzt) */
  id: string;
  /** Name in der Auswahl */
  name: string;
  /** ein, zwei Sätze: was macht diese Variante anders? */
  description: string;

  /**
   * Bildschirm "Einfach": Regler "Leise/Laute Geräusche" und "Störgeräusch ausblenden".
   * Wird bei jeder Änderung dort aufgerufen. ("Ton aus" und "Original hören" gehen direkt, nicht hierüber.)
   */
  simple(input: SimpleSettings, current: DspSettings): DspSettings;

  /**
   * Kalibrierung, Schritt "Stille": wird bei jeder Reglerbewegung aufgerufen, damit man das Ausblenden
   * sofort hört. threshold = Reglerwert in dBFS, undefined = Expander aus ("Ich höre kein Störgeräusch").
   */
  expanderStep(threshold: number | undefined, current: DspSettings): DspSettings;

  /**
   * Kalibrierung, "Übernehmen" am Ende (und die Vorschau im Ergebnis): alle Messwerte → DSP.
   * state.levels: leiseste/lauteste angenehme Lautstärke je Frequenz (dBFS), "noise" = Rauschen
   * state.mic:    Mikrofon-Messungen je Frequenz (leise/mittel/laut)
   * state.expander: Schwelle aus dem Schritt "Stille"
   */
  calibration(state: CalibrationState, current: DspSettings): DspSettings;
}
