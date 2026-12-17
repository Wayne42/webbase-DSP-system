// Hinweis oben auf den Einstellungs-Seiten: nicht verbunden / Einstellungen werden geladen.
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { bluetoothOutline } from 'ionicons/icons';

import { ble, useBleStatus } from '../services/ble';
import { sync } from '../services/dsp-sync';
import { useStore } from '../services/store';

export default function ConnectionBanner() {
  const status = useBleStatus();
  const loading = useStore(sync, (s) => s.loading);

  if (status.state === 'connected') {
    return loading ? (
      <div className="banner banner-info">
        <IonSpinner name="dots" />
        <span>Lade die Einstellungen vom Lautsprecher …</span>
      </div>
    ) : null;
  }
  if (status.state === 'unsupported') return null;

  return (
    <div className="banner banner-info">
      <IonIcon icon={bluetoothOutline} />
      <span>Nicht verbunden – Änderungen sind nur eine Vorschau. Beim Verbinden werden die Werte des Lautsprechers geladen.</span>
      <IonButton size="small" fill="clear" onClick={() => void ble.connect()} disabled={status.state !== 'idle'}>
        Verbinden
      </IonButton>
    </div>
  );
}
