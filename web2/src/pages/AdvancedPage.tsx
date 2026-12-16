// Bildschirm "Erweiterte Einstellungen" – Platzhalter, Inhalt folgt.
import { IonCard, IonCardContent, IonCardHeader, IonCardSubtitle, IonCardTitle } from '@ionic/react';

import PageLayout from '../components/PageLayout';

export default function AdvancedPage() {
  return (
    <PageLayout title="Erweiterte Einstellungen">
      <IonCard>
        <IonCardHeader>
          <IonCardSubtitle>Platzhalter</IonCardSubtitle>
          <IonCardTitle>Erweiterte Einstellungen</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>Alle Einstellungen im Detail (EQ, Kompressor, Expander, Limiter, Gains).</IonCardContent>
      </IonCard>
    </PageLayout>
  );
}
