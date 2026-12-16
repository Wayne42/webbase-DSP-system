// Gemeinsamer Rahmen für jeden Bildschirm: obere Leiste (Menü-Knopf, Titel, rechts eigene Aktionen
// und immer der Bluetooth-Knopf) und scrollbarer Inhalt.
import type { ReactNode, Ref } from 'react';
import {
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonMenuButton,
  IonPage,
  IonTitle,
  IonToolbar,
} from '@ionic/react';

import ConnectionButton from './ConnectionButton';

interface Props {
  title: string;
  /** rechts in der oberen Leiste, z. B. Knöpfe */
  actions?: ReactNode;
  /** unter der Leiste, scrollt nicht mit (z. B. Fortschritt) */
  subheader?: ReactNode;
  /** fester Bereich unten, scrollt nicht mit (z. B. Zurück/Weiter) */
  footer?: ReactNode;
  /** Zugriff auf den Inhaltsbereich, z. B. um nach oben zu scrollen */
  contentRef?: Ref<HTMLIonContentElement>;
  children: ReactNode;
}

export default function PageLayout({ title, actions, subheader, footer, contentRef, children }: Props) {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonMenuButton />
          </IonButtons>
          <IonTitle>{title}</IonTitle>
          <IonButtons slot="end">
            {actions}
            <ConnectionButton />
          </IonButtons>
        </IonToolbar>
        {subheader}
      </IonHeader>
      <IonContent className="ion-padding" ref={contentRef}>
        {children}
      </IonContent>
      {footer && <IonFooter>{footer}</IonFooter>}
    </IonPage>
  );
}
