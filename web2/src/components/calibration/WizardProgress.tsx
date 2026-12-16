// Fortschrittsleiste der Kalibrierung: 5 Gruppen. Erreichte Gruppen lassen sich antippen.
import { IonToolbar } from '@ionic/react';

import { GROUPS, STEPS, groupStart } from '../../calibration/steps';
import { goTo } from '../../calibration/store';

interface Props {
  index: number;
  reached: number;
}

export default function WizardProgress({ index, reached }: Props) {
  const current = STEPS[index].group;
  const currentPos = GROUPS.findIndex((g) => g.id === current);

  return (
    <IonToolbar className="wizard-progress-bar">
      <nav className="wizard-progress" aria-label="Fortschritt der Kalibrierung">
        {GROUPS.map((g, i) => {
          const start = groupStart(g.id);
          const reachable = start <= reached;
          const state = i < currentPos ? 'done' : i === currentPos ? 'current' : 'todo';
          return (
            <button
              key={g.id}
              type="button"
              className={`wizard-progress-item ${state}`}
              disabled={!reachable || i === currentPos}
              onClick={() => goTo(start)}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className="wizard-progress-bar-segment" />
              <span className="wizard-progress-label">{g.label}</span>
            </button>
          );
        })}
      </nav>
    </IonToolbar>
  );
}
