// Gemeinsamer Rahmen für jeden Bildschirm: obere Leiste (Menü-Knopf, Titel, rechts Platz
// für Aktionen wie die Bluetooth-Anzeige) und scrollbarer Inhalt.
import type { ReactNode } from 'react';
import {
  IonButtons,
  IonContent,
  IonHeader,
  IonMenuButton,
  IonPage,
  IonTitle,
  IonToolbar,
} from '@ionic/react';

interface Props {
  title: string;
  /** rechts in der oberen Leiste, z. B. Knöpfe */
  actions?: ReactNode;
  children: ReactNode;
}

export default function PageLayout({ title, actions, children }: Props) {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonMenuButton />
          </IonButtons>
          <IonTitle>{title}</IonTitle>
          {actions && <IonButtons slot="end">{actions}</IonButtons>}
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">{children}</IonContent>
    </IonPage>
  );
}
