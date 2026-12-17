// Messtabelle vom Einmessen (Schritt "Mikrofon" der Kalibrierung): je Frequenz drei Töne
// (leise / mittel / laut), was abgespielt wurde und was das Mikrofon gemessen hat.
// Steigt das Mikrofon genauso wie der abgespielte Pegel (Differenz gleich), ist die Messung stimmig.
import { CALIBRATION } from '../../config';
import { micPlan } from '../../calibration/mic-plan';
import { levelKey } from '../../calibration/steps';
import type { CalibrationState, MicLevel } from '../../calibration/store';
import { hz, num } from '../advanced/format';

const LEVELS: { key: MicLevel; label: string }[] = [
  { key: 'min', label: 'leise' },
  { key: 'mid', label: 'mittel' },
  { key: 'max', label: 'laut' },
];

export default function CalTable({ cal }: { cal: CalibrationState }) {
  const freqs = [...CALIBRATION.frequencies].sort((a, b) => a - b);
  const measured = freqs.filter((f) => cal.mic[f] && Object.values(cal.mic[f]).some((v) => v !== undefined));

  if (!measured.length) {
    return <p className="muted small">Noch keine Messung. Unter „Kalibrierung“ → „Mikrofon“ einmessen.</p>;
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Frequenz</th>
            {LEVELS.map((l) => (
              <th key={l.key}>
                {l.label}
                <small>gespielt → Mikro</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {freqs.map((f) => {
            const plan = micPlan(cal.levels[levelKey(f)], f);
            return (
              <tr key={f}>
                <th>{hz(f)}</th>
                {LEVELS.map(({ key }) => {
                  const mic = cal.mic[f]?.[key];
                  return (
                    <td key={key}>
                      {num(plan[key])} → {mic === undefined ? <span className="muted">–</span> : num(mic, 1)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Alle Werte in dBFS. Gilt, solange Verstärker und Hörplatz gleich bleiben.</p>
    </div>
  );
}
