// Seitenmenü (links). Oben die Bildschirme der unteren Leiste, darunter "Weiteres"
// (Bildschirme mit tab: false in screens.tsx), ganz unten Hell/Dunkel. Wird später ergänzt (Verbindung, Speichern, ...).
import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonMenu,
  IonMenuToggle,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useLocation } from 'react-router-dom';

import { SCREENS, type Screen } from '../screens';
import ThemeSwitch from './ThemeSwitch';

function MenuEntry({ screen, active }: { screen: Screen; active: boolean }) {
  return (
    // MenuToggle: Menü schließt sich nach dem Antippen (auf dem Handy)
    <IonMenuToggle autoHide={false}>
      <IonItem
        routerLink={screen.path}
        routerDirection="root"
        detail={false}
        className={active ? 'menu-entry menu-entry-active' : 'menu-entry'}
      >
        <IonIcon slot="start" icon={screen.icon} aria-hidden="true" />
        <IonLabel>{screen.title}</IonLabel>
      </IonItem>
    </IonMenuToggle>
  );
}

export default function AppMenu() {
  const { pathname } = useLocation();
  const groups = [
    { header: 'Bildschirme', screens: SCREENS.filter((s) => s.tab) },
    { header: 'Weiteres', screens: SCREENS.filter((s) => !s.tab) },
  ];

  return (
    <IonMenu contentId="main" type="overlay">
      <IonHeader>
        <IonToolbar>
          <IonTitle>DSP-Hörgerät</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {groups.map((g) => (
          <IonList key={g.header} lines="none">
            <IonListHeader>{g.header}</IonListHeader>
            {g.screens.map((s) => (
              <MenuEntry key={s.path} screen={s} active={pathname.startsWith(s.path)} />
            ))}
          </IonList>
        ))}

        <IonList lines="none">
          <IonListHeader>Darstellung</IonListHeader>
          <ThemeSwitch />
        </IonList>
      </IonContent>
    </IonMenu>
  );
}
