// Einstieg für die Bluetooth-Verbindung: EINE Verbindung für die ganze App.
//
//   import { ble, useBleStatus, useMeter } from '../services/ble';
//   ble.connect()                       nach Klick verbinden
//   await ble.send('/postGain', {...})  Befehl senden (Antwort oder Fehler)
//   const status = useBleStatus()       in Komponenten: Verbindungszustand
//   const frame = useMeter()            in Komponenten: Messwerte (abonniert nur, solange angezeigt)
import { useEffect } from 'react';

import { useStore } from '../store';
import { BleTransport } from './transport';

export const ble = new BleTransport();

export type { BleStatus, BleState } from './transport';
export type { BleResponse, MeterFrame } from './protocol';
export { BleError } from './command-queue';

export function useBleStatus() {
  return useStore(ble.status);
}

/** Neueste Messwerte; solange eine Komponente das nutzt, schickt der ESP32 sie (alle 250 ms). */
export function useMeter() {
  useEffect(() => ble.acquireMeter(), []);
  return useStore(ble.meter);
}
