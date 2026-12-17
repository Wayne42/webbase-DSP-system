// VORLAGE für eine eigene Übersetzungs-Variante.
//
// So geht's:
//   1. Datei kopieren, z. B. nach translation/meine-variante.ts
//   2. id, name, description anpassen (id nie mehr ändern, sobald benutzt – sie wird im Browser gespeichert)
//   3. In translation/index.ts in die Liste VARIANTS eintragen → erscheint in der Auswahl
//      (Kalibrierung → Ergebnis). Die gewählte Variante gilt auch für "Einfach".
//   4. Rechnen: aus den Eingaben ein NEUES DspSettings-Objekt bauen. Nicht "current" verändern,
//      sondern kopieren ({ ...current, preGainDb: 6 }). Gesendet wird automatisch nur, was sich ändert.
//
// Was steht wo?
//   DspSettings (settings/dsp-store.ts): preGainDb, postGainDb, muted, limiter {enabled, thresholdDb},
//     comp {compEnabled, expEnabled, bands[4] {expThreshold, threshold, ratio}}, filters[8] {freq, gain, q, bypass}
//   Grenzen: ADVANCED in config.ts (z. B. Ratio 1…10, Schwellen −90…0 dBFS, Filter-Gain ±20 dB am Regler)
//   Kompressor-Bänder: ADVANCED.compBands (bis 700 Hz, 0,7–1,5 kHz, 1,5–3,5 kHz, ab 3,5 kHz) mit ihren Hörtest-Frequenzen (tests)
//   Hilfen: gainDb() in settings/compressor.ts (Kennlinie), totalDb() in settings/eq.ts (EQ-Kurve), levelKey() in calibration/steps.ts
//
// Diese Datei ist NICHT eingetragen und wird nicht benutzt.
import type { Translation } from './types';

export const vorlage: Translation = {
  id: 'vorlage',
  name: 'Vorlage',
  description: 'Ändert nichts – nur als Ausgangspunkt.',

  simple(input, current) {
    // Beispiel: Leise-Regler direkt als Pre Gain
    // return { ...current, preGainDb: input.gainSoftDb };
    void input;
    return current;
  },

  expanderStep(threshold, current) {
    // Beispiel: Expander in allen Bändern
    // if (threshold === undefined) return { ...current, comp: { ...current.comp, expEnabled: false } };
    // return { ...current, comp: { ...current.comp, expEnabled: true, bands: current.comp.bands.map((b) => ({ ...b, expThreshold: threshold })) } };
    void threshold;
    return current;
  },

  calibration(state, current) {
    // Beispiel: Filter 1 auf 1 kHz mit +3 dB
    // const filters = current.filters.map((f, i) => (i === 0 ? { freq: 1000, gain: 3, q: 1.4, bypass: false } : f));
    // return { ...current, filters };
    void state;
    return current;
  },
};
