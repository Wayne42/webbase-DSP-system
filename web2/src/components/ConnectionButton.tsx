// Bluetooth-Knopf oben rechts in jeder Seite.
//   nicht verbunden → Tippen verbindet (beim ersten Mal öffnet Chrome die Geräteauswahl)
//   verbindet       → Kreisel
//   verbunden       → Tippen öffnet: Verbindung testen, Trennen
import { IonButton, IonIcon, IonSpinner, useIonActionSheet, useIonToast } from '@ionic/react';
import { bluetooth, bluetoothOutline, closeCircleOutline, pulseOutline } from 'ionicons/icons';

import { ble, useBleStatus } from '../services/ble';
import { measureConnection } from '../services/ble/speed-test';

export default function ConnectionButton() {
  const status = useBleStatus();
  const [showSheet] = useIonActionSheet();
  const [showToast] = useIonToast();

  const toast = (message: string, color?: string) =>
    showToast({ message, duration: 3500, position: 'top', color });

  async function runSpeedTest() {
    toast('Messe Verbindung …');
    try {
      const r = await measureConnection(ble);
      toast(`Antwortzeit ${r.medianMs} ms (beste ${r.minMs} ms) · ${r.perSecond} Befehle/s`, 'success');
    } catch (err) {
      toast(`Test fehlgeschlagen: ${(err as Error).message}`, 'danger');
    }
  }

  function onClick() {
    switch (status.state) {
      case 'unsupported':
        toast(status.message ?? 'Kein Bluetooth im Browser', 'warning');
        return;
      case 'idle':
        void ble.connect().then(() => {
          const s = ble.status.get();
          if (s.state === 'idle' && s.message) toast(`Verbinden fehlgeschlagen: ${s.message}`, 'danger');
        });
        return;
      case 'reconnecting':
      case 'connecting':
        return;
      case 'connected':
        void showSheet({
          header: `Verbunden mit ${status.deviceName ?? 'ESP32'}`,
          buttons: [
            { text: 'Verbindung testen', icon: pulseOutline, handler: () => void runSpeedTest() },
            { text: 'Trennen', icon: closeCircleOutline, role: 'destructive', handler: () => ble.disconnect() },
            { text: 'Abbrechen', role: 'cancel' },
          ],
        });
    }
  }

  const busy = status.state === 'connecting' || status.state === 'reconnecting';
  const connected = status.state === 'connected';
  const label = connected
    ? `Bluetooth verbunden mit ${status.deviceName ?? 'ESP32'}`
    : busy
      ? 'Bluetooth verbindet'
      : 'Per Bluetooth verbinden';

  return (
    <IonButton onClick={onClick} aria-label={label} title={label} className={`ble-button ble-${status.state}`}>
      {busy ? (
        <IonSpinner name="crescent" className="ble-spinner" />
      ) : (
        <IonIcon slot="icon-only" icon={connected ? bluetooth : bluetoothOutline} />
      )}
    </IonButton>
  );
}
