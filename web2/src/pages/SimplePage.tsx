// Bildschirm "Einstellungen" – Platzhalter, Inhalt folgt.
import { IonCard, IonCardContent, IonCardHeader, IonCardSubtitle, IonCardTitle } from '@ionic/react';

import PageLayout from '../components/PageLayout';

export default function SimplePage() {
  return (
    <PageLayout title="Einstellungen">
      <IonCard>
        <IonCardHeader>
          <IonCardSubtitle>Platzhalter</IonCardSubtitle>
          <IonCardTitle>Einstellungen</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>Die wichtigsten Regler für den Alltag.</IonCardContent>
      </IonCard>
    </PageLayout>
  );
}
