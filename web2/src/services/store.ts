// Kleinster möglicher Zustandsspeicher außerhalb von React.
// Warum nicht React-State/Context? Häufige Werte (z. B. Messwerte 4× pro Sekunde) sollen nur die
// Anzeigen neu zeichnen, die sie wirklich lesen, nicht die ganze App.
// In Komponenten: useStore(store) bzw. useStore(store, auswahl) → zeichnet nur bei Änderung neu.
import { useSyncExternalStore } from 'react';

export interface Store<T> {
  get(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Wert eines Stores in einer Komponente lesen (mit Auswahl: nur neu zeichnen, wenn sich die Auswahl ändert). */
export function useStore<T>(store: Store<T>): T;
export function useStore<T, S>(store: Store<T>, select: (value: T) => S): S;
export function useStore<T, S>(store: Store<T>, select?: (value: T) => S): T | S {
  // Achtung: select muss bei gleichem Wert dasselbe liefern (Zahl, Text, vorhandenes Objekt),
  // sonst zeichnet React endlos neu. Also z. B. s => s.state, nicht s => ({ ...s }).
  const get: () => T | S = select ? () => select(store.get()) : store.get;
  return useSyncExternalStore<T | S>(store.subscribe, get, get);
}
