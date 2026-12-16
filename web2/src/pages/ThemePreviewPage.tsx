// Farbvorschau: zeigt alle Farben und typische Bausteine, um das Farbprofil
// (theme/variables.css, theme/surfaces.css) in hell und dunkel zu beurteilen.
// Hell/dunkel umschalten: Handy- bzw. Windows-Einstellung, oder in Chrome
// DevTools → ⋮ → More tools → Rendering → "prefers-color-scheme".
import { useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonChip,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonProgressBar,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonToggle,
} from '@ionic/react';
import { bluetoothOutline, ear, volumeHighOutline, volumeLowOutline } from 'ionicons/icons';

import PageLayout from '../components/PageLayout';
import './ThemePreviewPage.css';

const COLORS = ['primary', 'secondary', 'tertiary', 'success', 'warning', 'danger', 'medium'] as const;

export default function ThemePreviewPage() {
  const [segment, setSegment] = useState('l');

  return (
    <PageLayout title="Farbvorschau">
      <IonCard>
        <IonCardHeader>
          <IonCardSubtitle>Farbprofil</IonCardSubtitle>
          <IonCardTitle>Beige &amp; Rosé</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <div className="swatches">
            {COLORS.map((c) => (
              <div key={c} className="swatch" style={{ background: `var(--ion-color-${c})`, color: `var(--ion-color-${c}-contrast)` }}>
                {c}
              </div>
            ))}
          </div>
        </IonCardContent>
      </IonCard>

      <IonCard>
        <IonCardHeader>
          <IonCardTitle>Knöpfe</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonButton expand="block" shape="round">
            <IonIcon slot="start" icon={bluetoothOutline} />
            Per Bluetooth verbinden
          </IonButton>
          <div className="row">
            <IonButton color="secondary">Sekundär</IonButton>
            <IonButton fill="outline">Umriss</IonButton>
            <IonButton fill="clear">Ohne Rahmen</IonButton>
            <IonButton color="danger" fill="outline">Zurücksetzen</IonButton>
          </div>
        </IonCardContent>
      </IonCard>

      <IonCard>
        <IonCardHeader>
          <IonCardTitle>Regler und Schalter</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonSegment value={segment} onIonChange={(e) => setSegment(String(e.detail.value))}>
            <IonSegmentButton value="l"><IonLabel>Links</IonLabel></IonSegmentButton>
            <IonSegmentButton value="lr"><IonLabel>Beide</IonLabel></IonSegmentButton>
            <IonSegmentButton value="r"><IonLabel>Rechts</IonLabel></IonSegmentButton>
          </IonSegment>
          <IonList>
            <IonItem>
              <IonRange aria-label="Lautstärke" value={60} pin>
                <IonIcon slot="start" icon={volumeLowOutline} />
                <IonIcon slot="end" icon={volumeHighOutline} />
              </IonRange>
            </IonItem>
            <IonItem>
              <IonToggle checked>Kompressor</IonToggle>
            </IonItem>
            <IonItem>
              <IonToggle>Expander</IonToggle>
            </IonItem>
            <IonItem>
              <IonInput label="Grenze (dBFS)" labelPlacement="floating" value="-3" type="number" />
            </IonItem>
          </IonList>
        </IonCardContent>
      </IonCard>

      <IonCard>
        <IonCardHeader>
          <IonCardTitle>Liste, Chips, Hinweise</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonList>
            <IonItem button detail>
              <IonIcon slot="start" icon={ear} color="primary" />
              <IonLabel>
                <h2>Hörtest</h2>
                <p>Zuletzt am 04.12.2026</p>
              </IonLabel>
              <IonBadge slot="end" color="success">fertig</IonBadge>
            </IonItem>
            <IonItem button detail>
              <IonLabel>Einmessen</IonLabel>
              <IonNote slot="end">offen</IonNote>
            </IonItem>
          </IonList>
          <div className="row">
            <IonChip color="primary">EQ</IonChip>
            <IonChip color="secondary">Kompressor</IonChip>
            <IonChip color="tertiary">Expander</IonChip>
            <IonChip color="warning">umgangen</IonChip>
          </div>
          <IonProgressBar value={0.6} />
          <p>
            <IonText color="danger">Warnung: Pegel über +3 dBFS.</IonText>{' '}
            <IonText color="medium">Nebentext in gedämpfter Farbe.</IonText>
          </p>
        </IonCardContent>
      </IonCard>
    </PageLayout>
  );
}
