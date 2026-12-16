// Bildschirm "Diagnose" – Platzhalter, Inhalt folgt.
import { IonCard, IonCardContent, IonCardHeader, IonCardSubtitle, IonCardTitle } from '@ionic/react';

import PageLayout from '../components/PageLayout';

export default function DiagnosisPage() {
  return (
    <PageLayout title="Diagnose">
      <IonCard>
        <IonCardHeader>
          <IonCardSubtitle>Platzhalter</IonCardSubtitle>
          <IonCardTitle>Diagnose</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>Pegel vorher/nachher, Ausgangspegel, Testsignale.</IonCardContent>
      </IonCard>
    </PageLayout>
  );
}
