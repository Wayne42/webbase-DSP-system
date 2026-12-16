// Verbindungstest: wie schnell antwortet der ESP32?
// 1. Antwortzeit: 10 Pings nacheinander (hin und zurück), Median und bester Wert.
// 2. Durchsatz: 30 Pings auf einmal → nutzt die bis zu 3 parallelen Befehle der Warteschlange.
// Pings ändern nichts am DSP (unbekannter Befehl, Firmware antwortet sofort mit 404).
import type { BleTransport } from './transport';

export interface SpeedResult {
  medianMs: number;
  minMs: number;
  perSecond: number;
}

export async function measureConnection(ble: BleTransport, rounds = 10, burst = 30): Promise<SpeedResult> {
  const times: number[] = [];
  for (let i = 0; i < rounds; i++) times.push(await ble.ping());
  times.sort((a, b) => a - b);

  const start = performance.now();
  await Promise.all(Array.from({ length: burst }, () => ble.ping()));
  const seconds = (performance.now() - start) / 1000;

  return {
    medianMs: Math.round(times[Math.floor(times.length / 2)]),
    minMs: Math.round(times[0]),
    perSecond: Math.round(burst / seconds),
  };
}
