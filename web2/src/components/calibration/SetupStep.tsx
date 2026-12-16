// Schritt 1b: Lautsprecher einrichten. Checkliste zum Abhaken, nur der Reihe nach (Sicherheit: erst den
// Lautsprecher leise stellen, dann Quelle und Gerät aufdrehen, dann Lautsprecher nachregeln).
// Erst wenn alles erledigt ist, geht es weiter.
import { IonCheckbox, IonIcon, IonItem, IonLabel, IonList } from '@ionic/react';
import { chevronForward, laptopOutline, musicalNotesOutline, volumeLowOutline } from 'ionicons/icons';

import { setSetupCheck } from '../../calibration/store';

export const SETUP_CHECKS = [
  { id: 'speakerLow', title: 'Lautsprecher zuerst ganz leise', text: 'Am Lautsprecher bzw. Verstärker ganz leise drehen – so kommt gleich kein plötzlich lautes Geräusch.' },
  { id: 'source', title: 'Podcast oder Musik abspielen', text: 'Am besten etwas mit Sprache, z. B. einen Podcast.' },
  { id: 'app', title: 'Quelle auf volle Lautstärke', text: 'Den Lautstärkeregler im Podcast- oder Musikprogramm ganz aufdrehen.' },
  { id: 'device', title: 'Gerät auf volle Lautstärke', text: 'Fernseher, Laptop oder Handy, das den Ton liefert, ebenfalls ganz aufdrehen.' },
  { id: 'speaker', title: 'Lautsprecher nachregeln', text: 'Jetzt am Lautsprecher langsam lauter drehen, bis es gerade angenehm zu hören ist – so leise wie möglich.' },
  { id: 'keep', title: 'Danach nichts mehr verstellen', text: 'Alle Lautstärken bleiben bis zum Ende der Kalibrierung so.' },
] as const;

/** Signalweg als Bild: Quelle → Gerät → Lautsprecher */
const CHAIN = [
  { icon: musicalNotesOutline, label: 'Quelle', value: 'voll' },
  { icon: laptopOutline, label: 'Gerät', value: 'voll' },
  { icon: volumeLowOutline, label: 'Lautsprecher', value: 'leise' },
];

export default function SetupStep({ checks }: { checks: Record<string, boolean> }) {
  return (
    <div className="step">
      <p className="step-overline">Vorbereitung</p>
      <h2 className="step-title">Lautsprecher einrichten</h2>
      <p className="step-lead">
        Damit die Messung stimmt, kommt das Signal in voller Stärke an – geregelt wird nur am Lautsprecher. Bitte
        der Reihe nach abhaken.
      </p>

      <div className="chain" aria-hidden="true">
        {CHAIN.map((c, i) => (
          <div key={c.label} className="chain-part">
            {i > 0 && <IonIcon icon={chevronForward} className="chain-arrow" />}
            <div className={`chain-node ${c.value === 'leise' ? 'chain-node-low' : ''}`}>
              <IonIcon icon={c.icon} />
              <span className="chain-label">{c.label}</span>
              <span className="chain-value">{c.value}</span>
            </div>
          </div>
        ))}
      </div>

      <IonList className="checklist" lines="none">
        {SETUP_CHECKS.map((c, i) => {
          // nur der Reihe nach: ein Punkt ist erst frei, wenn alle davor abgehakt sind
          const locked = SETUP_CHECKS.slice(0, i).some((prev) => !checks[prev.id]);
          const toggle = (checked: boolean) => {
            setSetupCheck(c.id, checked);
            // Haken entfernt → alle späteren auch (sie bauen darauf auf)
            if (!checked) SETUP_CHECKS.slice(i + 1).forEach((later) => setSetupCheck(later.id, false));
          };
          return (
            <IonItem key={c.id} className={`${checks[c.id] ? 'checked' : ''} ${locked ? 'locked' : ''}`} disabled={locked}>
              <span slot="start" className="check-number">{i + 1}</span>
              <IonLabel className="ion-text-wrap" onClick={() => !locked && toggle(!checks[c.id])}>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </IonLabel>
              <IonCheckbox
                slot="end"
                checked={!!checks[c.id]}
                disabled={locked}
                onIonChange={(e) => toggle(e.detail.checked)}
                aria-label={c.title}
              />
            </IonItem>
          );
        })}
      </IonList>
    </div>
  );
}
