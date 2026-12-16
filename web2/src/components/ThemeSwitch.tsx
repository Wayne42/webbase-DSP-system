// Umschalter Automatisch / Hell / Dunkel (im Seitenmenü).
import { IonIcon, IonLabel, IonSegment, IonSegmentButton } from '@ionic/react';
import { contrastOutline, moonOutline, sunnyOutline } from 'ionicons/icons';

import { useThemeMode, type ThemeMode } from '../theme/theme';

const OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'auto', label: 'Auto', icon: contrastOutline },
  { value: 'light', label: 'Hell', icon: sunnyOutline },
  { value: 'dark', label: 'Dunkel', icon: moonOutline },
];

export default function ThemeSwitch() {
  const [mode, setMode] = useThemeMode();

  return (
    <IonSegment
      className="theme-switch"
      value={mode}
      onIonChange={(e) => setMode(e.detail.value as ThemeMode)}
    >
      {OPTIONS.map((o) => (
        <IonSegmentButton key={o.value} value={o.value} layout="icon-top">
          <IonIcon icon={o.icon} aria-hidden="true" />
          <IonLabel>{o.label}</IonLabel>
        </IonSegmentButton>
      ))}
    </IonSegment>
  );
}
