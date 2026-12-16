// Frequenz-Leiste im Ton-Test: zeigt, welche Töne erledigt sind; Antippen springt zur Frequenz (Wiederholen).
import { IonIcon } from '@ionic/react';
import { checkmark } from 'ionicons/icons';

import { CALIBRATION } from '../../config';
import { formatFreq, stepIndex } from '../../calibration/steps';
import { goTo, type Range } from '../../calibration/store';

interface Props {
  current: number;
  levels: Record<string, Range>;
  reached: number;
}

const isDone = (r: Range | undefined) => !!r && (r.inaudible || (r.min !== undefined && r.max !== undefined));

export default function FreqChips({ current, levels, reached }: Props) {
  return (
    <div className="freq-chips" role="list" aria-label="Töne">
      {CALIBRATION.frequencies.map((f) => {
        const target = stepIndex(`tone-${f}-min`);
        const done = isDone(levels[f]);
        return (
          <button
            key={f}
            type="button"
            role="listitem"
            className={`freq-chip ${f === current ? 'current' : ''} ${done ? 'done' : ''}`}
            disabled={target > reached || f === current}
            onClick={() => goTo(target)}
          >
            {done && f !== current && <IonIcon icon={checkmark} />}
            {formatFreq(f)}
          </button>
        );
      })}
    </div>
  );
}
