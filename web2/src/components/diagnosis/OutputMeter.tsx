// Ausgangspegel L/R als waagerechte Balken (−72 … 0 dBFS).
// Einheit "Rohwert": der DSP liefert hier die Leistung (linear, 1 = 0 dBFS), also 10^(dBFS/10).
import { IonIcon } from '@ionic/react';
import { warningOutline } from 'ionicons/icons';

import { DIAGNOSIS } from '../../config';
import type { Channel, Unit } from '../../diagnosis/store';
import { num } from '../advanced/format';

interface Props {
  out: Record<Channel, number> | null;
  unit: Unit;
  splOffset: number | null;
}

const MIN = DIAGNOSIS.meterMinDb;
const TICKS = [-60, -48, -36, -24, -12, 0];

function valueText(db: number, unit: Unit, splOffset: number | null): string {
  if (db <= MIN) return unit === 'raw' ? '0' : `unter ${MIN} dBFS`;
  if (unit === 'raw') return (10 ** (db / 10)).toExponential(2).replace('.', ',');
  if (unit === 'spl' && splOffset !== null) return `${num(db + splOffset)} dB`;
  return `${num(db, 1)} dBFS`;
}

export default function OutputMeter({ out, unit, splOffset }: Props) {
  return (
    <div className="out-meter">
      {(['L', 'R'] as Channel[]).map((ch) => {
        const db = out ? out[ch] : -Infinity;
        const pct = Math.max(0, Math.min(1, (db - MIN) / -MIN)) * 100;
        const hot = db > -3;
        return (
          <div key={ch} className="out-row">
            <span className="out-ch">{ch}</span>
            <div className="out-track" role="meter" aria-label={`Ausgangspegel ${ch}`} aria-valuemin={MIN} aria-valuemax={0} aria-valuenow={Math.round(Math.max(db, MIN))}>
              <div className={`out-fill ${hot ? 'hot' : ''}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="out-value">
              {hot && <IonIcon icon={warningOutline} aria-label="nahe Vollaussteuerung" />}
              {out ? valueText(db, unit, splOffset) : '–'}
            </span>
          </div>
        );
      })}
      <div className="out-scale" aria-hidden="true">
        <span className="out-ch" />
        <div className="out-ticks">
          {TICKS.map((t) => (
            <span key={t} style={{ left: `${((t - MIN) / -MIN) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <span className="out-value muted">dBFS</span>
      </div>
    </div>
  );
}
