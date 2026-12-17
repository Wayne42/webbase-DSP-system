// Grundgerüst der App:
//   Seitenmenü (links, AppMenu)  +  Hauptbereich mit Bildschirmen und unterer Leiste (Tabs).
// Die obere Leiste gehört zu jedem Bildschirm (components/PageLayout.tsx).
import {
  IonApp,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonSplitPane,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/react';
import { IonReactHashRouter } from '@ionic/react-router';
import { Navigate, Route } from 'react-router-dom';

import AppMenu from './components/AppMenu';
import SyncMessages from './components/SyncMessages';
import { SCREENS, START_PATH } from './screens';

// Hash-Router (#/einfach): GitHub Pages kennt keine Unterseiten,
// mit # funktioniert auch Neuladen und Lesezeichen.
export default function App() {
  return (
    <IonApp>
      <IonReactHashRouter>
        {/* SplitPane: auf breiten Bildschirmen bleibt das Menü offen, auf dem Handy ist es ausklappbar */}
        <IonSplitPane contentId="main" when="lg">
          <AppMenu />
          <SyncMessages />
          {/* Hauptbereich: id="main" verbindet ihn mit Menü und SplitPane */}
          <div id="main" className="ion-page">
            <IonTabs>
              <IonRouterOutlet>
                {SCREENS.map((s) => (
                  <Route key={s.path} path={s.path} element={s.element} />
                ))}
                <Route path="/" element={<Navigate to={START_PATH} replace />} />
                <Route path="*" element={<Navigate to={START_PATH} replace />} />
              </IonRouterOutlet>

              <IonTabBar slot="bottom">
                {SCREENS.filter((s) => s.tab).map((s) => (
                  <IonTabButton key={s.path} tab={s.path} href={s.path}>
                    <IonIcon icon={s.icon} aria-hidden="true" />
                    <IonLabel>{s.label}</IonLabel>
                  </IonTabButton>
                ))}
              </IonTabBar>
            </IonTabs>
          </div>
        </IonSplitPane>
      </IonReactHashRouter>
    </IonApp>
  );
}
