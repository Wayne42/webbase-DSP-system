// Hell / Dunkel / Automatisch.
// Dunkel = Klasse "dark" am <html>; die Farben dazu stehen in variables.css und surfaces.css (:root.dark).
// Die Wahl wird im Browser gespeichert (localStorage), nicht auf dem ESP32: reine Anzeige-Option.
import { useEffect, useState } from 'react';

export type ThemeMode = 'auto' | 'light' | 'dark';

const STORAGE_KEY = 'dsp2.theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

export function loadThemeMode(): ThemeMode {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
}

/** Setzt die Klasse am <html> und die Farbe der Android-Statusleiste. */
export function applyThemeMode(mode: ThemeMode): void {
  const dark = mode === 'dark' || (mode === 'auto' && systemDark.matches);
  document.documentElement.classList.toggle('dark', dark);

  // Statusleiste: Farbe kommt aus der CSS-Variable --statusbar-color (surfaces.css)
  const color = getComputedStyle(document.documentElement).getPropertyValue('--statusbar-color').trim();
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  if (color) meta.content = color;
}

/** Einmal beim Start (main.tsx): gespeicherte Wahl anwenden und auf Systemwechsel hören. */
export function initTheme(): void {
  applyThemeMode(loadThemeMode());
  // Stellt das Handy um (z. B. abends automatisch dunkel), folgt "Automatisch" sofort.
  systemDark.addEventListener('change', () => {
    if (loadThemeMode() === 'auto') applyThemeMode('auto');
  });
}

/** Für den Umschalter: aktuelle Wahl + Funktion zum Ändern (speichert und wendet an). */
export function useThemeMode(): [ThemeMode, (m: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(loadThemeMode);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, mode);
    applyThemeMode(mode);
  }, [mode]);
  return [mode, setMode];
}
