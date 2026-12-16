// Alle Bildschirme der App an EINER Stelle.
// Daraus entstehen: Routen (App.tsx), untere Leiste (App.tsx, nur tab: true) und Seitenmenü (AppMenu.tsx).
// Neuer Bildschirm = hier eine Zeile ergänzen.
import type { ReactElement } from 'react';
import { analyticsOutline, colorPaletteOutline, micOutline, optionsOutline, settingsOutline } from 'ionicons/icons';

import SimplePage from './pages/SimplePage';
import AdvancedPage from './pages/AdvancedPage';
import CalibrationPage from './pages/CalibrationPage';
import DiagnosisPage from './pages/DiagnosisPage';
import ThemePreviewPage from './pages/ThemePreviewPage';

export interface Screen {
  path: string;      // Adresse, z. B. #/einfach
  label: string;     // kurzer Name für die untere Leiste
  title: string;     // Überschrift oben und im Seitenmenü
  icon: string;      // Ionicon
  tab: boolean;      // true: in der unteren Leiste; false: nur im Seitenmenü unter "Weiteres"
  element: ReactElement;
}

export const SCREENS: Screen[] = [
  { path: '/einfach',      label: 'Einfach',      title: 'Einstellungen',             icon: optionsOutline,   tab: true,  element: <SimplePage /> },
  { path: '/erweitert',    label: 'Erweitert',    title: 'Erweiterte Einstellungen',  icon: settingsOutline,  tab: true,  element: <AdvancedPage /> },
  { path: '/kalibrierung', label: 'Kalibrierung', title: 'Kalibrierung',              icon: micOutline,       tab: true,  element: <CalibrationPage /> },
  { path: '/diagnose',     label: 'Diagnose',     title: 'Diagnose',                  icon: analyticsOutline, tab: true,  element: <DiagnosisPage /> },
  { path: '/farben',       label: 'Farben',       title: 'Farbvorschau',              icon: colorPaletteOutline, tab: false, element: <ThemePreviewPage /> },
];

/** Startbildschirm */
export const START_PATH = SCREENS[0].path;
