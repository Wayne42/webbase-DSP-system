// Meldet Fehler beim Abgleich mit dem ESP32 (z. B. "Fehler: Argument … fehlt") unten als kurzen Hinweis.
// Einmal in App eingehängt, gilt für alle Bildschirme.
import { useEffect } from 'react';
import { useIonToast } from '@ionic/react';
import { warningOutline } from 'ionicons/icons';

import { useStore } from '../services/store';
import { sync } from '../services/dsp-sync';

export default function SyncMessages() {
  const error = useStore(sync, (s) => s.error);
  const [show] = useIonToast();

  useEffect(() => {
    if (!error) return;
    void show({ message: `Lautsprecher: ${error.message}`, duration: 4000, position: 'top', color: 'danger', icon: warningOutline });
  }, [error, show]);

  return null;
}
