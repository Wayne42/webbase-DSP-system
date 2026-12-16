// Fußleiste der Kalibrierung: Zurück / Weiter (immer an derselben Stelle).
import { IonButton, IonIcon, IonToolbar } from '@ionic/react';
import { arrowBack, arrowForward } from 'ionicons/icons';

interface Props {
  onBack?: () => void;
  onNext?: () => void;
  /** Weiter gesperrt (z. B. Wert noch nicht eingestellt) */
  nextDisabled?: boolean;
  nextLabel?: string;
  /** kleiner Hinweis über den Knöpfen, z. B. warum Weiter gesperrt ist */
  hint?: string;
}

export default function WizardFooter({ onBack, onNext, nextDisabled, nextLabel = 'Weiter', hint }: Props) {
  return (
    <IonToolbar className="wizard-footer">
      {hint && <p className="wizard-footer-hint">{hint}</p>}
      <div className="wizard-footer-buttons">
        <IonButton fill="clear" color="medium" onClick={onBack} disabled={!onBack}>
          <IonIcon slot="start" icon={arrowBack} />
          Zurück
        </IonButton>
        {onNext && (
          <IonButton shape="round" onClick={onNext} disabled={nextDisabled}>
            {nextLabel}
            <IonIcon slot="end" icon={arrowForward} />
          </IonButton>
        )}
      </div>
    </IonToolbar>
  );
}
