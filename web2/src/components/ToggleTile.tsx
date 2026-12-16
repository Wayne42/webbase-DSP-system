// Große Umschalt-Kachel (z. B. Ton aus, Original hören): Icon, Titel, Zustandstext.
// Eingeschaltet wird sie in der angegebenen Farbe hervorgehoben.
import type { CSSProperties } from 'react';
import { IonIcon, IonRippleEffect } from '@ionic/react';

interface Props {
  active: boolean;
  onToggle: () => void;
  title: string;
  /** Zustandstext aus / an */
  offText: string;
  onText: string;
  icon: string;
  /** Icon im eingeschalteten Zustand (Standard: dasselbe) */
  activeIcon?: string;
  /** Ionic-Farbe für "an", z. B. danger, warning */
  color: string;
}

export default function ToggleTile({ active, onToggle, title, offText, onText, icon, activeIcon, color }: Props) {
  return (
    <button
      type="button"
      className={`toggle-tile ion-activatable ${active ? 'active' : ''}`}
      style={{ '--tile-color': `var(--ion-color-${color})`, '--tile-rgb': `var(--ion-color-${color}-rgb)` } as CSSProperties}
      onClick={onToggle}
      aria-pressed={active}
    >
      <IonIcon icon={active && activeIcon ? activeIcon : icon} className="toggle-tile-icon" />
      <span className="toggle-tile-title">{title}</span>
      <span className="toggle-tile-state">{active ? onText : offText}</span>
      <IonRippleEffect />
    </button>
  );
}
