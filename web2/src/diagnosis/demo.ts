// ===========================================================================================
// DEMO / PLATZHALTER – wird ersetzt, sobald die Messwerte vom ESP32 kommen (API steht noch nicht fest).
// Täuscht die Diagnose-Messwerte vor, damit sich die Anzeige sinnvoll ausprobieren lässt:
//   vorher  = Eingang: sprachähnliches Spektrum, das langsam schwankt, plus laufende Testsignale
//   nachher = vorher → Pre Gain → Kompressor/Expander → EQ → Post Gain → Limiter → Ton aus
//             mit den Einstellungen aus "Erweitert" und "Zum Vergleich umgehen" (vereinfacht je Band)
// Alle Werte in dBFS. Die Oberfläche rechnet daraus Rohwerte bzw. dB am Hörplatz.
// ===========================================================================================
import { ADVANCED, DIAGNOSIS } from '../config';
import { gainDb } from '../settings/compressor';
import { dspSettings } from '../settings/dsp-store';
import { totalDb } from '../settings/eq';
import { simpleSettings } from '../settings/simple-store';
import { powerSum } from './levels';
import { diagnosis, type Channel, type TestSignal } from './store';

import type { Levels } from './live';

/** Demo: dB am Hörplatz = dBFS + dieser Wert (später aus der Kalibrierung je Band) */
export const DEMO_SPL_OFFSET = 100;

const BANDS = DIAGNOSIS.bands;
/** ruhige Sprache, grob nach Langzeitspektrum (dBFS je Band) */
const SPEECH = [-34, -32, -36, -42, -48, -53, -57];
const walk: Record<Channel, number[]> = { L: BANDS.map(() => 0), R: BANDS.map(() => -1) };

/** Anteil eines Testsignals im Band mit Mitte fb: wie die Diagnose-Bandpässe, eine Oktave daneben −22 dB */
function signalInBand(s: TestSignal, fb: number): number {
  if (s.type === 'pink') return s.level - 10; // gleiche Leistung je Oktave, ~10 Oktaven
  if (s.type === 'white') return s.level - 13 + 3 * Math.log2(fb / 1000); // steigt 3 dB je Oktave
  const octaves = Math.abs(Math.log2(s.freq / fb));
  return s.level - 22 * octaves - (s.type === 'band' ? 1 : 0);
}

/** eine vorgetäuschte Messung (ohne Glättung) */
export function demoMeasure(): Levels {
  const d = diagnosis.get();
  const dsp = dspSettings.get();
  const original = simpleSettings.get().bypass;
  const result: Levels = { pre: { L: [], R: [] }, post: { L: [], R: [] }, out: { L: -Infinity, R: -Infinity } };

  for (const ch of ['L', 'R'] as Channel[]) {
    const signals = d.signals.filter((s) => s.on && (d.signalChannel === 'LR' || d.signalChannel === ch));
    BANDS.forEach((fb, i) => {
      walk[ch][i] = Math.max(-8, Math.min(8, walk[ch][i] + (Math.random() - 0.5) * 3));
      const pre = powerSum([SPEECH[i] + walk[ch][i], -102, ...signals.map((s) => signalInBand(s, fb))]);

      let post = pre;
      if (!original) {
        // Kompressor-Band, zu dem diese Diagnose-Frequenz gehört
        const bandIndex = Math.max(0, ADVANCED.compBands.findIndex((b) => (b.tests as readonly number[]).includes(fb)));
        const band = dsp.comp.bands[bandIndex];
        const x = pre + dsp.preGainDb;
        const comp = gainDb(band, x, dsp.comp.compEnabled && !d.bypass.comp, dsp.comp.expEnabled && !d.bypass.exp);
        const eq = d.bypass.eq ? 0 : totalDb(dsp.filters, fb);
        post = x + comp + eq + dsp.postGainDb;
        const limit = d.bypass.limiter || !dsp.limiter.enabled ? Infinity : dsp.limiter.thresholdDb;
        post = Math.min(post, limit);
      }
      if (dsp.muted) post = -120;
      result.pre[ch].push(pre);
      result.post[ch].push(post);
    });
    result.out[ch] = powerSum(result.post[ch]);
  }
  return result;
}
