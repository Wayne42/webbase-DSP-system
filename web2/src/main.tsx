import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setupIonicReact } from '@ionic/react';

import App from './App';
import { initTheme } from './theme/theme';
import { ble } from './services/ble';
// Abgleich mit dem ESP32 (lädt beim Verbinden, sendet jede Änderung) – muss einmal geladen werden
import './services/dsp-sync';

// Ionic-Grundstil (Pflicht)
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
// Hilfsklassen (ion-padding, ion-text-center, ...)
import '@ionic/react/css/padding.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
// eigenes Farbprofil (hell + dunkel, ersetzt Ionics Dark-Palette)
import './theme/variables.css';
// Verläufe und Körnung
import './theme/surfaces.css';
// wiederverwendbare Bedienelemente (Regler, Kacheln, Hinweise)
import './components/controls.css';

// mode 'md': überall Android-Optik (Material Design), auch am PC.
setupIonicReact({ mode: 'md' });

// Hell/Dunkel anwenden, bevor etwas gezeichnet wird (kein kurzes Aufblitzen der falschen Farben)
initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Früher gewähltes Gerät still wieder verbinden (ohne Auswahl-Dialog, wenn der Browser das erlaubt)
void ble.restore();
